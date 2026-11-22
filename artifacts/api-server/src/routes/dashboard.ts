import { Router } from "express";
import { getUserId } from "../middlewares/auth";
import { db } from "@workspace/db";
import { usersTable, messagesTable, vaultItemsTable, habitsTable, habitCheckinsTable, eventsTable, intentionsTable } from "@workspace/db/schema";
import { eq, and, gte, lte, inArray } from "drizzle-orm";
import { getTodayDate, getLocalDayRange } from "../lib/date";

const router = Router();

router.get("/dashboard", async (req, res) => {
  const today = getTodayDate(req);
  const now = new Date();
  const { startOfDay, endOfDay } = getLocalDayRange(req);

  const [users, messages, vaultItems, habits, events, intentions] = await Promise.all([
    db.select().from(usersTable).where(eq(usersTable.id, getUserId(req))).limit(1),
    db.select().from(messagesTable).where(eq(messagesTable.userId, getUserId(req))),
    db.select().from(vaultItemsTable).where(eq(vaultItemsTable.userId, getUserId(req))),
    db.select().from(habitsTable).where(eq(habitsTable.userId, getUserId(req))),
    db.select().from(eventsTable).where(and(eq(eventsTable.userId, getUserId(req)), gte(eventsTable.startTime, startOfDay), lte(eventsTable.startTime, endOfDay))),
    db.select().from(intentionsTable).where(and(eq(intentionsTable.userId, getUserId(req)), eq(intentionsTable.date, today))),
  ]);

  const user = users[0] || { name: "User", streakDays: 0, messagesSent: 0, goalsActive: 0 };

  const habitIds = habits.map((h) => h.id);
  const allCheckins = habitIds.length > 0
    ? await db.select().from(habitCheckinsTable).where(and(
        eq(habitCheckinsTable.date, today),
        inArray(habitCheckinsTable.habitId, habitIds),
      ))
    : [];

  const todayHabits = habits.map((h) => {
    const checkedInToday = allCheckins.some((c) => c.habitId === h.id);
    const completionRate = h.targetDays > 0 ? Math.min(100, Math.round((h.totalCheckins / h.targetDays) * 100)) : 0;
    return { ...h, checkedInToday, completionRate };
  });

  const upcomingMessages = messages
    .map((m) => ({ ...m, isUnlocked: new Date(m.unlockDate) <= now }))
    .filter((m) => !m.isUnlocked)
    .sort((a, b) => new Date(a.unlockDate).getTime() - new Date(b.unlockDate).getTime())
    .slice(0, 5);
  const safeUpcomingMessages = upcomingMessages.map((m) => ({
    id: m.id, title: m.title, type: m.type, unlockDate: m.unlockDate,
    recipientName: m.recipientName, hasPasscode: !!m.passcodeHash,
  }));

  const habitCompletionToday = todayHabits.filter((h) => h.checkedInToday).length;

  // Intentions streak: consecutive days (ending today or yesterday) where the
  // full 333 set (all three intentions) was set and every one completed.
  const allIntentions = await db
    .select()
    .from(intentionsTable)
    .where(eq(intentionsTable.userId, getUserId(req)));

  const intentionsByDate = new Map<string, { total: number; completed: number }>();
  for (const i of allIntentions) {
    const entry = intentionsByDate.get(i.date) || { total: 0, completed: 0 };
    entry.total += 1;
    if (i.isCompleted) entry.completed += 1;
    intentionsByDate.set(i.date, entry);
  }

  const isDayComplete = (d: string) => {
    const e = intentionsByDate.get(d);
    return !!e && e.total >= 3 && e.completed === e.total;
  };

  const ymd = (dt: Date) => dt.toISOString().split("T")[0];
  let intentionsStreak = 0;
  const cursor = new Date(today + "T00:00:00.000Z");
  // If today isn't fully complete yet, don't break the streak — start counting from yesterday.
  if (!isDayComplete(today)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  while (isDayComplete(ymd(cursor))) {
    intentionsStreak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return res.json({
    userName: user.name,
    streakDays: user.streakDays,
    messagesSent: user.messagesSent,
    goalsActive: user.goalsActive,
    todayIntentions: intentions,
    upcomingMessages: safeUpcomingMessages,
    todayHabits,
    todayEvents: events,
    vaultCount: vaultItems.length,
    habitCompletionToday,
    intentionsStreak,
  });
});

export default router;
