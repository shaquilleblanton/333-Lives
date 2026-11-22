import { parseIntParam } from "../lib/params";
import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { communityCalendarTable, communityRsvpsTable, insertCommunityEventSchema, updateCommunityEventSchema, peopleTable, pulseBlocksTable } from "@workspace/db/schema";
import { withRsvps } from "../lib/community-responses";
import { eq, and, inArray, or, notExists } from "drizzle-orm";

const router = Router({ caseSensitive: true });

/**
 * Community calendar — circle-facing view.
 *
 * Privacy tiers:
 *   open      → full details
 *   scheduled → full details
 *   locked    → masked to "Busy" (title/description hidden)
 *   private   → excluded entirely (stored in DB but never returned)
 *
 * Private availability belongs in the personal calendar (events table).
 *
 * Legacy fields (isOpenDay, isPublic):
 *   These columns remain in the DB for the migration window and are derived
 *   from windowType on every write. They are no longer part of the API
 *   request/response surface.
 *
 * Backfill SQL (already executed, 5 rows updated):
 *   UPDATE community_calendar
 *   SET window_type = CASE
 *     WHEN is_open_day = true THEN 'open'
 *     WHEN is_public = false  THEN 'private'
 *     ELSE 'scheduled'
 *   END
 *   WHERE window_type = 'scheduled';
 */

type CommunityWindowType = "open" | "locked" | "scheduled";

function resolveWindowType(ev: {
  windowType: string | null;
  isOpenDay: boolean;
  isPublic: boolean;
}): string {
  if (ev.windowType === "open" || ev.windowType === "locked") return ev.windowType;
  // Fallback for rows predating the windowType column
  if (ev.isOpenDay) return "open";
  if (!ev.isPublic) return "private";
  return "scheduled";
}

/**
 * Apply circle-view visibility:
 *   private → null (excluded from response)
 *   locked  → masked to "Busy"
 *   open/scheduled → returned as-is with resolved windowType
 */
function applyCircleVisibility(ev: typeof communityCalendarTable.$inferSelect) {
  const wt = resolveWindowType(ev);
  if (wt === "private") return null;
  if (wt === "locked") {
    return { ...ev, windowType: "locked" as const, title: "Busy", description: null, requestedBy: null };
  }
  return { ...ev, windowType: wt as CommunityWindowType };
}

/** Derive legacy boolean columns from the new windowType. */
function legacyFields(wt: string) {
  return { isOpenDay: wt === "open", isPublic: wt !== "private" };
}

/**
 * A community event is visible to its owner and to users represented by the
 * viewer's explicitly linked circle People entries (rather than by an invite
 * or a user-wide flag).
 */
async function circleMemberIds(userId: number): Promise<number[]> {
  const links = await db.select({ linkedUserId: peopleTable.linkedUserId })
    .from(peopleTable)
    .where(and(eq(peopleTable.userId, userId), eq(peopleTable.isCircle, true), notExists(
      db.select({ id: pulseBlocksTable.id }).from(pulseBlocksTable).where(or(
        and(eq(pulseBlocksTable.userId, userId), eq(pulseBlocksTable.blockedUserId, peopleTable.linkedUserId)),
        and(eq(pulseBlocksTable.blockedUserId, userId), eq(pulseBlocksTable.userId, peopleTable.linkedUserId)),
      )),
    )));
  return links.flatMap(({ linkedUserId }) => linkedUserId === null ? [] : [linkedUserId]);
}

function ownerOrCircleWhere(circleIds: number[], userId: number) {
  return circleIds.length > 0
    ? or(eq(communityCalendarTable.userId, userId), inArray(communityCalendarTable.userId, circleIds))
    : eq(communityCalendarTable.userId, userId);
}

router.get("/community", async (req, res) => {
  const { startDate, endDate, category } = req.query as Record<string, string>;
  const userId = getUserId(req);
  const circleIds = await circleMemberIds(userId);
  let rows = await db.select().from(communityCalendarTable)
    .where(ownerOrCircleWhere(circleIds, userId));
  if (startDate) rows = rows.filter(e => e.startDate >= startDate);
  if (endDate)   rows = rows.filter(e => e.startDate <= endDate);
  if (category)  rows = rows.filter(e => e.category === category);
  rows.sort((a, b) => a.startDate.localeCompare(b.startDate));
  const visible = rows.map(applyCircleVisibility).filter((e): e is NonNullable<typeof e> => e !== null);
  return res.json(await withRsvps(visible, userId));
});

router.get("/community/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const userId = getUserId(req);
  const circleIds = await circleMemberIds(userId);
  const rows = await db.select().from(communityCalendarTable)
    .where(and(eq(communityCalendarTable.id, id), ownerOrCircleWhere(circleIds, userId)))
    .limit(1);
  if (rows.length === 0) return res.status(404).json({ error: "Event not found" });
  const visible = applyCircleVisibility(rows[0]!);
  if (!visible) return res.status(404).json({ error: "Event not found" });
  return res.json((await withRsvps([visible], userId))[0]);
});

router.post("/community", async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const windowType = (body.windowType ?? "scheduled") as CommunityWindowType;
  const parsed = insertCommunityEventSchema.safeParse({ ...body, userId: getUserId(req), windowType });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const inserted = await db.insert(communityCalendarTable)
    .values({ ...parsed.data, ...legacyFields(windowType) })
    .returning();
  const visible = applyCircleVisibility(inserted[0]!);
  return res.status(201).json(visible ? (await withRsvps([visible], getUserId(req)))[0] : null);
});

router.put("/community/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const body = req.body as Record<string, unknown>;
  const parsed = updateCommunityEventSchema.safeParse(body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const legacy = parsed.data.windowType ? legacyFields(parsed.data.windowType) : {};
  const updated = await db.update(communityCalendarTable)
    .set({ ...parsed.data, ...legacy, updatedAt: new Date() })
    .where(and(eq(communityCalendarTable.id, id), eq(communityCalendarTable.userId, getUserId(req))))
    .returning();
  if (updated.length === 0) return res.status(404).json({ error: "Event not found" });
  const visible = applyCircleVisibility(updated[0]!);
  return res.json(visible ? (await withRsvps([visible], getUserId(req)))[0] : null);
});

router.post("/community/:id/respond", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const { status } = req.body;
  if (!["confirmed", "declined", "pending", "maybe"].includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  const userId = getUserId(req);
  const circleIds = await circleMemberIds(userId);
  // Responding is deliberately limited to another user's event in the
  // current user's circle. Owners may edit/delete, but cannot RSVP to their
  // own event.
  if (circleIds.length === 0) return res.status(404).json({ error: "Event not found" });
  const authorized = await db.select().from(communityCalendarTable)
    .where(and(eq(communityCalendarTable.id, id), inArray(communityCalendarTable.userId, circleIds)))
    .limit(1);
  // Private events are never part of the community surface, including
  // mutation responses. Check before updating so a private row cannot be
  // changed through this endpoint either.
  if (authorized.length === 0 || !applyCircleVisibility(authorized[0]!)) {
    return res.status(404).json({ error: "Event not found" });
  }
  if (resolveWindowType(authorized[0]) === "locked") return res.status(409).json({ error: "This event is busy and is not accepting responses." });
  await db.insert(communityRsvpsTable).values({ eventId: id, userId, status })
    .onConflictDoUpdate({ target: [communityRsvpsTable.eventId, communityRsvpsTable.userId], set: { status, updatedAt: new Date() } });
  return res.json((await withRsvps([applyCircleVisibility(authorized[0])!], userId))[0]);
});

router.delete("/community/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  await db.delete(communityCalendarTable)
    .where(and(eq(communityCalendarTable.id, id), eq(communityCalendarTable.userId, getUserId(req))));
  return res.json({ success: true });
});

export default router;
