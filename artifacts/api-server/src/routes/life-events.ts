import { parseIntParam } from "../lib/params";
import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import {
  lifeEventsTable,
  createLifeEventSchema,
  updateLifeEventSchema,
} from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { ObjectStorageService } from "../lib/objectStorage";

const router = Router({ caseSensitive: true });
const objectStorageService = new ObjectStorageService();

router.get("/life-events", async (req, res) => {
  const rows = await db
    .select()
    .from(lifeEventsTable)
    .where(eq(lifeEventsTable.userId, getUserId(req)))
    .orderBy(desc(lifeEventsTable.date));
  return res.json(rows);
});

router.post("/life-events", async (req, res) => {
  const parsed = createLifeEventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });

  const [row] = await db
    .insert(lifeEventsTable)
    .values({ ...parsed.data, userId: getUserId(req) })
    .returning();
  return res.status(201).json(row);
});

router.put("/life-events/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id" });

  // writeGuards checks new media only; historical entries are preserved verbatim.
  const { mediaUrls, ...fields } = req.body;
  const parsed = updateLifeEventSchema.omit({ mediaUrls: true }).safeParse(fields);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });

  const before = await db.select({ mediaUrls: lifeEventsTable.mediaUrls }).from(lifeEventsTable).where(and(eq(lifeEventsTable.id, id), eq(lifeEventsTable.userId, getUserId(req)))).limit(1);
  const [row] = await db
    .update(lifeEventsTable)
    .set({ ...parsed.data, ...(mediaUrls !== undefined ? { mediaUrls } : {}), updatedAt: new Date() })
    .where(and(eq(lifeEventsTable.id, id), eq(lifeEventsTable.userId, getUserId(req))))
    .returning();
  if (!row) return res.status(404).json({ error: "Life event not found" });
  const retained = new Set((row.mediaUrls ?? []).map((m) => m.objectPath));
  for (const old of before[0]?.mediaUrls ?? []) if (!retained.has(old.objectPath)) objectStorageService.deleteObjectEntityFile(old.objectPath, getUserId(req)).catch((err) => req.log.warn({ err }, "Life event media cleanup failed"));
  return res.json(row);
});

router.delete("/life-events/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Invalid id" });

  const [row] = await db
    .delete(lifeEventsTable)
    .where(and(eq(lifeEventsTable.id, id), eq(lifeEventsTable.userId, getUserId(req))))
    .returning();
  if (!row) return res.status(404).json({ error: "Life event not found" });
  for (const media of row.mediaUrls ?? []) objectStorageService.deleteObjectEntityFile(media.objectPath, getUserId(req)).catch((err) => req.log.warn({ err }, "Life event media cleanup failed"));
  return res.json({ success: true });
});

export default router;
