import { Feather } from "@expo/vector-icons";
import {
  useGetHabits,
  useGetGoals,
  useCreateGoal,
  useUpdateGoal,
  useDeleteGoal,
  getGetGoalsQueryKey,
  useGetJournalEntries,
  useCreateJournalEntry,
  useUpdateJournalEntry,
  useDeleteJournalEntry,
  getGetJournalEntriesQueryKey,
  localDay,
  parseLocalDay,
} from "@workspace/api-client-react";
import type { Goal, JournalEntry } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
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
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { ScreenBackButton } from "@/components/ScreenBackButton";
import { DateTimeField } from "@/components/DateTimeField";
import { moodColors } from "@/constants/colors";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

type Tab = "goals" | "journal";

const GOAL_CATEGORIES = ["personal", "financial", "health", "relationships", "career", "spiritual"] as const;
const MOODS = ["great", "good", "okay", "rough", "struggling"] as const;
type Mood = typeof MOODS[number];

const MOOD_COLORS: Record<Mood, string> = moodColors;

function dayLabel(value: string | null | undefined, opts: Intl.DateTimeFormatOptions): string {
  const d = value ? parseLocalDay(value.slice(0, 10)) : null;
  return d ? d.toLocaleDateString("en-US", opts) : "";
}

/** Goal update body; a cleared target date is sent as null only if one existed. */
export function buildGoalPayload(existing: Goal | null, draft: { title: string; category: string; targetDate: string | null }) {
  const out: Record<string, unknown> = { title: draft.title.trim(), category: draft.category };
  if (draft.targetDate) out.targetDate = draft.targetDate;
  else if (existing?.targetDate) out.targetDate = null;
  return out;
}

// ── Habits summary (full habit management lives on the Habits tab) ──
export function HabitsSummary({ colors }: { colors: ReturnType<typeof useColors> }) {
  const { data: habits, isLoading, isError, refetch } = useGetHabits();
  const list = (habits ?? []).filter((h) => !!h?.id);
  const done = list.filter((h) => h.checkedInToday).length;
  const total = list.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <Pressable
      testID="growth-habits-summary"
      accessibilityRole="button"
      accessibilityLabel={`Habits, ${done} of ${total} done today. Open Habits.`}
      onPress={() => (isError ? refetch() : router.push("/(tabs)/habits" as any))}
      style={({ pressed }) => [sStyles.summary, { backgroundColor: colors.card, borderColor: colors.primary + "33", opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[sStyles.summaryIcon, { backgroundColor: colors.primary + "1A" }]}>
        <Feather name="check-circle" size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[sStyles.fieldLabel, { color: colors.mutedForeground }]}>Today's habits</Text>
        {isLoading ? (
          <View style={[sStyles.progressBar, { backgroundColor: colors.border, marginTop: 8, width: "60%" }]} />
        ) : isError ? (
          <Text style={[sStyles.cardSub, { color: colors.mutedForeground }]}>Couldn't load. Tap to retry.</Text>
        ) : total === 0 ? (
          <Text style={[sStyles.cardTitle, { color: colors.foreground, marginTop: 2 }]}>Start your first habit</Text>
        ) : (
          <>
            <Text style={[sStyles.cardTitle, { color: colors.foreground, marginTop: 2 }]}>
              <Text style={{ color: colors.primary }}>{done}</Text>/{total} done
            </Text>
            <View style={[sStyles.progressBar, { backgroundColor: colors.border, marginTop: 6 }]}>
              <View style={[sStyles.progressFill, { backgroundColor: colors.primary, width: `${pct}%` as any }]} />
            </View>
          </>
        )}
      </View>
      <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

const AI_TOOLS: { key: string; label: string; sub: string; icon: keyof typeof Feather.glyphMap; route: string }[] = [
  { key: "coach", label: "Life Coach", sub: "Daily insights", icon: "compass", route: "/(tabs)/ai-coach" },
  { key: "affirm", label: "Affirmations", sub: "Made for you", icon: "sun", route: "/(tabs)/ai-affirmations" },
  { key: "chat", label: "AI Chat", sub: "Talk it through", icon: "message-circle", route: "/(tabs)/ai-chat" },
];

// ── Goals ──────────────────────────────────────────────────────────────
function GoalsSection({ colors }: { colors: ReturnType<typeof useColors> }) {
  const qc = useQueryClient();
  const { data: goals, isLoading, refetch, isRefetching } = useGetGoals();
  const createGoal = useCreateGoal();
  const updateGoal = useUpdateGoal();
  const deleteGoal = useDeleteGoal();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<typeof GOAL_CATEGORIES[number]>("personal");
  const [targetDate, setTargetDate] = useState<string | null>(null);

  function openCreate() { setEditing(null); setTitle(""); setCategory("personal"); setTargetDate(null); setFormOpen(true); }
  function openEdit(g: Goal) {
    setEditing(g); setTitle(g.title);
    setCategory((GOAL_CATEGORIES as readonly string[]).includes(g.category) ? g.category as typeof GOAL_CATEGORIES[number] : "personal");
    setTargetDate(g.targetDate ? g.targetDate.slice(0, 10) : null);
    setFormOpen(true);
  }
  function confirmDeleteGoal(g: Goal) {
    Alert.alert("Delete goal?", `"${g.title}" and its progress will be removed.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await deleteGoal.mutateAsync({ id: g.id }); invalidate(); }
        catch { Alert.alert("Couldn't delete goal", "Please try again."); }
      } },
    ]);
  }

  function invalidate() { qc.invalidateQueries({ queryKey: getGetGoalsQueryKey() }); }

  async function adjustProgress(id: number, current: number, delta: number) {
    const next = Math.min(100, Math.max(0, current + delta));
    try {
      await updateGoal.mutateAsync({ id, data: { progress: next, isCompleted: next >= 100 } as any });
      invalidate();
    } catch { Alert.alert("Couldn't update progress", "Please try again."); }
  }

  async function handleCreate() {
    if (!title.trim()) return;
    try {
      const body = buildGoalPayload(editing, { title, category, targetDate });
      if (editing) await updateGoal.mutateAsync({ id: editing.id, data: body as any });
      else await createGoal.mutateAsync({ data: body as any });
      invalidate();
      setFormOpen(false);
      setEditing(null);
      setTitle(""); setTargetDate(null);
    } catch { Alert.alert("Couldn't save goal", "Please try again."); }
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}>
      <View style={[sStyles.row, { marginBottom: 16 }]}>
        <Text style={[sStyles.sectionTitle, { color: colors.foreground }]}>Goals</Text>
        <Pressable onPress={openCreate} accessibilityLabel="Add goal" style={[sStyles.addBtn, { backgroundColor: colors.primary }]}>
          <Feather name="plus" size={16} color={colors.primaryForeground} />
        </Pressable>
      </View>

      {isLoading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> :
        (goals ?? []).length === 0 ? (
          <View style={sStyles.empty}>
            <Feather name="target" size={36} color={colors.mutedForeground + "50"} />
            <Text style={[sStyles.emptyTitle, { color: colors.foreground }]}>No goals set</Text>
            <Text style={[sStyles.emptySub, { color: colors.mutedForeground }]}>Set a goal and pursue it with intention.</Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {(goals ?? []).map(g => {
              const progress = typeof g.progress === "number" ? g.progress : 0;
              return (
                <View key={g.id} style={[sStyles.card, { backgroundColor: colors.card, borderColor: g.isCompleted ? colors.primary + "40" : colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <View style={sStyles.row}>
                      <Text style={[sStyles.cardTitle, { color: colors.foreground, flex: 1 }]}>{g.title}</Text>
                      <Pressable testID={`button-edit-goal-${g.id}`} onPress={() => openEdit(g)} accessibilityRole="button" accessibilityLabel={`Edit ${g.title}`} style={sStyles.iconBtn}>
                        <Feather name="edit-2" size={14} color={colors.mutedForeground} />
                      </Pressable>
                      <Pressable testID={`button-delete-goal-${g.id}`} onPress={() => confirmDeleteGoal(g)} accessibilityRole="button" accessibilityLabel={`Delete ${g.title}`} style={sStyles.iconBtn}>
                        <Feather name="trash-2" size={14} color={colors.destructive} />
                      </Pressable>
                    </View>
                    <Text style={[sStyles.cardMeta, { color: colors.mutedForeground }]}>
                      {g.category} · {g.isCompleted ? "completed" : "active"}
                      {dayLabel(g.targetDate, { month: "short", day: "numeric", year: "numeric" }) ? ` · by ${dayLabel(g.targetDate, { month: "short", day: "numeric", year: "numeric" })}` : ""}
                    </Text>
                    {/* Progress bar */}
                    <View style={{ marginTop: 10 }}>
                      <View style={[sStyles.progressBar, { backgroundColor: colors.border }]}>
                        <View style={[sStyles.progressFill, { backgroundColor: colors.primary, width: `${progress}%` as any }]} />
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
                        <Text style={[sStyles.cardMeta, { color: colors.mutedForeground }]}>{progress}% complete</Text>
                        {!g.isCompleted ? (
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            <Pressable
                              onPress={() => adjustProgress(g.id, progress, -10)}
                              disabled={updateGoal.isPending || progress <= 0}
                              style={[sStyles.progressBtn, { borderColor: colors.border, opacity: progress <= 0 ? 0.3 : 1 }]}
                            >
                              <Feather name="minus" size={12} color={colors.mutedForeground} />
                            </Pressable>
                            <Pressable
                              onPress={() => adjustProgress(g.id, progress, 10)}
                              disabled={updateGoal.isPending || progress >= 100}
                              style={[sStyles.progressBtn, { borderColor: colors.primary, backgroundColor: colors.primary + "1A", opacity: progress >= 100 ? 0.3 : 1 }]}
                            >
                              <Feather name="plus" size={12} color={colors.primary} />
                            </Pressable>
                          </View>
                        ) : (
                          <Feather name="check-circle" size={16} color={colors.primary} />
                        )}
                      </View>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )
      }

      <Modal visible={formOpen} transparent animationType="slide">
        <View style={{ flex: 1 }}>
          <Pressable style={sStyles.overlay} onPress={() => { setFormOpen(false); setEditing(null); }} />
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={[sStyles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[sStyles.sheetTitle, { color: colors.foreground }]}>{editing ? "Edit Goal" : "New Goal"}</Text>
            <TextInput testID="input-goal-title" value={title} onChangeText={setTitle} placeholder="What do you want to achieve?" placeholderTextColor={colors.mutedForeground + "99"} autoFocus={!editing}
              style={[sStyles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]} />
            <Text style={[sStyles.fieldLabel, { color: colors.mutedForeground }]}>Category</Text>
            <View style={sStyles.pills}>
              {GOAL_CATEGORIES.map(c => (
                <Pressable key={c} onPress={() => setCategory(c)}
                  style={[sStyles.pill, { borderColor: category === c ? colors.primary : colors.border, backgroundColor: category === c ? colors.primary + "1A" : "transparent" }]}>
                  <Text style={[sStyles.pillText, { color: category === c ? colors.primary : colors.mutedForeground }]}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <DateTimeField mode="date" label="Target date (optional)" placeholder="No target date" value={targetDate} onChange={setTargetDate} clearable testID="input-goal-target" />
            <Pressable testID="button-save-goal" onPress={handleCreate} disabled={!title.trim() || createGoal.isPending || updateGoal.isPending}
              style={[sStyles.saveBtn, { backgroundColor: colors.primary, opacity: !title.trim() || createGoal.isPending || updateGoal.isPending ? 0.5 : 1 }]}>
              {createGoal.isPending || updateGoal.isPending ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : <Text style={[sStyles.saveBtnText, { color: colors.primaryForeground }]}>{editing ? "Save Changes" : "Set Goal"}</Text>}
            </Pressable>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ── Journal ──────────────────────────────────────────────────────────────
function JournalSection({ colors }: { colors: ReturnType<typeof useColors> }) {
  const qc = useQueryClient();
  const { data: entries, isLoading, refetch, isRefetching } = useGetJournalEntries();
  const createEntry = useCreateJournalEntry();
  const updateEntry = useUpdateJournalEntry();
  const deleteEntry = useDeleteJournalEntry();
  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [content, setContent] = useState("");
  const [mood, setMood] = useState<Mood>("good");

  function openCreate() { setEditingEntry(null); setContent(""); setMood("good"); setFormOpen(true); }
  function openEdit(e: JournalEntry) {
    setEditingEntry(e); setContent(e.content ?? "");
    setMood((MOODS as readonly string[]).includes(e.mood) ? e.mood as Mood : "good");
    setFormOpen(true);
  }
  function confirmDeleteEntry(e: JournalEntry) {
    Alert.alert("Delete entry?", "This reflection will be permanently removed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await deleteEntry.mutateAsync({ id: e.id }); invalidate(); }
        catch { Alert.alert("Couldn't delete entry", "Please try again."); }
      } },
    ]);
  }

  function invalidate() { qc.invalidateQueries({ queryKey: getGetJournalEntriesQueryKey() }); }

  async function handleCreate() {
    if (!content.trim()) return;
    try {
      if (editingEntry) {
        await updateEntry.mutateAsync({ id: editingEntry.id, data: { content: content.trim(), mood } });
      } else {
        await createEntry.mutateAsync({ data: { content: content.trim(), mood, date: localDay() } });
      }
      invalidate();
      setFormOpen(false);
      setEditingEntry(null);
      setContent(""); setMood("good");
    } catch { Alert.alert("Couldn't save entry", "Please try again."); }
  }

  const sorted = [...(entries ?? [])].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  return (
    <ScrollView showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}>
      <View style={[sStyles.row, { marginBottom: 16 }]}>
        <Text style={[sStyles.sectionTitle, { color: colors.foreground }]}>Journal</Text>
        <Pressable onPress={openCreate} accessibilityLabel="Add journal entry" style={[sStyles.addBtn, { backgroundColor: colors.primary }]}>
          <Feather name="plus" size={16} color={colors.primaryForeground} />
        </Pressable>
      </View>

      {isLoading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> :
        sorted.length === 0 ? (
          <View style={sStyles.empty}>
            <Feather name="book-open" size={36} color={colors.mutedForeground + "50"} />
            <Text style={[sStyles.emptyTitle, { color: colors.foreground }]}>No entries yet</Text>
            <Text style={[sStyles.emptySub, { color: colors.mutedForeground }]}>Write your first reflection.</Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {sorted.map(e => {
              const moodColor = MOOD_COLORS[(e.mood as Mood) ?? "good"] ?? colors.primary;
              return (
                <View key={e.id} style={[sStyles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={sStyles.row}>
                    <Text style={[sStyles.cardDate, { color: colors.mutedForeground }]}>
                      {dayLabel(e.date, { weekday: "short", month: "short", day: "numeric" })}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      {e.mood ? (
                        <View style={[sStyles.moodBadge, { backgroundColor: moodColor + "1A", borderColor: moodColor + "40" }]}>
                          <Text style={[sStyles.moodText, { color: moodColor }]}>{e.mood}</Text>
                        </View>
                      ) : null}
                      <Pressable testID={`button-edit-entry-${e.id}`} onPress={() => openEdit(e)} accessibilityRole="button" accessibilityLabel="Edit entry" style={sStyles.iconBtn}>
                        <Feather name="edit-2" size={14} color={colors.mutedForeground} />
                      </Pressable>
                      <Pressable testID={`button-delete-entry-${e.id}`} onPress={() => confirmDeleteEntry(e)} accessibilityRole="button" accessibilityLabel="Delete entry" style={sStyles.iconBtn}>
                        <Feather name="trash-2" size={14} color={colors.destructive} />
                      </Pressable>
                    </View>
                  </View>
                  <Text style={[sStyles.entryText, { color: colors.foreground }]} numberOfLines={4}>{e.content}</Text>
                </View>
              );
            })}
          </View>
        )
      }

      <Modal visible={formOpen} transparent animationType="slide">
        <View style={{ flex: 1 }}>
          <Pressable style={sStyles.overlay} onPress={() => setFormOpen(false)} />
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={[sStyles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[sStyles.sheetTitle, { color: colors.foreground }]}>{editingEntry ? "Edit Entry" : "New Entry"}</Text>
            <Text style={[sStyles.fieldLabel, { color: colors.mutedForeground }]}>How are you feeling?</Text>
            <View style={sStyles.pills}>
              {MOODS.map(m => (
                <Pressable key={m} onPress={() => setMood(m)}
                  style={[sStyles.pill, { borderColor: mood === m ? MOOD_COLORS[m] : colors.border, backgroundColor: mood === m ? MOOD_COLORS[m] + "1A" : "transparent" }]}>
                  <Text style={[sStyles.pillText, { color: mood === m ? MOOD_COLORS[m] : colors.mutedForeground }]}>{m}</Text>
                </Pressable>
              ))}
            </View>
            {/* Writing prompts */}
            <View style={{ gap: 6 }}>
              <Text style={[sStyles.fieldLabel, { color: colors.mutedForeground }]}>Prompts</Text>
              {[
                "What am I proud of today?",
                "What challenged me and what did I learn?",
                "What do I want to create or build this week?",
              ].map(prompt => (
                <Pressable key={prompt} onPress={() => setContent(c => c ? c + "\n\n" + prompt + "\n" : prompt + "\n")}
                  style={[sStyles.promptBtn, { borderColor: colors.border, backgroundColor: colors.muted + "30" }]}>
                  <Text style={[sStyles.promptText, { color: colors.mutedForeground }]}>{prompt}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput testID="input-journal-content" value={content} onChangeText={setContent} placeholder="What's on your mind today?" placeholderTextColor={colors.mutedForeground + "99"} multiline numberOfLines={6} textAlignVertical="top"
              style={[sStyles.input, sStyles.textArea, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]} />
            <Pressable testID="button-save-entry" onPress={handleCreate} disabled={!content.trim() || createEntry.isPending || updateEntry.isPending}
              style={[sStyles.saveBtn, { backgroundColor: colors.primary, opacity: !content.trim() || createEntry.isPending || updateEntry.isPending ? 0.5 : 1 }]}>
              {createEntry.isPending || updateEntry.isPending ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : <Text style={[sStyles.saveBtnText, { color: colors.primaryForeground }]}>Save Entry</Text>}
            </Pressable>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ── Root Screen ──────────────────────────────────────────────────────────────
export default function GrowthScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("goals");

  const topPad = insets.top + WEB_TOP_INSET + 12;
  const botPad = insets.bottom + WEB_BOTTOM_INSET + 24;

  const TABS: { key: Tab; label: string }[] = [
    { key: "goals", label: "Goals" },
    { key: "journal", label: "Journal" },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: topPad }}>
      {/* Header */}
      <View style={{ paddingHorizontal: 20 }}>
        <View style={sStyles.pageHeader}>
          <ScreenBackButton />
          <Text style={[sStyles.pageTitle, { color: colors.foreground }]}>Growth Hub</Text>
        </View>

        <View style={sStyles.aiRow}>
          {AI_TOOLS.map((t) => (
            <Pressable
              key={t.key}
              testID={`growth-ai-${t.key}`}
              onPress={() => router.push(t.route as any)}
              style={({ pressed }) => [sStyles.aiCard, { backgroundColor: colors.card, borderColor: colors.primary + "30", opacity: pressed ? 0.8 : 1 }]}
            >
              <Feather name={t.icon} size={18} color={colors.primary} />
              <Text style={[sStyles.aiTitle, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t.label}</Text>
              <Text style={[sStyles.aiSub, { color: colors.mutedForeground }]} numberOfLines={1}>{t.sub}</Text>
            </Pressable>
          ))}
        </View>

        <HabitsSummary colors={colors} />

        {/* Tab bar */}
        <View style={[sStyles.tabBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {TABS.map(t => (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              style={[sStyles.tabItem, tab === t.key && { backgroundColor: colors.primary + "20" }]}
            >
              <Text style={[sStyles.tabLabel, { color: tab === t.key ? colors.primary : colors.mutedForeground }]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 16, paddingBottom: botPad }}>
        {tab === "goals" ? <GoalsSection colors={colors} /> :
         <JournalSection colors={colors} />}
      </View>
    </View>
  );
}

const sStyles = StyleSheet.create({
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  backBtn: { padding: 4 },
  pageTitle: { fontFamily: fonts.serifBold, fontSize: 28 },
  aiRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  aiCard: { flex: 1, minWidth: 0, borderRadius: 14, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 8, alignItems: "center", gap: 4 },
  aiTitle: { fontFamily: fonts.subSemibold, fontSize: 13, textAlign: "center" },
  aiSub: { fontFamily: fonts.sub, fontSize: 11, textAlign: "center" },
  summary: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 12 },
  summaryIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  tabBar: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 4, marginBottom: 4 },
  tabItem: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 10 },
  tabLabel: { fontFamily: fonts.subSemibold, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginVertical: -10 },
  sectionTitle: { fontFamily: fonts.serif, fontSize: 22 },
  addBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: 14, borderWidth: 1, padding: 14 },
  cardTitle: { fontFamily: fonts.bodyMedium, fontSize: 15 },
  cardSub: { fontFamily: fonts.sub, fontSize: 13, marginTop: 2, lineHeight: 18 },
  cardMeta: { fontFamily: fonts.sub, fontSize: 11, marginTop: 4, textTransform: "capitalize" },
  cardDate: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 0.5, textTransform: "uppercase" },
  entryText: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, marginTop: 8 },
  progressBar: { height: 4, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 2 },
  progressBtn: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  moodBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  moodText: { fontFamily: fonts.sub, fontSize: 11, textTransform: "capitalize" },
  empty: { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 20 },
  emptySub: { fontFamily: fonts.sub, fontSize: 14, textAlign: "center" },
  overlay: { flex: 1 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, padding: 24, paddingBottom: 40, gap: 12 },
  sheetTitle: { fontFamily: fonts.serif, fontSize: 22, marginBottom: 4 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, fontFamily: fonts.body, fontSize: 14 },
  textArea: { minHeight: 140, textAlignVertical: "top" },
  fieldLabel: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase" },
  promptBtn: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  promptText: { fontFamily: fonts.sub, fontSize: 12, lineHeight: 16 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  pillText: { fontFamily: fonts.sub, fontSize: 12, textTransform: "capitalize" },
  saveBtn: { borderRadius: 999, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  saveBtnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
});
