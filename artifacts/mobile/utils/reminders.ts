import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Platform } from "react-native";
import { getIntentions, getMessages, getPeopleReminders, localDay } from "@workspace/api-client-react";
import { DEFAULT_REMINDERS, planReminders, type ReminderSettings } from "./reminderPlan";

const key = (user: string) => `333-reminders:${user}`;
let queue: Promise<unknown> = Promise.resolve();
export const REMINDERS_CHANGED = "333-reminders-changed";
const listeners = new Set<() => void>();
export function onRemindersChanged(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export async function readReminderSettings(user: string): Promise<ReminderSettings> {
  const raw = await AsyncStorage.getItem(key(user));
  return { ...DEFAULT_REMINDERS, ...(raw ? JSON.parse(raw) : {}) };
}
export async function saveReminderSettings(user: string, settings: ReminderSettings) {
  await AsyncStorage.setItem(key(user), JSON.stringify(settings));
  listeners.forEach(fn => fn());
}
async function clearScheduledReminders() {
  if (Platform.OS === "web") return;
  const notifications = await import("expo-notifications");
  for (const item of await notifications.getAllScheduledNotificationsAsync()) {
    if (item.identifier.startsWith("333-reminder-")) await notifications.cancelScheduledNotificationAsync(item.identifier);
  }
}
export function cancelLocalReminders() {
  const pending = queue.then(clearScheduledReminders, clearScheduledReminders);
  queue = pending.catch(() => {});
  return pending;
}
export function rescheduleReminders(user: string) {
  const run = async () => {
    if (Platform.OS === "web") return;
    const notifications = await import("expo-notifications");
    const permission = await notifications.getPermissionsAsync();
    if (!permission.granted) { await clearScheduledReminders(); return; }
    const now = new Date();
    const [settings, intentions, people, messages] = await Promise.all([
      readReminderSettings(user), getIntentions({ date: localDay(now) }), getPeopleReminders(), getMessages(),
    ]);
    const planned = planReminders({
      now, settings, intentionDays: intentions.length ? [localDay(now)] : [],
      people: people.upcomingEvents.map(event => ({
        type: event.type,
        // Endpoint dates are the original birthday/anniversary, not the occurrence year.
        date: localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + event.daysUntil)),
      })), unlockDates: messages.filter(m => !m.isUnlocked).map(m => m.unlockDate),
    });
    await clearScheduledReminders();
    for (const item of planned) await notifications.scheduleNotificationAsync({
      identifier: item.id,
      content: { title: item.title, body: item.body, sound: "default" },
      trigger: { type: notifications.SchedulableTriggerInputTypes.DATE, date: item.date },
    });
  };
  // Serialize lifecycle and setting changes; never interleave cancellation and scheduling.
  const pending = queue.then(run, run);
  queue = pending.catch(() => {});
  return pending;
}
export async function offerRemindersAfterFirstIntention(user: string) {
  if (Platform.OS === "web") return;
  const promptKey = `${key(user)}:asked`;
  if (await AsyncStorage.getItem(promptKey)) return;
  await AsyncStorage.setItem(promptKey, "yes");
  Alert.alert("Gentle reminders", "Allow reminders for your daily intentions, people, and time capsules?", [
    { text: "Not now", style: "cancel" },
    { text: "Continue", onPress: () => {
      void (async () => {
        const notifications = await import("expo-notifications");
        await notifications.requestPermissionsAsync();
        await rescheduleReminders(user);
      })().catch(() => Alert.alert("Reminders unavailable", "You can try again from Profile → Reminders."));
    } },
  ]);
}
