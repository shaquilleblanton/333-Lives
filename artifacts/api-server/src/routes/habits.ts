import { parseIntParam } from "../lib/params";
import { Router, type Request } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { habitsTable, habitCheckinsTable, cleanupArchiveTable, insertHabitSchema, updateHabitSchema, insertHabitCheckinSchema } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getTodayDate } from "../lib/date";
import { habitCheckinsByUser, presentHabit } from "../lib/habit-responses";

const router = Router({ caseSensitive: true });
async function build(habit: typeof habitsTable.$inferSelect, req: Request) {
  const today = getTodayDate(req);
  const groups = await habitCheckinsByUser(getUserId(req), today);
  return presentHabit(habit, groups.get(habit.id) ?? [], today);
}
router.get("/habits", async (req, res) => {
  const today = getTodayDate(req), userId = getUserId(req);
  const [habits, groups] = await Promise.all([
    db.select().from(habitsTable).where(eq(habitsTable.userId, userId)), habitCheckinsByUser(userId, today),
  ]);
  return res.json(habits.map(h => presentHabit(h, groups.get(h.id) ?? [], today)));
});
router.post("/habits", async (req, res) => {
  const parsed = insertHabitSchema.safeParse({ ...req.body, userId: getUserId(req) });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const [row] = await db.insert(habitsTable).values(parsed.data).returning();
  return res.status(201).json(await build(row, req));
});
router.put("/habits/:id", async (req, res) => {
  if (!Object.keys(req.body ?? {}).length && res.locals.previousRow) return res.json(await build(res.locals.previousRow, req));
  const parsed = updateHabitSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const [row] = await db.update(habitsTable).set(parsed.data).where(and(eq(habitsTable.id, parseIntParam(req.params.id)), eq(habitsTable.userId, getUserId(req)))).returning();
  if (!row) return res.status(404).json({ error: "Habit not found" });
  return res.json(await build(row, req));
});
router.delete("/habits/:id", async (req, res) => {
  const id = parseIntParam(req.params.id), userId = getUserId(req);
  await db.transaction(async tx => {
    // Check-in archive rows have only a habit_id, so erase them before the
    // owning habit disappears and account erasure can no longer resolve it.
    await tx.delete(cleanupArchiveTable).where(sql`${cleanupArchiveTable.sourceTable}='habit_checkins'
      and ${cleanupArchiveTable.originalRow}->>'habit_id'=${String(id)}
      and exists(select 1 from habits where id=${id} and user_id=${userId})`);
    await tx.delete(habitsTable).where(and(eq(habitsTable.id, id), eq(habitsTable.userId, userId)));
  });
  return res.json({ success: true });
});
router.post("/habits/:id/checkin", async (req, res) => {
  const habitId = parseIntParam(req.params.id), userId = getUserId(req), today = getTodayDate(req);
  const parsed = insertHabitCheckinSchema.safeParse({ ...req.body, habitId, date: today });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const result = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${userId}, hashtext(${`habit:${habitId}:${today}`}))`);
    const [habit] = await tx.select().from(habitsTable).where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)));
    if (!habit) return null;
    const where = and(eq(habitCheckinsTable.habitId, habitId), eq(habitCheckinsTable.date, today));
    const [existing] = await tx.select().from(habitCheckinsTable).where(where).limit(1);
    if (existing) return existing;
    const [row] = await tx.insert(habitCheckinsTable).values(parsed.data).onConflictDoNothing().returning();
    return row ?? (await tx.select().from(habitCheckinsTable).where(where).limit(1))[0];
  });
  if (!result) return res.status(404).json({ error: "Habit not found" });
  return res.json(result);
});
router.delete("/habits/:id/checkin", async (req, res) => {
  const habitId = parseIntParam(req.params.id), userId = getUserId(req), today = getTodayDate(req);
  const habit = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${userId}, hashtext(${`habit:${habitId}:${today}`}))`);
    const [row] = await tx.select().from(habitsTable).where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)));
    if (row) await tx.delete(habitCheckinsTable).where(and(eq(habitCheckinsTable.habitId, habitId), eq(habitCheckinsTable.date, today)));
    return row;
  });
  if (!habit) return res.status(404).json({ error: "Habit not found" });
  return res.json(await build(habit, req));
});
// Explicit mood edits must not change the idempotent POST retry contract.
router.patch("/habits/:id/checkin", async (req, res) => {
  const habitId = parseIntParam(req.params.id), userId = getUserId(req), today = getTodayDate(req);
  if (typeof req.body?.status !== "string") return res.status(400).json({ error: "Choose great, okay or struggling." });
  const parsed = insertHabitCheckinSchema.pick({ status: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose great, okay or struggling." });
  const result = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${userId}, hashtext(${`habit:${habitId}:${today}`}))`);
    const [habit] = await tx.select().from(habitsTable).where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)));
    if (!habit) return null;
    const rows = await tx.update(habitCheckinsTable).set({ status: parsed.data.status })
      .where(and(eq(habitCheckinsTable.habitId, habitId), eq(habitCheckinsTable.date, today))).returning();
    return rows.at(0) ?? false;
  });
  if (result === null) return res.status(404).json({ error: "Habit not found" });
  if (result === false) return res.status(409).json({ error: "Check in for today first, then choose your mood." });
  return res.json(result);
});
export default router;
