import { localDay } from "@workspace/api-client-react";

export type ReminderSettings = {
  morning: boolean; evening: boolean; people: boolean; capsules: boolean;
  morningTime: string; eveningTime: string;
};
export const DEFAULT_REMINDERS: ReminderSettings = {
  morning: true, evening: false, people: true, capsules: true,
  morningTime: "08:33", eveningTime: "20:33",
};
export type PlannedReminder = { id: string; date: Date; title: string; body: string };
type Inputs = {
  now: Date; settings: ReminderSettings; intentionDays: string[];
  people: { date: string; type: string }[]; unlockDates: string[];
};
/** Finite seven-day local calendar horizon; at most two slots on any day. */
export function planReminders({ now, settings, intentionDays, people, unlockDates }: Inputs): PlannedReminder[] {
  const result: PlannedReminder[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const key = localDay(day);
    const special = (settings.people && people.some(p => p.date.slice(0, 10) === key && ["birthday", "anniversary"].includes(p.type)))
      || (settings.capsules && unlockDates.some(date => date.slice(0, 10) === key));
    const morning = settings.morning && !intentionDays.includes(key);
    for (const slot of ["morning", "evening"] as const) {
      if (slot === "morning" ? !morning && !special : !settings.evening) continue;
      const time = slot === "morning" && special ? "09:00" : settings[`${slot}Time`];
      const [hour, minute] = time.split(":").map(Number);
      const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
      if (date <= now) continue;
      result.push({
        id: `333-reminder-${key}-${slot}`, date,
        title: slot === "evening" ? "A moment for you" : special ? "Something to remember today" : "Set today's 333",
        body: slot === "evening" ? "There’s space to reflect on your day, whenever you’re ready."
          : special ? "A birthday, anniversary, or time capsule is ready to revisit in 333 Lives."
          : "Choose three intentions for today. Start with one.",
      });
    }
  }
  return result;
}
