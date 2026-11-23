import React, { useEffect, useState } from "react";
import { Alert, Linking, Platform, Switch, Text, View } from "react-native";
import { useAuth } from "@clerk/expo";
import { DateTimeField } from "./DateTimeField";
import { useColors } from "@/hooks/useColors";
import { DEFAULT_REMINDERS, type ReminderSettings as Settings } from "@/utils/reminderPlan";
import { readReminderSettings, saveReminderSettings } from "@/utils/reminders";

export function ReminderSettings() {
  const { userId } = useAuth();
  const colors = useColors();
  const [settings, setSettings] = useState<Settings>(DEFAULT_REMINDERS);
  useEffect(() => { if (userId) void readReminderSettings(userId).then(setSettings).catch(() => Alert.alert("Couldn’t load reminders", "Please try again.")); }, [userId]);
  async function update(patch: Partial<Settings>) {
    if (!userId) return;
    try {
      if (Object.values(patch).includes(true) && Platform.OS !== "web") {
        const notifications = await import("expo-notifications");
        // Permission is requested only from the first-saved-intention prompt.
        const permission = await notifications.getPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Notifications are off", "Save your first intention to enable reminders, or allow them in device Settings.", [
            { text: "Cancel", style: "cancel" }, { text: "Open Settings", onPress: () => { void Linking.openSettings().catch(() => {}); } },
          ]);
          return;
        }
      }
      const next = { ...settings, ...patch };
      await saveReminderSettings(userId, next);
      setSettings(next);
    } catch { Alert.alert("Couldn’t save reminders", "Your previous settings are unchanged. Please try again."); }
  }
  return <View style={{ padding: 16, gap: 12 }}>
    <Text style={{ color: colors.mutedForeground }}>Local to this device. Up to two gentle reminders per day; special dates share the morning slot at 9 AM.</Text>
    {(["morning", "evening", "people", "capsules"] as const).map((field, i) => <View key={field}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
        <Text style={{ color: colors.foreground, flex: 1 }}>{["Set today's 333", "Evening wrap-up", "Birthdays & anniversaries", "Time capsules"][i]}</Text>
        <Switch accessibilityLabel={["Daily intentions reminder", "Evening reminder", "People reminders", "Time capsule reminders"][i]} value={settings[field]} onValueChange={value => void update({ [field]: value })} />
      </View>
      {(field === "morning" || field === "evening") && <DateTimeField mode="time" label={`${field === "morning" ? "Morning" : "Evening"} time`} value={settings[`${field}Time`]} onChange={value => { if (value) void update({ [`${field}Time`]: value }); }} />}
    </View>)}
  </View>;
}
