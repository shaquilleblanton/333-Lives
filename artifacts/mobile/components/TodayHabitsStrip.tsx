import { Feather } from "@expo/vector-icons";
import { useGetHabits } from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { useHabitActions, type HabitMood } from "@/hooks/useHabitActions";

/** Compact habits strip for Today: one-tap check-in, streaks, link to Habits. */
export function TodayHabitsStrip() {
  const colors = useColors();
  const { data, isLoading, isError, refetch } = useGetHabits();
  const { checkInHabit, undoHabit, setHabitMood, isBusy } = useHabitActions();
  const [webPicker, setWebPicker] = useState<{ id: number; name: string; checked: boolean } | null>(null);
  const MOODS: { value: HabitMood; label: string }[] = [
    { value: "great", label: "Great" },
    { value: "okay", label: "Okay" },
    { value: "struggling", label: "Struggling" },
  ];
  const habits = (data ?? []).filter((h) => !!h?.id);
  const done = habits.filter((h) => h.checkedInToday).length;

  function tap(id: number, already: boolean) {
    if (already) undoHabit(id);
    else checkInHabit(id, "great");
  }

  function hold(id: number, name: string, already: boolean) {
    const pick = (m: HabitMood) => () => setHabitMood(id, m, already);
    if (Platform.OS === "web") {
      // Alert button arrays are native-only; use an in-app sheet on web.
      setWebPicker({ id, name, checked: already });
      return;
    }
    Alert.alert(name, already ? "Change today's mood" : "How did it go?", [
      { text: "Great", onPress: pick("great") },
      { text: "Okay", onPress: pick("okay") },
      { text: "Struggling", onPress: pick("struggling") },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <View testID="today-habits-strip" style={[s.card, { backgroundColor: colors.card, borderColor: colors.primary + "33" }]}>
      <Pressable onPress={() => router.push("/(tabs)/habits" as any)} style={s.head} accessibilityRole="button" accessibilityLabel="Open Habits">
        <Text style={[s.label, { color: colors.mutedForeground }]}>Habits</Text>
        {habits.length > 0 && (
          <Text style={[s.count, { color: colors.primary }]}>{done}/{habits.length}</Text>
        )}
        <View style={{ flex: 1 }} />
        <Text style={[s.link, { color: colors.primary }]}>All habits</Text>
        <Feather name="chevron-right" size={13} color={colors.primary} />
      </Pressable>

      {isLoading ? (
        <View testID="today-habits-loading" style={s.row}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[s.chip, s.skel, { backgroundColor: colors.muted, borderColor: colors.border }]} />
          ))}
        </View>
      ) : isError ? (
        <Pressable onPress={() => refetch()} style={s.errRow} testID="today-habits-error">
          <Feather name="alert-circle" size={14} color={colors.destructive} />
          <Text style={[s.muted, { color: colors.mutedForeground, flex: 1 }]}>Couldn't load habits.</Text>
          <Text style={[s.link, { color: colors.primary }]}>Retry</Text>
        </Pressable>
      ) : habits.length === 0 ? (
        <Pressable onPress={() => router.push("/(tabs)/habits" as any)} style={s.errRow}>
          <Feather name="plus-circle" size={14} color={colors.primary} />
          <Text style={[s.muted, { color: colors.mutedForeground }]}>Add a habit to track it here.</Text>
        </Pressable>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
          {habits.map((h) => {
            const busy = isBusy(h.id);
            const on = h.checkedInToday;
            return (
              <Pressable
                key={h.id}
                testID={`today-habit-${h.id}`}
                accessibilityRole="button"
                accessibilityState={{ checked: on, busy }}
                accessibilityLabel={`${h.name}${on ? ", done today, tap to undo" : ", tap to check in, hold to choose mood"}`}
                onPress={() => tap(h.id, on)}
                onLongPress={() => hold(h.id, h.name, on)}
                style={({ pressed }) => [
                  s.chip,
                  { minHeight: 44 },
                  {
                    backgroundColor: on ? colors.primary + "1A" : colors.background,
                    borderColor: on ? colors.primary + "66" : colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Feather name={on ? "check-circle" : "circle"} size={15} color={on ? colors.primary : colors.mutedForeground} />
                )}
                <Text numberOfLines={1} style={[s.name, { color: on ? colors.primary : colors.foreground }]}>{h.name}</Text>
                {(h.currentStreak ?? 0) > 0 && (
                  <View style={s.streak}>
                    <Feather name="zap" size={10} color={colors.primary} />
                    <Text style={[s.streakText, { color: colors.primary }]}>{h.currentStreak}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      <Modal visible={webPicker != null} transparent animationType="fade" onRequestClose={() => setWebPicker(null)}>
        <View style={[s.backdrop, { backgroundColor: colors.background + "CC" }]}>
          <View testID="today-habit-mood-sheet" style={[s.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text accessibilityRole="header" style={[s.sheetTitle, { color: colors.foreground }]}>{webPicker?.name}</Text>
            <Text style={[s.muted, { color: colors.mutedForeground, marginBottom: 8 }]}>How did it go?</Text>
            {MOODS.map((m) => (
              <Pressable
                key={m.value}
                testID={`today-mood-${m.value}`}
                accessibilityRole="button"
                onPress={() => {
                  const target = webPicker;
                  setWebPicker(null);
                  if (target) setHabitMood(target.id, m.value, target.checked);
                }}
                style={s.sheetBtn}
              >
                <Text style={[s.name, { color: colors.foreground }]}>{m.label}</Text>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => setWebPicker(null)} style={s.sheetBtn}>
              <Text style={[s.name, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  label: { fontFamily: fonts.body, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase" },
  count: { fontFamily: fonts.subSemibold, fontSize: 11 },
  link: { fontFamily: fonts.sub, fontSize: 12 },
  row: { flexDirection: "row", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 200 },
  skel: { width: 96, height: 34 },
  name: { fontFamily: fonts.body, fontSize: 13, flexShrink: 1 },
  streak: { flexDirection: "row", alignItems: "center", gap: 2 },
  streakText: { fontFamily: fonts.subSemibold, fontSize: 11 },
  errRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backdrop: { flex: 1, justifyContent: "center", padding: 24 },
  sheet: { borderWidth: 1, borderRadius: 18, padding: 20 },
  sheetTitle: { fontFamily: fonts.serif, fontSize: 20, marginBottom: 4 },
  sheetBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  muted: { fontFamily: fonts.body, fontSize: 13 },
});
