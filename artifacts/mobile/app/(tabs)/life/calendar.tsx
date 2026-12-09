import { Feather } from "@expo/vector-icons";
import {
  useGetEvents,
  useCreateEvent,
  useDeleteEvent,
  useUpdateEvent,
  getGetEventsQueryKey,
  localDay,
  localDateTime,
  parseLocalDay,
  parseLocalDateTime,
} from "@workspace/api-client-react";
import type { CalendarEvent } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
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
import { ErrorRetryView } from "@/components/ErrorRetryView";
import { fonts } from "@/constants/fonts";
import { eventTypeColors, windowTypeColors } from "@/constants/colors";
import { useColors } from "@/hooks/useColors";
import { ScreenBackButton } from "@/components/ScreenBackButton";
import { HeaderProfileButton } from "@/components/HeaderProfileButton";
import { useIsTabRoot } from "@/contexts/TabRootContext";
import { DateTimeField } from "@/components/DateTimeField";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = ["Su","Mo","Tu","We","Th","Fr","Sa"];

type EventType = "event" | "medication" | "routine";
/**
 * Personal calendar (events table) supports all 4 tiers.
 * Community calendar (community_calendar) only uses open/locked/scheduled —
 * private events are excluded from the community endpoint server-side.
 */
type WindowType = "open" | "locked" | "scheduled" | "private";

const EVENT_TYPES: EventType[] = ["event", "medication", "routine"];
const TYPE_COLORS: Record<EventType, string> = eventTypeColors;

const WINDOW_TYPES: WindowType[] = ["open", "locked", "scheduled", "private"];
const WINDOW_TYPE_LABELS: Record<WindowType, string> = {
  open: "Open",
  locked: "Locked",
  scheduled: "Scheduled",
  private: "Private",
};
const WINDOW_TYPE_ICONS: Record<WindowType, keyof typeof Feather.glyphMap> = {
  open: "unlock",
  locked: "lock",
  scheduled: "calendar",
  private: "eye-off",
};

function getWindowTypeColor(wt: WindowType): string {
  return windowTypeColors[wt] ?? windowTypeColors.scheduled;
}

function CalendarGrid({ year, month, events, onDaySelect, selectedDay }: {
  year: number;
  month: number;
  events: any[];
  onDaySelect: (day: number) => void;
  selectedDay: number | null;
}) {
  const colors = useColors();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDate = isCurrentMonth ? today.getDate() : -1;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function dayEvents(d: number) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return events.filter(e => eventStartKey(e.startTime) === dateStr);
  }

  return (
    <View>
      <View style={grid.weekRow}>
        {WEEKDAYS.map(d => (
          <Text key={d} style={[grid.weekLabel, { color: colors.mutedForeground }]}>{d}</Text>
        ))}
      </View>
      <View style={grid.daysGrid}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={grid.cell} />;
          const isToday = d === todayDate;
          const isSelected = d === selectedDay;
          const evs = dayEvents(d);
          const wtColors = evs.map(e => getWindowTypeColor((e.windowType ?? "scheduled") as WindowType));
          const uniqueColors = [...new Set(wtColors)].slice(0, 3);
          return (
            <Pressable
              key={i}
              onPress={() => onDaySelect(d)}
              accessibilityRole="button"
              accessibilityLabel={new Date(year, month, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
              accessibilityState={{ selected: isSelected }}
              style={[
                grid.cell,
                { minHeight: 44 },
                isSelected && { backgroundColor: colors.primary + "20", borderRadius: 10 },
              ]}
            >
              <Text style={[
                grid.dayNum,
                { color: isToday ? colors.primary : colors.foreground },
                isToday && { fontFamily: fonts.serifBold },
                isSelected && { color: colors.primary },
              ]}>{d}</Text>
              {uniqueColors.length > 0 ? (
                <View style={{ flexDirection: "row", gap: 2, marginTop: 1 }}>
                  {uniqueColors.map((c, ci) => (
                    <View key={ci} style={[grid.dot, { backgroundColor: c }]} />
                  ))}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function eventStartKey(startTime: string | null | undefined): string | null {
  if (!startTime) return null;
  const d = new Date(startTime);
  return Number.isNaN(d.getTime()) ? null : localDay(d);
}

function defaultStart(dayKey: string | null): string {
  const base = (dayKey && parseLocalDay(dayKey)) || new Date();
  base.setHours(9, 0, 0, 0);
  return localDateTime(base);
}

export function EventModal({ visible, event, initialDay, onClose, onSave, isSaving }: {
  visible: boolean;
  event: CalendarEvent | null;
  initialDay: string | null;
  onClose: () => void;
  onSave: (data: any) => void;
  isSaving: boolean;
}) {
  const colors = useColors();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState<string>(defaultStart(null));
  const [type, setType] = useState<EventType>("event");
  const [windowType, setWindowType] = useState<WindowType>("scheduled");
  const [description, setDescription] = useState("");

  React.useEffect(() => {
    if (!visible) return;
    setTitle(event?.title ?? "");
    const d = event ? new Date(event.startTime) : null;
    setStart(d && !Number.isNaN(d.getTime()) ? localDateTime(d) : defaultStart(initialDay));
    setType(((event?.type as EventType) ?? "event"));
    setWindowType(((event?.windowType as WindowType) ?? "scheduled"));
    setDescription(event?.description ?? "");
  }, [visible, event, initialDay]);

  function submit() {
    if (!title.trim()) return;
    const dateObj = parseLocalDateTime(start);
    if (!dateObj) { Alert.alert("Choose a date", "Pick a date and time for this event."); return; }
    // Keep an existing event's duration when editing; default to one hour.
    let durationMs = 60 * 60 * 1000;
    if (event?.endTime) {
      const diff = new Date(event.endTime).getTime() - new Date(event.startTime).getTime();
      if (Number.isFinite(diff) && diff > 0) durationMs = diff;
    }
    onSave({
      title: title.trim(),
      type,
      windowType,
      startTime: dateObj.toISOString(),
      endTime: new Date(dateObj.getTime() + durationMs).toISOString(),
      description: description.trim() || undefined,
    });
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView style={{ maxHeight: Dimensions.get("window").height * 0.9 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 0 }}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>{event ? "Edit Event" : "New Event"}</Text>
          <TextInput testID="input-event-title" value={title} onChangeText={setTitle} placeholder="What's happening?" placeholderTextColor={colors.mutedForeground + "99"} autoFocus={!event}
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]} />

          <DateTimeField mode="datetime" label="Date and time" value={start} onChange={(v) => { if (v) setStart(v); }} testID="input-event-start" />

          {/* Event type */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Type</Text>
          <View style={styles.pills}>
            {EVENT_TYPES.map(t => (
              <Pressable key={t} onPress={() => setType(t)}
                style={[styles.pill, { borderColor: type === t ? TYPE_COLORS[t] : colors.border, backgroundColor: type === t ? TYPE_COLORS[t] + "1A" : "transparent" }]}>
                <Text style={[styles.pillText, { color: type === t ? TYPE_COLORS[t] : colors.mutedForeground }]}>{t}</Text>
              </Pressable>
            ))}
          </View>

          {/* Window type */}
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Availability</Text>
          <View style={styles.pills}>
            {WINDOW_TYPES.map(wt => {
              const accentColor = getWindowTypeColor(wt);
              const icon = WINDOW_TYPE_ICONS[wt];
              const isSelected = windowType === wt;
              return (
                <Pressable
                  key={wt}
                  onPress={() => setWindowType(wt)}
                  style={[styles.pill, {
                    borderColor: isSelected ? accentColor : colors.border,
                    backgroundColor: isSelected ? accentColor + "1A" : "transparent",
                    flexDirection: "row", alignItems: "center", gap: 4,
                  }]}
                >
                  <Feather name={icon} size={11} color={isSelected ? accentColor : colors.mutedForeground} />
                  <Text style={[styles.pillText, { color: isSelected ? accentColor : colors.mutedForeground }]}>{WINDOW_TYPE_LABELS[wt]}</Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput value={description} onChangeText={setDescription} placeholder="Details (optional)" placeholderTextColor={colors.mutedForeground + "99"} multiline numberOfLines={3} textAlignVertical="top"
            style={[styles.input, { minHeight: 70, textAlignVertical: "top", backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]} />

          <Pressable testID="button-save-event" onPress={submit} disabled={!title.trim() || isSaving}
            style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: !title.trim() || isSaving ? 0.5 : 1 }]}>
            {isSaving ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>{event ? "Save Changes" : "Add Event"}</Text>}
          </Pressable>
        </View>
        </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export default function CalendarScreen() {
  const isTabRoot = useIsTabRoot();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data: events, isLoading, isError, refetch, isRefetching } = useGetEvents();
  const createEvent = useCreateEvent();
  const deleteEvent = useDeleteEvent();
  const updateEvent = useUpdateEvent();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  function prevMonth() {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
    setSelectedDay(null);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
    setSelectedDay(null);
  }

  function invalidate() { qc.invalidateQueries({ queryKey: getGetEventsQueryKey() }); }

  async function handleSave(data: any) {
    try {
      if (editing) await updateEvent.mutateAsync({ id: editing.id, data });
      else await createEvent.mutateAsync({ data });
      invalidate(); setAddOpen(false); setEditing(null);
    }
    catch { Alert.alert("Couldn't save event", "Please try again."); }
  }
  function openCreate() { setEditing(null); setAddOpen(true); }
  function openEdit(e: CalendarEvent) { setEditing(e); setAddOpen(true); }

  function confirmDelete(id: number, title: string) {
    Alert.alert("Delete event?", `"${title}" will be removed.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await deleteEvent.mutateAsync({ id }); invalidate(); }
        catch { Alert.alert("Couldn't delete", "Please try again."); }
      }},
    ]);
  }

  const topPad = insets.top + WEB_TOP_INSET + 12;
  const botPad = insets.bottom + WEB_BOTTOM_INSET + 24;

  const selectedDateStr = selectedDay
    ? `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`
    : null;

  const dayEvents = selectedDateStr
    ? (events ?? []).filter(e => eventStartKey(e.startTime) === selectedDateStr)
    : (events ?? [])
        .filter(e => (eventStartKey(e.startTime) ?? "") >= localDay())
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
        .slice(0, 8);

  if (isError) {
    return (
      <ErrorRetryView
        message="We couldn't load your schedule. Check your connection and try again."
        onRetry={refetch}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
      >
        <View style={styles.pageHeader}>
          <ScreenBackButton />
          <View style={{ flex: 1 }}>
            <Text style={[styles.pageTitle, { color: colors.foreground }]}>Schedule</Text>
            <Text style={[styles.pageSub, { color: colors.mutedForeground }]}>Your time, carefully arranged.</Text>
          </View>
          <Pressable onPress={openCreate} accessibilityLabel="Add event" style={[styles.addBtn, { backgroundColor: colors.primary }]}>
            <Feather name="plus" size={20} color={colors.primaryForeground} />
          </Pressable>
            {isTabRoot ? <HeaderProfileButton /> : null}
        </View>

        <View style={[styles.calCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.monthNav}>
            <Pressable onPress={prevMonth} accessibilityRole="button" accessibilityLabel="Previous month" style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Feather name="chevron-left" size={20} color={colors.foreground} />
            </Pressable>
            <Text style={[styles.monthTitle, { color: colors.foreground }]}>
              {MONTHS[viewMonth]} {viewYear}
            </Text>
            <Pressable onPress={nextMonth} accessibilityRole="button" accessibilityLabel="Next month" style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Feather name="chevron-right" size={20} color={colors.foreground} />
            </Pressable>
          </View>
          {isLoading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 30 }} /> : (
            <CalendarGrid year={viewYear} month={viewMonth} events={events ?? []} onDaySelect={setSelectedDay} selectedDay={selectedDay} />
          )}

          {/* Legend */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border + "40" }}>
            {WINDOW_TYPES.map(wt => (
              <View key={wt} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: getWindowTypeColor(wt) }} />
                <Text style={{ fontFamily: fonts.sub, fontSize: 10, color: colors.mutedForeground }}>{WINDOW_TYPE_LABELS[wt]}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
            {selectedDay ? `${MONTHS[viewMonth]} ${selectedDay}` : "UPCOMING"}
          </Text>

          {dayEvents.length === 0 ? (
            <View style={styles.emptyDay}>
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                {selectedDay ? "Nothing scheduled. Tap + to add an event." : "No upcoming events. Tap + to schedule something."}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {dayEvents.map(e => {
                const startTime = new Date(e.startTime);
                const timeStr = startTime.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
                const typeColor = TYPE_COLORS[(e.type as EventType)] ?? colors.primary;
                const wt = (e.windowType ?? "scheduled") as WindowType;
                const wtColor = getWindowTypeColor(wt);
                const WtIcon = WINDOW_TYPE_ICONS[wt];
                return (
                  <View key={e.id} style={[styles.eventRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={[styles.eventDot, { backgroundColor: wtColor }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.eventTitle, { color: colors.foreground }]}>{e.title}</Text>
                      <Text style={[styles.eventMeta, { color: colors.mutedForeground }]}>
                        {startTime.toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {timeStr}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <View style={[styles.typeBadge, { backgroundColor: typeColor + "1A", borderColor: typeColor + "40" }]}>
                        <Text style={[styles.typeText, { color: typeColor }]}>{e.type}</Text>
                      </View>
                      <View style={[styles.typeBadge, { backgroundColor: wtColor + "1A", borderColor: wtColor + "40", flexDirection: "row", alignItems: "center", gap: 3 }]}>
                        <Feather name={WtIcon} size={9} color={wtColor} />
                        <Text style={[styles.typeText, { color: wtColor }]}>{WINDOW_TYPE_LABELS[wt]}</Text>
                      </View>
                      <Pressable testID={`button-edit-event-${e.id}`} onPress={() => openEdit(e)} accessibilityRole="button" style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={`Edit ${e.title}`}>
                        <Feather name="edit-2" size={14} color={colors.mutedForeground} />
                      </Pressable>
                      <Pressable onPress={() => confirmDelete(e.id, e.title)} accessibilityRole="button" style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={`Delete ${e.title}`}>
                        <Feather name="trash-2" size={14} color={colors.destructive} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <EventModal visible={addOpen} event={editing} initialDay={selectedDateStr} onClose={() => { setAddOpen(false); setEditing(null); }} onSave={handleSave} isSaving={createEvent.isPending || updateEvent.isPending} />
    </View>
  );
}

const grid = StyleSheet.create({
  weekRow: { flexDirection: "row", marginBottom: 8 },
  weekLabel: { flex: 1, textAlign: "center", fontFamily: "DMSans_500Medium", fontSize: 11, letterSpacing: 0.5 },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.2857%", aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  dayNum: { fontFamily: "Inter_400Regular", fontSize: 13 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});

const styles = StyleSheet.create({
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 },
  backBtn: { padding: 4 },
  pageTitle: { fontFamily: fonts.serifBold, fontSize: 28 },
  pageSub: { fontFamily: fonts.sub, fontSize: 13, marginTop: 2 },
  addBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  calCard: { borderRadius: 20, borderWidth: 1, padding: 16, marginBottom: 4 },
  monthNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, paddingHorizontal: 4 },
  monthTitle: { fontFamily: fonts.serif, fontSize: 18 },
  sectionLabel: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12 },
  emptyDay: { paddingVertical: 20 },
  emptyText: { fontFamily: fonts.sub, fontSize: 14, textAlign: "center" },
  eventRow: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 14 },
  eventDot: { width: 10, height: 10, borderRadius: 5 },
  eventTitle: { fontFamily: fonts.bodyMedium, fontSize: 14 },
  eventMeta: { fontFamily: fonts.sub, fontSize: 12, marginTop: 2 },
  typeBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  typeText: { fontFamily: fonts.sub, fontSize: 10, textTransform: "capitalize" },
  overlay: { flex: 1 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, padding: 24, paddingBottom: 40, gap: 12 },
  sheetTitle: { fontFamily: fonts.serif, fontSize: 22, marginBottom: 4 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, fontFamily: fonts.body, fontSize: 14 },
  fieldLabel: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  pillText: { fontFamily: fonts.sub, fontSize: 12, textTransform: "capitalize" },
  saveBtn: { borderRadius: 999, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  saveBtnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
});
