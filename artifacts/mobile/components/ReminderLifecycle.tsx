import { useEffect } from "react";
import { AppState } from "react-native";
import { useAuth } from "@clerk/expo";
import { onRemindersChanged, rescheduleReminders, cancelLocalReminders } from "@/utils/reminders";
import { useLocalNow } from "@/hooks/useLocalNow";
import { localDay } from "@workspace/api-client-react";

export function ReminderLifecycle() {
  const { userId } = useAuth();
  const day = localDay(useLocalNow());
  useEffect(() => {
    if (!userId) return;
    const refresh = () => { void rescheduleReminders(userId).catch(() => { /* Offline: retain existing local schedule. */ }); };
    refresh();
    const off = onRemindersChanged(refresh);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") refresh(); });
    return () => { off(); subscription.remove(); void cancelLocalReminders().catch(() => {}); };
  }, [userId, day]);
  return null;
}
