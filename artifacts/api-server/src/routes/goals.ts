import { parseIntParam } from "../lib/params";
import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { goalsTable, insertGoalSchema, updateGoalSchema, usersTable } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

const router = Router({ caseSensitive: true });

router.get("/goals", async (req, res) => {
  const { category } = req.query;
  const rows = await db.select().from(goalsTable).where(eq(goalsTable.userId, getUserId(req)));
  const result = rows.filter((g) => !category || g.category === category);
  return res.json(result);
});

router.post("/goals", async (req, res) => {
  const parsed = insertGoalSchema.safeParse({ ...req.body, userId: getUserId(req) });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const complete = (parsed.data.progress ?? 0) >= 100;
  const inserted = await db.insert(goalsTable).values({ ...parsed.data, isCompleted: complete, completedAt: complete ? new Date() : null }).returning();
  const activeCount = await db.select().from(goalsTable).where(and(eq(goalsTable.userId, getUserId(req)), eq(goalsTable.isCompleted, false)));
  await db.update(usersTable).set({ goalsActive: activeCount.length }).where(eq(usersTable.id, getUserId(req)));
  return res.status(201).json(inserted[0]);
});

router.put("/goals/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  const parsed = updateGoalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.message });
  const [before] = await db.select().from(goalsTable).where(and(eq(goalsTable.id, id), eq(goalsTable.userId, getUserId(req))));
  if (!before) return res.status(404).json({ error: "Goal not found" });
  const progress = parsed.data.progress ?? (parsed.data.isCompleted === true ? 100 : parsed.data.isCompleted === false ? Math.min(before.progress, 99) : before.progress);
  const complete = progress >= 100;
  const touchesCompletion = parsed.data.progress !== undefined || parsed.data.isCompleted !== undefined;
  const updated = await db.update(goalsTable).set({ ...parsed.data, ...(touchesCompletion ? {
    progress, isCompleted: complete, completedAt: complete ? before.progress >= 100 ? before.completedAt : new Date() : null,
  } : {}) }).where(and(eq(goalsTable.id, id), eq(goalsTable.userId, getUserId(req)))).returning();
  if (updated.length === 0) return res.status(404).json({ error: "Goal not found" });
  const activeCount = await db.select().from(goalsTable).where(and(eq(goalsTable.userId, getUserId(req)), eq(goalsTable.isCompleted, false)));
  await db.update(usersTable).set({ goalsActive: activeCount.length }).where(eq(usersTable.id, getUserId(req)));
  return res.json(updated[0]);
});

router.delete("/goals/:id", async (req, res) => {
  const id = parseIntParam(req.params.id, "id");
  await db.delete(goalsTable).where(and(eq(goalsTable.id, id), eq(goalsTable.userId, getUserId(req))));
  return res.json({ success: true });
});

export default router;
