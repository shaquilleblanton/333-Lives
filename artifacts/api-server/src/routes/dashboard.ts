import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { usersTable, messagesTable, habitsTable, eventsTable, intentionsTable } from "@workspace/db/schema";
import { eq, and, gte, lte, asc, sql } from "drizzle-orm";
import { getTodayDate, getLocalDayRange } from "../lib/date";
import { getIntentionStreak } from "../lib/intention-streaks";
import { habitCheckinsByUser, presentHabit } from "../lib/habit-responses";

const router = Router({ caseSensitive: true });
router.get("/dashboard", async (req, res) => {
  const today = getTodayDate(req), userId = getUserId(req);
  const { startOfDay, endOfDay } = getLocalDayRange(req);
  const [users, upcomingMessages, habits, checkins, events, intentions, streak] = await Promise.all([
    db.select({
      name: usersTable.name, streakDays: usersTable.streakDays, messagesSent: usersTable.messagesSent, goalsActive: usersTable.goalsActive,
      vaultCount: sql<number>`(select count(*)::int from vault_items where user_id=${userId})`,
      messageCount: sql<number>`(select count(*)::int from messages where user_id=${userId})`,
    }).from(usersTable).where(eq(usersTable.id, userId)).limit(1),
    db.select({ id: messagesTable.id, title: messagesTable.title, type: messagesTable.type,
      unlockDate: messagesTable.unlockDate, recipientName: messagesTable.recipientName,
      hasPasscode: sql<boolean>`${messagesTable.passcodeHash} is not null and ${messagesTable.passcodeHash} <> ''`,
    }).from(messagesTable).where(and(eq(messagesTable.userId, userId), sql`${messagesTable.unlockDate}::date > ${today}::date`))
      .orderBy(asc(messagesTable.unlockDate)).limit(5),
    db.select().from(habitsTable).where(eq(habitsTable.userId, userId)),
    habitCheckinsByUser(userId, today),
    db.select().from(eventsTable).where(and(eq(eventsTable.userId, userId), gte(eventsTable.startTime, startOfDay), lte(eventsTable.startTime, endOfDay))),
    db.select().from(intentionsTable).where(and(eq(intentionsTable.userId, userId), eq(intentionsTable.date, today))).orderBy(asc(intentionsTable.order)),
    getIntentionStreak(userId, today),
  ]);
  const user = users[0];
  const todayHabits = habits.map(h => presentHabit(h, checkins.get(h.id) ?? [], today));
  return res.json({ userName: user?.name ?? "User", streakDays: user?.streakDays ?? 0,
    messagesSent: user?.messagesSent ?? 0, goalsActive: user?.goalsActive ?? 0,
    todayIntentions: intentions, upcomingMessages, todayHabits, todayEvents: events,
    vaultCount: user?.vaultCount ?? 0, habitCompletionToday: todayHabits.filter(h => h.checkedInToday).length,
    intentionsStreak: streak.currentStreak });
});
export default router;
