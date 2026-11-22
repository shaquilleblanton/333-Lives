import { db } from "@workspace/db";
import { intentionsTable } from "@workspace/db/schema";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { habitStreaks } from "./habit-streaks";

export function intentionStreaks(rows: Array<{ date: string; order: number; isCompleted: boolean }>, today: string) {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) groups.set(row.date, [...(groups.get(row.date) ?? []), row]);
  const completedDays = [...groups].filter(([date, entries]) => date <= today && entries.length === 3 &&
    entries.every(r => r.isCompleted) && [0, 1, 2].every(slot => entries.filter(r => r.order === slot).length === 1))
    .map(([date]) => date).sort();
  return streakFromCompletedDays(completedDays, today);
}
export function streakFromCompletedDays(completedDays: string[], today: string) {
  completedDays = [...new Set(completedDays)].filter(d => d <= today).sort();
  return { ...habitStreaks(completedDays, today), completedDays };
}
/** Database reduces full history to completed civil dates, never intention text. */
export async function getIntentionStreak(userId: number, today: string, from?: string, to?: string) {
  const rows = await db.select({ date: intentionsTable.date }).from(intentionsTable)
    .where(and(eq(intentionsTable.userId, userId), lte(intentionsTable.date, to ?? today), from ? gte(intentionsTable.date, from) : undefined))
    .groupBy(intentionsTable.date)
    .having(sql`count(*)=3 and count(distinct ${intentionsTable.order})=3
      and min(${intentionsTable.order})=0 and max(${intentionsTable.order})=2
      and bool_and(${intentionsTable.isCompleted})`);
  return streakFromCompletedDays(rows.map(r => r.date), today);
}
