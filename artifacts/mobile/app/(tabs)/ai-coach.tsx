import { Feather } from "@expo/vector-icons";
import {
  getAnthropicCoachInsights,
  getGetAnthropicCoachInsightsQueryKey,
  useGetAnthropicCoachInsights,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";

import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { AiConsentCard, useAiAccess } from "@/components/AiConsentCard";
import { aiErrorMessage } from "@/utils/aiErrors";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

function StatPill({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 14,
        paddingVertical: 10,
        alignItems: "center",
        minWidth: 90,
        maxWidth: 220,
        flexShrink: 1,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.serif,
          fontSize: value.length > 6 ? 14 : 20,
          color: colors.primary,
          lineHeight: value.length > 6 ? 19 : 24,
          textAlign: "center",
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          fontFamily: fonts.subSemibold,
          fontSize: 11,
          color: colors.mutedForeground,
          textTransform: "uppercase",
          letterSpacing: 0.8,
          marginTop: 2,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export default function AiCoachScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const s = styles(colors);

  const qc = useQueryClient();
  const ai = useAiAccess();
  const coachKey = getGetAnthropicCoachInsightsQueryKey();
  const {
    data,
    isLoading: queryLoading,
    isError,
    error,
    refetch,
  } = useGetAnthropicCoachInsights(undefined, { query: { enabled: ai.allowed, queryKey: coachKey, retry: false } });
  const isLoading = ai.isLoading || (ai.allowed && queryLoading);
  const [isRefetching, setIsRefetching] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);

  // refresh=true consumes one of the three daily coach calls.
  async function handleRefresh() {
    if (!ai.allowed) return;
    setRefreshNote(null);
    setIsRefetching(true);
    try {
      const fresh = await getAnthropicCoachInsights({ refresh: true });
      qc.setQueryData(coachKey, fresh);
    } catch (err) {
      setRefreshNote(aiErrorMessage(err, "coach"));
    } finally {
      setIsRefetching(false);
    }
  }

  return (
    <View style={[s.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[s.header, { paddingTop: insets.top + WEB_TOP_INSET + 16 }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, padding: 4 }]}
        >
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.title}>Life Coach</Text>
          <Text style={s.subtitle}>Your personalized daily insight</Text>
        </View>
        <Pressable
          onPress={handleRefresh}
          disabled={isRefetching || isLoading || !ai.allowed}
          hitSlop={10}
          style={({ pressed }) => [
            { opacity: isRefetching || isLoading ? 0.4 : pressed ? 0.7 : 1, padding: 4 },
          ]}
          accessibilityLabel="Refresh insights"
        >
          <Feather
            name="refresh-cw"
            size={18}
            color={colors.primary}
            style={{ transform: [{ rotate: isRefetching ? "180deg" : "0deg" }] }}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          s.content,
          { paddingBottom: insets.bottom + WEB_BOTTOM_INSET + 24 },
        ]}
      >
        {!ai.isLoading && !ai.allowed ? (
          <AiConsentCard disabled={ai.disabled} />
        ) : isLoading ? (
          <View style={s.loadingState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={s.loadingText}>
              Reviewing your habits and intentions…
            </Text>
          </View>
        ) : isError ? (
          <View style={s.errorState}>
            <Feather name="alert-circle" size={32} color={colors.mutedForeground} style={{ marginBottom: 8 }} />
            <Text style={s.errorTitle}>Couldn't load insights</Text>
            <Text style={s.errorBody}>{aiErrorMessage(error, "coach")}</Text>
            <Pressable
              onPress={() => refetch()}
              style={({ pressed }) => [s.retryBtn, { opacity: pressed ? 0.8 : 1 }]}
            >
              <Text style={s.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Stats row */}
            {data && (
              <View style={s.statsRow}>
                <StatPill
                  label="Streak"
                  value={`${data.streakDays}d`}
                  colors={colors}
                />
                {data.intentionsSummary ? (
                  <StatPill
                    label="Today"
                    value={data.intentionsSummary || "-"}
                    colors={colors}
                  />
                ) : null}
              </View>
            )}

            {refreshNote ? <Text testID="coach-refresh-note" style={s.errorBody}>{refreshNote}</Text> : null}

            {/* Coach message */}
            <View style={s.insightCard}>
              <View style={s.insightHeader}>
                <View style={s.coachAvatar}>
                  <Feather name="compass" size={20} color={colors.primary} />
                </View>
                <View>
                  <Text style={s.coachLabel}>Your AI Coach</Text>
                  <Text style={s.coachTime}>
                    {new Date().toLocaleDateString(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  </Text>
                </View>
              </View>
              <Text style={s.insightText}>{data?.insights}</Text>
            </View>

            {/* Habits context */}
            {data?.habitsSummary && data.habitsSummary !== "No habits tracked yet." && (
              <View style={s.contextCard}>
                <Text style={s.contextLabel}>Your habits</Text>
                <Text style={s.contextText}>{data.habitsSummary}</Text>
              </View>
            )}

            {/* Intentions context */}
            {data?.intentionsSummary && (
              <View style={s.contextCard}>
                <Text style={s.contextLabel}>Today's intentions</Text>
                <Text style={s.contextText}>{data.intentionsSummary}</Text>
              </View>
            )}

            <Text style={s.disclaimer}>
              You can refresh up to three times a day. Insights are based
              on your name, streak, habits and goals.
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function styles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: { flex: 1 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    title: {
      fontFamily: fonts.serif,
      fontSize: 26,
      color: colors.foreground,
      lineHeight: 30,
    },
    subtitle: {
      fontFamily: fonts.body,
      fontSize: 13,
      color: colors.mutedForeground,
      marginTop: 1,
    },
    content: { padding: 20, gap: 14 },
    statsRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
    insightCard: {
      backgroundColor: colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.primary + "40",
      padding: 18,
    },
    insightHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: 14,
    },
    coachAvatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primary + "20",
      alignItems: "center",
      justifyContent: "center",
    },
    coachLabel: {
      fontFamily: fonts.sub,
      fontSize: 14,
      color: colors.primary,
    },
    coachTime: {
      fontFamily: fonts.body,
      fontSize: 12,
      color: colors.mutedForeground,
      marginTop: 1,
    },
    insightText: {
      fontFamily: fonts.body,
      fontSize: 15,
      color: colors.foreground,
      lineHeight: 24,
    },
    contextCard: {
      backgroundColor: colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
    },
    contextLabel: {
      fontFamily: fonts.subSemibold,
      fontSize: 11,
      color: colors.mutedForeground,
      textTransform: "uppercase",
      letterSpacing: 1,
      marginBottom: 6,
    },
    contextText: {
      fontFamily: fonts.body,
      fontSize: 14,
      color: colors.foreground,
      lineHeight: 20,
    },
    loadingState: {
      alignItems: "center",
      paddingVertical: 60,
      gap: 16,
    },
    loadingText: {
      fontFamily: fonts.body,
      fontSize: 15,
      color: colors.mutedForeground,
      textAlign: "center",
    },
    errorState: {
      alignItems: "center",
      paddingVertical: 60,
      gap: 8,
    },
    errorIcon: { fontSize: 40, marginBottom: 8 },
    errorTitle: {
      fontFamily: fonts.sub,
      fontSize: 18,
      color: colors.foreground,
    },
    errorBody: {
      fontFamily: fonts.body,
      fontSize: 14,
      color: colors.mutedForeground,
      textAlign: "center",
    },
    retryBtn: {
      marginTop: 8,
      backgroundColor: colors.primary,
      paddingHorizontal: 24,
      paddingVertical: 10,
      borderRadius: 10,
    },
    retryText: {
      fontFamily: fonts.sub,
      fontSize: 15,
      color: "#fff",
    },
    disclaimer: {
      fontFamily: fonts.body,
      fontSize: 12,
      color: colors.mutedForeground,
      textAlign: "center",
      lineHeight: 18,
      paddingHorizontal: 8,
    },
  });
}
