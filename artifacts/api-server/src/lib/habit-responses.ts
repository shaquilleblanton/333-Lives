import { db } from "@workspace/db";
import { habitCheckinsTable, habitsTable } from "@workspace/db/schema";
import { eq, sql, lte, and } from "drizzle-orm";
import { habitStreaks } from "./habit-streaks";

type Checkin = { date: string; status: string };
export async function habitCheckinsByUser(userId: number, today: string) {
  const groups = await db.select({
    habitId: habitCheckinsTable.habitId,
    checkins: sql<Checkin[]>`json_agg(json_build_object('date',${habitCheckinsTable.date},'status',${habitCheckinsTable.status}) order by ${habitCheckinsTable.date})`,
  }).from(habitCheckinsTable).innerJoin(habitsTable, eq(habitsTable.id, habitCheckinsTable.habitId))
    .where(and(eq(habitsTable.userId, userId), lte(habitCheckinsTable.date, today))).groupBy(habitCheckinsTable.habitId);
  return new Map(groups.map(g => [g.habitId, g.checkins]));
}
export function presentHabit(habit: typeof habitsTable.$inferSelect, checkins: Checkin[], today: string) {
  const unique = new Map(checkins.map(c => [c.date, c]));
  const totalCheckins = unique.size;
  const todayStatus = unique.get(today)?.status ?? null;
  const recentCheckins = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 6 + i);
    const date = d.toISOString().slice(0, 10);
    const entry = unique.get(date);
    return { date, done: !!entry, status: entry?.status ?? null };
  });
  return { ...habit, ...habitStreaks([...unique.keys()], today), totalCheckins,
    checkedInToday: unique.has(today), todayStatus, recentCheckins,
    completionRate: habit.targetDays > 0 ? Math.min(100, Math.round(totalCheckins / habit.targetDays * 100)) : 0 };
}
