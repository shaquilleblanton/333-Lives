import { parseIntParam } from "../lib/params";
import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { intentionsTable, insertIntentionSchema, updateIntentionSchema, usersTable } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getTodayDate } from "../lib/date";
import { getIntentionStreak } from "../lib/intention-streaks";

const router = Router({ caseSensitive: true });
const pastMessage = "Past days are read-only. Set an intention for today instead.";
const milestones = [7, 30, 100, 365];
const highest = (n: number) => milestones.reduce((a, m) => n >= m ? m : a, 0);
router.get("/intentions", async (req, res) => {
  const date = (req.query.date as string) || getTodayDate(req);
  return res.json(await db.select().from(intentionsTable).where(and(eq(intentionsTable.userId, getUserId(req)), eq(intentionsTable.date, date))).orderBy(intentionsTable.order));
});
router.get("/intentions/history", async (req, res) => {
  const userId = getUserId(req);
  const streak = await getIntentionStreak(userId, getTodayDate(req));
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  let celebrationLastRecord = user?.celebrationLastRecord ?? null;
  let celebrationLastMilestone = user?.celebrationLastMilestone ?? null;
  if (celebrationLastRecord === null || celebrationLastMilestone === null) {
    celebrationLastRecord = streak.longestStreak;
    celebrationLastMilestone = highest(streak.longestStreak);
    await db.update(usersTable).set({ celebrationLastRecord, celebrationLastMilestone }).where(eq(usersTable.id, userId));
  }
  return res.json({ ...streak, celebrationLastRecord, celebrationLastMilestone });
});
router.post("/intentions/celebrate", async (req, res) => {
  const userId = getUserId(req);
  const { currentStreak, longestStreak } = await getIntentionStreak(userId, getTodayDate(req));
  let result: { kind: "baseline" | "record" | "milestone" | "none"; value?: number } = { kind: "none" };
  await db.transaction(async tx => {
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).for("update");
    if (user?.celebrationLastRecord == null || user?.celebrationLastMilestone == null) {
      await tx.update(usersTable).set({ celebrationLastRecord: longestStreak, celebrationLastMilestone: highest(longestStreak) }).where(eq(usersTable.id, userId));
      result = { kind: "baseline" }; return;
    }
    if (currentStreak > 0 && currentStreak === longestStreak && currentStreak > user.celebrationLastRecord) {
      await tx.update(usersTable).set({ celebrationLastRecord: currentStreak, celebrationLastMilestone: Math.max(user.celebrationLastMilestone, highest(currentStreak)) }).where(eq(usersTable.id, userId));
      result = { kind: "record", value: currentStreak };
    } else if (highest(currentStreak) > user.celebrationLastMilestone) {
      await tx.update(usersTable).set({ celebrationLastMilestone: highest(currentStreak) }).where(eq(usersTable.id, userId));
      result = { kind: "milestone", value: highest(currentStreak) };
    }
  });
  return res.json(result);
});
router.post("/intentions", async (req, res) => {
  const userId = getUserId(req), date = req.body.date || getTodayDate(req);
  if (date < getTodayDate(req)) return res.status(409).json({ error: pastMessage });
  const order = req.body.order ?? 0;
  if (!Number.isInteger(order) || order < 0 || order > 2) return res.status(409).json({ error: "There are exactly three intention slots per day (0, 1 and 2)." });
  const parsed = insertIntentionSchema.safeParse({ ...req.body, userId, date, order });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  let created = false;
  const row = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${userId},hashtext(${`intentions:${date}`}))`);
    const where = and(eq(intentionsTable.userId, userId), eq(intentionsTable.date, date), eq(intentionsTable.order, order));
    const [existing] = await tx.select().from(intentionsTable).where(where).limit(1);
    if (existing) return existing;
    const [inserted] = await tx.insert(intentionsTable).values(parsed.data).onConflictDoNothing().returning();
    created = !!inserted;
    return inserted ?? (await tx.select().from(intentionsTable).where(where).limit(1))[0];
  });
  return res.status(created ? 201 : 200).json(row);
});
router.put("/intentions/:id", async (req, res) => {
  const id = parseIntParam(req.params.id), userId = getUserId(req);
  const [before] = await db.select().from(intentionsTable).where(and(eq(intentionsTable.id, id), eq(intentionsTable.userId, userId)));
  if (!before) return res.status(404).json({ error: "Intention not found" });
  if (before.date < getTodayDate(req)) return res.status(409).json({ error: pastMessage });
  const parsed = updateIntentionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  if (parsed.data.order !== undefined && ![0, 1, 2].includes(parsed.data.order)) return res.status(409).json({ error: "Only three intention slots are available." });
  try {
    const row = await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(${userId},hashtext(${`intentions:${before.date}`}))`);
      if (parsed.data.order !== undefined && parsed.data.order !== before.order) {
        const [peer] = await tx.select().from(intentionsTable).where(and(eq(intentionsTable.userId, userId), eq(intentionsTable.date, before.date), eq(intentionsTable.order, parsed.data.order))).limit(1);
        if (peer) return null;
      }
      return (await tx.update(intentionsTable).set(parsed.data).where(and(eq(intentionsTable.id, id), eq(intentionsTable.userId, userId))).returning())[0];
    });
    if (!row) return res.status(409).json({ error: "That intention slot is already filled." });
    return res.json(row);
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") return res.status(409).json({ error: "That intention slot is already filled." });
    throw error;
  }
});
router.delete("/intentions/:id", async (req, res) => {
  const id = parseIntParam(req.params.id), userId = getUserId(req);
  const [before] = await db.select().from(intentionsTable).where(and(eq(intentionsTable.id, id), eq(intentionsTable.userId, userId)));
  if (!before) return res.status(404).json({ error: "Intention not found" });
  if (before.date < getTodayDate(req)) return res.status(409).json({ error: pastMessage });
  await db.delete(intentionsTable).where(and(eq(intentionsTable.id, id), eq(intentionsTable.userId, userId)));
  return res.status(204).send();
});
export default router;
