import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardQueryKey,
  getGetIntentionHistoryQueryKey,
  getGetIntentionsQueryKey,
  getGetHabitsQueryKey,
  getGetPeopleRemindersQueryKey,
  localDay,
  useCreateIntention,
  useDeleteIntention,
  useGetDashboard,
  useGetIntentionHistory,
  useGetIntentions,
  useUpdateIntention,
  useGetPeopleReminders,
  useGetEvents,
  type Intention,
  type CalendarEvent,
} from "@workspace/api-client-react";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CompletionRing } from "@/components/CompletionRing";
import { ErrorRetryView } from "@/components/ErrorRetryView";
import { FeedbackNudgeBanner } from "@/components/FeedbackNudgeBanner";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { router } from "expo-router";
import { TodayAffirmation } from "@/components/TodayAffirmation";
import { HeaderProfileButton } from "@/components/HeaderProfileButton";
import { isEnabled } from "@/constants/features";
import { TodayHabitsStrip } from "@/components/TodayHabitsStrip";
import { useLocalNow } from "@/hooks/useLocalNow";
import { useAuth } from "@clerk/expo";
import { offerRemindersAfterFirstIntention, rescheduleReminders } from "@/utils/reminders";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

const PLACEHOLDERS = [
  "Call Mom and really listen",
  "Finish the proposal draft",
  "Move my body for 30 minutes",
];

export function greeting(date: Date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Good Morning";
  if (h < 18) return "Good Afternoon";
  return "Good Evening";
}

export function isConflict(err: unknown): boolean {
  return (err as { status?: unknown } | null)?.status === 409;
}

function todayLabel(now: Date): string {
  return now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export default function TodayScreen() {
  const { userId } = useAuth();
  const now = useLocalNow();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();

  const {
    data: intentions,
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useGetIntentions();
  const { data: dashboard } = useGetDashboard();
  const { data: history } = useGetIntentionHistory();
  const { data: reminders } = useGetPeopleReminders();
  const { data: allEvents } = useGetEvents();

  const createIntention = useCreateIntention();
  const updateIntention = useUpdateIntention();
  const deleteIntention = useDeleteIntention();

  const dayKey = localDay(now);
  // Drafts are keyed by slot order and stamped with the local day they were
  // typed on, so text typed before midnight never lands on the next day.
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const draftDayRef = useRef(dayKey);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const editingIdRef = useRef<number | null>(null);
  const inflight = useRef(new Set<string>());
  const [begunDay, setBegunDay] = useState<string | null>(null);

  const sorted = [...(intentions ?? [])].sort((a, b) => a.order - b.order);
  const total = sorted.length;
  const completed = sorted.filter((i) => i.isCompleted).length;
  // One persisted line is enough to begin the day; the ring and streak still
  // only count a full 3 of 3.
  const isSet = total >= 3 || (total >= 1 && begunDay === dayKey);
  const allDone = total >= 3 && completed === total;

  const refreshToday = useCallback(() => {
    for (const queryKey of [
      getGetIntentionsQueryKey(),
      getGetDashboardQueryKey(),
      getGetIntentionHistoryQueryKey(),
      getGetHabitsQueryKey(),
      getGetPeopleRemindersQueryKey(),
    ]) qc.invalidateQueries({ queryKey });
  }, [qc]);

  // Local date change: drop stale drafts / edits and refetch the new day.
  const lastDay = useRef(dayKey);
  useEffect(() => {
    if (lastDay.current === dayKey) return;
    if (Object.values(drafts).some(text => text.trim()) || editingIdRef.current !== null) {
      Alert.alert("A new day has started", "Your unsaved intention drafts were cleared so they don't get saved to the wrong day.");
    }
    lastDay.current = dayKey;
    draftDayRef.current = dayKey;
    setDrafts({});
    editingIdRef.current = null;
    setEditingId(null);
    setEditText("");
    inflight.current.clear();
    refreshToday();
  }, [dayKey, refreshToday]);

  // Foreground: refetch everything Today shows.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshToday();
    });
    return () => sub.remove();
  }, [refreshToday]);
  const streak = history?.currentStreak ?? dashboard?.intentionsStreak ?? 0;

  // Celebrate only on the transition into "all done" — never on initial load.
  const prevAllDone = useRef<boolean | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const celebrate = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (isLoading || intentions === undefined) return;
    const prev = prevAllDone.current;
    prevAllDone.current = allDone;
    if (prev === false && allDone) {
      setCelebrating(true);
      if (Platform.OS === "ios") {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      celebrate.setValue(0);
      Animated.timing(celebrate, { toValue: 1, duration: 1100, useNativeDriver: Platform.OS !== "web" }).start(() =>
        setCelebrating(false),
      );
    }
  }, [allDone, isLoading, intentions, celebrate]);

  const usedOrders = new Set(sorted.map((i) => i.order));
  const freeOrders = [0, 1, 2].filter((o) => !usedOrders.has(o));

  function invalidate() {
    qc.invalidateQueries({ queryKey: getGetIntentionsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
    qc.invalidateQueries({ queryKey: getGetIntentionHistoryQueryKey() });
  }

  function showError(message: string) {
    Alert.alert("Something went wrong", message);
  }

  function handleConflict() {
    Alert.alert(
      "Already saved",
      "That intention was already saved for today — we've refreshed your list.",
    );
    refreshToday();
  }

  /** Persist one draft line (Done or blur). Duplicate-safe per day+slot. */
  function persistDraft(order: number): Promise<void> {
    const text = (drafts[order] ?? "").trim();
    const day = draftDayRef.current;
    const key = `${day}:${order}`;
    if (!text || usedOrders.has(order) || inflight.current.has(key)) return Promise.resolve();
    if (day !== localDay(new Date())) {
      // Crossed midnight while typing: never write into the wrong day.
      setDrafts({});
      refreshToday();
      return Promise.resolve();
    }
    inflight.current.add(key);
    return createIntention
      .mutateAsync({ data: { text, order, date: day } })
      .then(() => {
        if (userId) {
          void offerRemindersAfterFirstIntention(userId).catch(() => {});
          void rescheduleReminders(userId).catch(() => {});
        }
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setDrafts((d) => (d[order]?.trim() === text ? { ...d, [order]: "" } : d));
      })
      .catch((err) => {
        if (isConflict(err)) handleConflict();
        else showError("We couldn't save that intention. Check your connection and try again.");
      })
      .finally(() => {
        invalidate();
        // Keep the slot locked until the refetch shows it as used.
        setTimeout(() => inflight.current.delete(key), 1500);
      });
  }

  const hasAnyDraft = freeOrders.some((o) => (drafts[o] ?? "").trim().length > 0);
  const canBegin = !createIntention.isPending && (total >= 1 || hasAnyDraft);

  async function handleBegin() {
    if (!canBegin) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await Promise.all(freeOrders.map((o) => persistDraft(o)));
    setBegunDay(dayKey);
  }

  function toggle(intention: Intention) {
    Haptics.impactAsync(
      intention.isCompleted
        ? Haptics.ImpactFeedbackStyle.Light
        : Haptics.ImpactFeedbackStyle.Medium,
    );
    updateIntention.mutate(
      { id: intention.id, data: { isCompleted: !intention.isCompleted } },
      {
        onSuccess: invalidate,
        onError: () => showError("We couldn't update that intention. Please try again."),
      },
    );
  }

  function startEdit(intention: Intention) {
    editingIdRef.current = intention.id;
    setEditingId(intention.id);
    setEditText(intention.text);
  }

  function cancelEdit() {
    editingIdRef.current = null;
    setEditingId(null);
    setEditText("");
  }

  // Called from Done and blur; the ref guard prevents a double PATCH.
  function saveEdit(intention: Intention) {
    if (editingIdRef.current !== intention.id) return;
    const text = editText.trim();
    if (text.length === 0 || text === intention.text) {
      cancelEdit();
      return;
    }
    if (intention.date && intention.date.slice(0, 10) !== localDay(new Date())) {
      cancelEdit();
      refreshToday();
      return;
    }
    editingIdRef.current = null;
    updateIntention.mutate(
      { id: intention.id, data: { text } },
      {
        onSuccess: () => {
          invalidate();
          cancelEdit();
        },
        onError: (err) => {
          if (isConflict(err)) {
            cancelEdit();
            handleConflict();
            return;
          }
          editingIdRef.current = intention.id;
          showError("We couldn't save your changes. Please try again.");
        },
      },
    );
  }

  function confirmRemove(intention: Intention) {
    Alert.alert("Remove intention?", `"${intention.text}"`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          deleteIntention.mutate(
            { id: intention.id },
            {
              onSuccess: () => {
                invalidate();
                if (editingId === intention.id) cancelEdit();
              },
              onError: () =>
                showError("We couldn't remove that intention. Please try again."),
            },
          ),
      },
    ]);
  }

  const Header = (
    <>
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.greeting, { color: colors.foreground }]}>
            {greeting(now)}
          {dashboard?.userName ? (
            <Text style={{ color: colors.primary }}>, {dashboard.userName}</Text>
          ) : null}
          .
        </Text>
        <Text style={[styles.date, { color: colors.mutedForeground }]}>
          {todayLabel(now)}
        </Text>
      </View>
      {streak > 0 && (
        <View
          style={[
            styles.streakPill,
            { backgroundColor: colors.primary + "1A", borderColor: colors.primary + "40" },
          ]}
        >
          <Feather name="zap" size={14} color={colors.primary} />
          <Text style={[styles.streakPillText, { color: colors.primary }]}>
            {streak} day{streak === 1 ? "" : "s"}
          </Text>
        </View>
      )}
      <HeaderProfileButton />
    </View>
    <FeedbackNudgeBanner />
    </>
  );

  const isDecember = now.getMonth() === 11;

  // Filter calendar events to just today
  const todayStr = dayKey;
  const todayEvents: CalendarEvent[] = (allEvents ?? []).filter((ev) => {
    try {
      const d = new Date(ev.startTime);
      return localDay(d) === todayStr;
    } catch { return false; }
  }).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  function fmtTime(iso: string) {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch { return ""; }
  }

  const TodaySchedule = todayEvents.length > 0 ? (
    <View style={[{ backgroundColor: colors.card, borderColor: colors.primary + "33", borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12, gap: 6 }]}>
      <Text style={{ color: colors.mutedForeground, fontSize: 10, fontFamily: fonts.body, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 2 }}>Today's Schedule</Text>
      {todayEvents.map((ev) => (
        <View key={ev.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ev.color ?? colors.primary, marginTop: 1 }} />
          <Text style={{ color: colors.foreground, fontSize: 13, flex: 1, fontFamily: fonts.body }} numberOfLines={1}>{ev.title}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12, fontFamily: fonts.body }}>{fmtTime(ev.startTime)}{ev.endTime ? ` – ${fmtTime(ev.endTime)}` : ""}</Text>
        </View>
      ))}
    </View>
  ) : null;

  const upcomingEvents = reminders?.upcomingEvents ?? [];
  const overdueConnections = reminders?.overdueConnections ?? [];
  const hasReminders = upcomingEvents.length > 0 || overdueConnections.length > 0;

  const ComingUpStrip = hasReminders ? (
    <View style={[{ backgroundColor: colors.card, borderColor: colors.primary + "33", borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12, gap: 6 }]}>
      <Text style={{ color: colors.mutedForeground, fontSize: 10, fontFamily: fonts.body, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 2 }}>Coming Up</Text>
      {upcomingEvents.map((ev) => (
        <View key={`${ev.personId}-${ev.type}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name={ev.type === "birthday" ? "gift" : "heart"} size={13} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontSize: 13, flex: 1, fontFamily: fonts.body }}>{ev.label}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12, fontFamily: fonts.body }}>
            {ev.daysUntil === 0 ? "Today!" : ev.daysUntil === 1 ? "Tomorrow" : `In ${ev.daysUntil}d`}
          </Text>
        </View>
      ))}
      {overdueConnections.slice(0, 2).map((oc) => (
        <View key={oc.personId} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name="message-circle" size={13} color={colors.mutedForeground} />
          <Text style={{ color: colors.foreground, fontSize: 13, flex: 1, fontFamily: fonts.body }}>{oc.personName}</Text>
          <Text style={{ color: colors.destructive, fontSize: 12, fontFamily: fonts.body }}>{oc.daysSinceLastMoment}d overdue</Text>
        </View>
      ))}
    </View>
  ) : null;

  const contentTopPad = insets.top + WEB_TOP_INSET + 12;
  const contentBottomPad = insets.bottom + WEB_BOTTOM_INSET + 40;

  if (isLoading) {
    return (
      <View style={[styles.screen, styles.centerFill, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <ErrorRetryView
          message="We couldn't load your intentions. Check your connection and try again."
          onRetry={refetch}
        />
      </View>
    );
  }

  // ---- Setup state: fewer than three intentions are set ----
  if (!isSet) {
    return (
      <KeyboardAwareScrollViewCompat
        style={[styles.screen, { backgroundColor: colors.background }]}
        contentContainerStyle={{ paddingTop: contentTopPad, paddingBottom: contentBottomPad, paddingHorizontal: 20 }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
        }
      >
        {Header}
        {ComingUpStrip}
        {TodaySchedule}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.primary + "33" }]}>
          <View style={styles.cardHead}>
            <View style={[styles.cardIcon, { backgroundColor: colors.primary + "26" }]}>
              <Feather name="sunrise" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>THE 333 METHOD</Text>
              <Text style={[styles.cardTitle, { color: colors.foreground }]}>
                {total === 0 ? "Set Your 3 Intentions" : "Finish Your 3 Intentions"}
              </Text>
            </View>
          </View>
          <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
            {total === 0
              ? "What are the three things that matter most today? Name all three, then move through your day with purpose."
              : `You've named ${total} of 3 — add the ${freeOrders.length === 1 ? "last one" : "rest"} when you're ready, or begin your day now.`}
          </Text>

          {[0, 1, 2].map((slot) => {
            const existing = sorted.find((i) => i.order === slot);
            if (existing) {
              const isEditing = editingId === existing.id;
              const isBusy =
                (updateIntention.isPending && updateIntention.variables?.id === existing.id) ||
                (deleteIntention.isPending && deleteIntention.variables?.id === existing.id);
              if (isEditing) {
                return (
                  <View key={existing.id} style={[styles.row, { alignItems: "center" }]}>
                    <TextInput
                      autoFocus
                      value={editText}
                      onChangeText={setEditText}
                      onSubmitEditing={() => saveEdit(existing)}
                      onBlur={() => saveEdit(existing)}
                      accessibilityLabel={`Edit intention ${slot + 1}`}
                      style={[
                        styles.editInput,
                        { flex: 1, backgroundColor: colors.background, borderColor: colors.primary + "66", color: colors.foreground },
                      ]}
                      returnKeyType="done"
                    />
                    <Pressable onPress={() => saveEdit(existing)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Save intention" style={styles.iconBtn}>
                      {isBusy ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name="check" size={18} color={colors.primary} />}
                    </Pressable>
                    <Pressable onPress={cancelEdit} accessibilityRole="button" accessibilityLabel="Cancel edit" style={styles.iconBtn}>
                      <Feather name="x" size={18} color={colors.mutedForeground} />
                    </Pressable>
                  </View>
                );
              }
              return (
                <View key={existing.id} style={[styles.row, { alignItems: "center" }]}>
                  <View style={[styles.numFilled, { backgroundColor: colors.primary + "26", borderColor: colors.primary + "4D" }]}>
                    <Feather name="check" size={14} color={colors.primary} />
                  </View>
                  <View style={[styles.filledText, { flex: 1, backgroundColor: colors.primary + "0D", borderColor: colors.primary + "26" }]}>
                    <Text style={{ color: colors.foreground, fontFamily: fonts.body, fontSize: 15 }}>
                      {existing.text}
                    </Text>
                  </View>
                  <Pressable onPress={() => startEdit(existing)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Edit intention" style={styles.iconBtn}>
                    <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                  </Pressable>
                  <Pressable onPress={() => confirmRemove(existing)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Remove intention" style={styles.iconBtn}>
                    <Feather name="trash-2" size={16} color={colors.mutedForeground} />
                  </Pressable>
                </View>
              );
            }
            return (
              <View key={slot} style={styles.row}>
                <View style={[styles.numEmpty, { borderColor: colors.primary + "4D" }]}>
                  <Text style={{ color: colors.primary, fontFamily: fonts.serifMedium, fontSize: 14 }}>
                    {slot + 1}
                  </Text>
                </View>
                <TextInput
                  testID={`intention-draft-${slot}`}
                  accessibilityLabel={`Intention ${slot + 1}`}
                  value={drafts[slot] ?? ""}
                  onChangeText={(v) => {
                    draftDayRef.current = dayKey;
                    setDrafts((d) => ({ ...d, [slot]: v }));
                  }}
                  onSubmitEditing={() => void persistDraft(slot)}
                  onBlur={() => void persistDraft(slot)}
                  placeholder={PLACEHOLDERS[slot]}
                  placeholderTextColor={colors.mutedForeground + "99"}
                  style={[
                    styles.input,
                    { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground },
                  ]}
                  returnKeyType="done"
                />
              </View>
            );
          })}

          <Pressable
            testID="button-begin-day"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canBegin }}
            onPress={() => void handleBegin()}
            disabled={!canBegin}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.primary, opacity: !canBegin ? 0.4 : pressed ? 0.85 : 1 },
            ]}
          >
            {createIntention.isPending ? (
              <ActivityIndicator color={colors.primaryForeground} size="small" />
            ) : (
              <>
                <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
                  {total >= 1 ? "Begin My Day" : "Set My Intentions"}
                </Text>
                <Feather name="arrow-right" size={16} color={colors.primaryForeground} />
              </>
            )}
          </Pressable>
        </View>
        <TodayHabitsStrip />
        {isEnabled("aiCoach") ? <TodayAffirmation /> : null}
      </KeyboardAwareScrollViewCompat>
    );
  }

  // ---- Active state: track today's intentions ----
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={[styles.screen, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: contentTopPad, paddingBottom: contentBottomPad, paddingHorizontal: 20 }}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />
      }
    >
      {Header}
      {ComingUpStrip}
      {TodaySchedule}
      {isDecember && (
        <Pressable
          onPress={() => router.push("/review" as any)}
          style={({ pressed }) => [
            styles.reviewBanner,
            { backgroundColor: colors.primary + "15", borderColor: colors.primary + "35", opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Feather name="calendar" size={16} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.reviewBannerTitle, { color: colors.primary }]}>Year in Review</Text>
            <Text style={[styles.reviewBannerSub, { color: colors.mutedForeground }]}>Your {now.getFullYear()}, wrapped.</Text>
          </View>
          <Feather name="arrow-right" size={14} color={colors.primary} />
        </Pressable>
      )}
      <View
        style={[
          styles.card,
          {
            backgroundColor: allDone ? colors.primary + "0F" : colors.card,
            borderColor: allDone ? colors.primary + "66" : colors.primary + "33",
          },
        ]}
      >
        <View style={styles.cardHead}>
          <View style={[styles.cardIcon, { backgroundColor: colors.primary + "26" }]}>
            <Feather name="sunrise" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: colors.primary }]}>THE 333 METHOD</Text>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>Today's Intentions</Text>
          </View>
        </View>

        <View style={styles.ringRow}>
          <View style={styles.ringWrap}>
            <View>
              <CompletionRing completed={completed} total={3} />
              {celebrating && (
                <Animated.View
                  testID="intentions-celebration"
                  pointerEvents="none"
                  style={[
                    styles.celebrateRing,
                    {
                      borderColor: colors.primary,
                      opacity: celebrate.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.9, 0] }),
                      transform: [{ scale: celebrate.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.6] }) }],
                    },
                  ]}
                />
              )}
            </View>
            <Text style={[styles.ringLabel, { color: colors.mutedForeground }]}>
              {allDone ? "ALL COMPLETE" : `${completed} OF 3 DONE`}
            </Text>
          </View>
        </View>

        <View style={{ gap: 6 }}>
          {sorted.map((intention) => {
            const isEditing = editingId === intention.id;
            const isBusy =
              (updateIntention.isPending && updateIntention.variables?.id === intention.id) ||
              (deleteIntention.isPending && deleteIntention.variables?.id === intention.id);

            if (isEditing) {
              return (
                <View
                  key={intention.id}
                  style={[styles.intentionRow, { backgroundColor: colors.muted + "40" }]}
                >
                  <TextInput
                    autoFocus
                    value={editText}
                    onChangeText={setEditText}
                    onSubmitEditing={() => saveEdit(intention)}
                    onBlur={() => saveEdit(intention)}
                    accessibilityLabel="Edit intention"
                    style={[
                      styles.editInput,
                      { backgroundColor: colors.background, borderColor: colors.primary + "66", color: colors.foreground },
                    ]}
                    returnKeyType="done"
                  />
                  <Pressable onPress={() => saveEdit(intention)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Save intention" style={styles.iconBtn}>
                    {isBusy ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Feather name="check" size={18} color={colors.primary} />
                    )}
                  </Pressable>
                  <Pressable onPress={cancelEdit} accessibilityRole="button" accessibilityLabel="Cancel edit" style={styles.iconBtn}>
                    <Feather name="x" size={18} color={colors.mutedForeground} />
                  </Pressable>
                </View>
              );
            }

            return (
              <View key={intention.id} style={styles.intentionRow}>
                <Pressable
                  onPress={() => toggle(intention)}
                  disabled={isBusy}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: intention.isCompleted, disabled: isBusy }}
                  accessibilityLabel={intention.text}
                  style={styles.intentionMain}
                >
                  <Feather
                    name={intention.isCompleted ? "check-circle" : "circle"}
                    size={22}
                    color={intention.isCompleted ? colors.primary : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.intentionText,
                      {
                        color: intention.isCompleted ? colors.mutedForeground : colors.foreground,
                        textDecorationLine: intention.isCompleted ? "line-through" : "none",
                      },
                    ]}
                  >
                    {intention.text}
                  </Text>
                </Pressable>
                <Pressable onPress={() => startEdit(intention)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Edit intention" style={styles.iconBtn}>
                  <Feather name="edit-2" size={16} color={colors.mutedForeground} />
                </Pressable>
                <Pressable onPress={() => confirmRemove(intention)} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Remove intention" style={styles.iconBtn}>
                  <Feather name="trash-2" size={16} color={colors.mutedForeground} />
                </Pressable>
              </View>
            );
          })}
          {freeOrders.map((slot) => (
            <View key={`draft-${slot}`} style={[styles.row, { marginBottom: 0, paddingHorizontal: 8 }]}>
              <View style={[styles.numEmpty, { borderColor: colors.primary + "4D" }]}>
                <Text style={{ color: colors.primary, fontFamily: fonts.serifMedium, fontSize: 14 }}>{slot + 1}</Text>
              </View>
              <TextInput
                testID={`intention-draft-${slot}`}
                accessibilityLabel={`Intention ${slot + 1}`}
                value={drafts[slot] ?? ""}
                onChangeText={(v) => {
                  draftDayRef.current = dayKey;
                  setDrafts((d) => ({ ...d, [slot]: v }));
                }}
                onSubmitEditing={() => void persistDraft(slot)}
                onBlur={() => void persistDraft(slot)}
                placeholder={PLACEHOLDERS[slot]}
                placeholderTextColor={colors.mutedForeground + "99"}
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
                returnKeyType="done"
              />
            </View>
          ))}
        </View>

        {allDone && (
          <View style={[styles.doneNote, { borderColor: colors.primary + "26" }]}>
            <Feather name="award" size={16} color={colors.primary} />
            <Text style={[styles.doneText, { color: colors.primary }]}>
              All three, complete. That's how legacies get built — one day at a time.
            </Text>
          </View>
        )}
      </View>
      <TodayHabitsStrip />
      {isEnabled("aiCoach") ? <TodayAffirmation /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centerFill: { alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 24,
    gap: 12,
  },
  greeting: { fontFamily: fonts.serifBold, fontSize: 30, lineHeight: 36 },
  date: { fontFamily: fonts.sub, fontSize: 15, marginTop: 4 },
  streakPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 4,
  },
  streakPillText: { fontFamily: fonts.subSemibold, fontSize: 13 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 22,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 2 },
  cardTitle: { fontFamily: fonts.serif, fontSize: 22, marginTop: 2 },
  cardBody: { fontFamily: fonts.sub, fontSize: 14, lineHeight: 21, marginBottom: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  numEmpty: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  numFilled: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filledText: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  input: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 999,
    paddingVertical: 14,
    marginTop: 8,
  },
  primaryBtnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
  ringRow: { alignItems: "center", marginBottom: 20 },
  ringWrap: { alignItems: "center", gap: 10 },
  ringLabel: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.5 },
  intentionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  intentionMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  intentionText: { flex: 1, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  editInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  reviewBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  reviewBannerTitle: { fontSize: 13, fontFamily: fonts.subSemibold },
  reviewBannerSub: { fontSize: 12, fontFamily: fonts.body },
  celebrateRing: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 3,
  },
  doneNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 14,
  },
  doneText: { flex: 1, fontFamily: fonts.serifItalic, fontSize: 14, lineHeight: 20 },
});
