import { Feather } from "@expo/vector-icons";
import { useGetPeople } from "@workspace/api-client-react";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ErrorRetryView } from "@/components/ErrorRetryView";
import { HeaderBackButton } from "@/components/HeaderBackButton";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { usePulseModeration } from "@/utils/moderation";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;

/** Map blocked userIds to names only via the user's own People entries. */
export function blockedDisplayName(userId: number, people: { linkedUserId?: number | null; name: string }[] | undefined) {
  const match = (people ?? []).find((p) => p.linkedUserId === userId);
  return match?.name ?? `Person #${userId}`;
}

export default function BlockedPeopleScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { blocks, blocksLoading, blocksError, refetchBlocks, unblockUser } = usePulseModeration();
  const { data: people } = useGetPeople();
  const [pending, setPending] = useState<number | null>(null);

  function confirmUnblock(userId: number, name: string) {
    const run = async () => {
      setPending(userId);
      try {
        await unblockUser(userId);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        Alert.alert("Couldn't unblock", "Please try again.");
      } finally {
        setPending(null);
      }
    };
    Alert.alert(`Unblock ${name}?`, "Their What's Good posts will be visible to you again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Unblock", onPress: () => void run() },
    ]);
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + WEB_TOP_INSET + 8, paddingBottom: insets.bottom + 120, paddingHorizontal: 20 }}
    >
      <View style={s.header}>
        <HeaderBackButton />
        <Text accessibilityRole="header" style={[s.title, { color: colors.foreground }]}>Blocked People</Text>
      </View>
      <Text style={[s.sub, { color: colors.mutedForeground }]}>
        People you've blocked in What's Good. Their posts stay hidden from you.
      </Text>

      {blocksLoading ? (
        <View style={{ gap: 10 }} testID="blocked-loading">
          {[0, 1].map((i) => <View key={i} style={[s.row, { backgroundColor: colors.muted, borderColor: colors.border, height: 60 }]} />)}
        </View>
      ) : blocksError ? (
        <ErrorRetryView message="Couldn't load your blocked list." onRetry={refetchBlocks} />
      ) : blocks.length === 0 ? (
        <View style={s.empty} testID="blocked-empty">
          <Feather name="shield" size={28} color={colors.primary} />
          <Text style={[s.emptyText, { color: colors.mutedForeground }]}>You haven't blocked anyone.</Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {blocks.map((b) => {
            const name = blockedDisplayName(b.userId, people as any);
            const busy = pending === b.userId;
            return (
              <View key={b.userId} testID={`blocked-row-${b.userId}`} style={[s.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[s.name, { color: colors.foreground }]}>{name}</Text>
                  <Text style={[s.meta, { color: colors.mutedForeground }]}>
                    Blocked {new Date(b.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </Text>
                </View>
                <Pressable
                  testID={`button-unblock-${b.userId}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Unblock ${name}`}
                  disabled={busy}
                  onPress={() => confirmUnblock(b.userId, name)}
                  style={[s.unblock, { borderColor: colors.primary + "66" }]}
                >
                  {busy ? <ActivityIndicator size="small" color={colors.primary} /> : (
                    <Text style={{ color: colors.primary, fontFamily: fonts.subSemibold, fontSize: 13 }}>Unblock</Text>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { fontFamily: fonts.serif, fontSize: 26 },
  sub: { fontFamily: fonts.sub, fontSize: 13, marginTop: 4, marginBottom: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 14, padding: 14 },
  name: { fontFamily: fonts.body, fontSize: 15 },
  meta: { fontFamily: fonts.sub, fontSize: 12, marginTop: 2 },
  unblock: { minHeight: 44, minWidth: 88, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 10, paddingTop: 40 },
  emptyText: { fontFamily: fonts.body, fontSize: 14 },
});
