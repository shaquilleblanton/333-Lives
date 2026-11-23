import { Feather } from "@expo/vector-icons";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { localDay, localDateTime, parseLocalDay, parseLocalDateTime } from "@workspace/api-client-react";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";

/**
 * DateTimeField contract
 * - mode "date":     value is a local calendar key "YYYY-MM-DD"
 * - mode "time":     value is "HH:MM" (24h)
 * - mode "datetime": value is a local "YYYY-MM-DDTHH:MM" (no timezone)
 * - value null/"" means empty. `onChange(null)` is emitted only by the Clear control.
 * - A dismissed/cancelled picker never calls onChange.
 * Never parses with new Date("YYYY-MM-DD"); uses shared local helpers.
 */
export type DateTimeMode = "date" | "time" | "datetime";

type Props = {
  mode?: DateTimeMode;
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  label?: string;
  placeholder?: string;
  clearable?: boolean;
  minimumDate?: Date;
  maximumDate?: Date;
  testID?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
export function clampPickerDate(date: Date, minimum?: Date, maximum?: Date): Date {
  return new Date(Math.max(minimum?.getTime() ?? -Infinity, Math.min(maximum?.getTime() ?? Infinity, date.getTime())));
}

export function valueToDate(mode: DateTimeMode, value: string | null | undefined): Date | null {
  if (!value) return null;
  if (mode === "date") return parseLocalDay(value);
  if (mode === "datetime") return parseLocalDateTime(value);
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date();
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
}

export function dateToValue(mode: DateTimeMode, date: Date): string {
  if (mode === "date") return localDay(date);
  if (mode === "datetime") return localDateTime(date);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatFieldValue(mode: DateTimeMode, value: string | null | undefined): string | null {
  const d = valueToDate(mode, value);
  if (!d) return null;
  const date = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return mode === "date" ? date : mode === "time" ? time : `${date} · ${time}`;
}

export function DateTimeField({
  mode = "date", value, onChange, label, placeholder, clearable, minimumDate, maximumDate, testID = "datetime-field",
}: Props) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  // Android datetime runs date then time; iOS edits a draft committed with Done.
  const [stage, setStage] = useState<"date" | "time">("date");
  const [draft, setDraft] = useState<Date | null>(null);
  const display = formatFieldValue(mode, value);
  const current = valueToDate(mode, value) ?? new Date();
  const a11yLabel = `${label ?? "Date"}: ${display ?? "not set"}`;

  const clamp = (date: Date) => clampPickerDate(date, minimumDate, maximumDate);
  const start = () => { setDraft(clamp(current)); setStage(mode === "time" ? "time" : "date"); setOpen(true); };
  const close = () => { setOpen(false); setDraft(null); };

  const onAndroid = (event: DateTimePickerEvent, picked?: Date) => {
    if (event.type !== "set" || !picked) { close(); return; }
    if (mode === "datetime" && stage === "date") {
      const base = draft ?? current;
      const next = new Date(picked); next.setHours(base.getHours(), base.getMinutes(), 0, 0);
      setDraft(next); setStage("time");
      return;
    }
    let result = picked;
    if (mode === "datetime" && draft) {
      result = new Date(draft); result.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    }
    close();
    onChange(dateToValue(mode, clamp(result)));
  };

  const onIOS = (event: DateTimePickerEvent, picked?: Date) => {
    if (event.type === "dismissed") { close(); return; }
    if (picked) setDraft(clamp(picked));
  };

  if (Platform.OS === "web") {
    // Genuine HTML native input; React Native Web renders host strings as DOM elements.
    const htmlType = mode === "datetime" ? "datetime-local" : mode;
    const toHtml = (d: Date | undefined) => (d ? dateToValue(mode === "time" ? "date" : mode, d) : undefined);
    return (
      <View style={styles.wrap}>
        {label ? <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text> : null}
        <View style={styles.row}>
          {React.createElement("input", {
            "data-testid": testID,
            "aria-label": label ?? "Date",
            type: htmlType,
            value: value ?? "",
            min: mode === "time" ? undefined : toHtml(minimumDate),
            max: mode === "time" ? undefined : toHtml(maximumDate),
            onChange: (e: { target: { value: string } }) => {
              const t = e.target.value;
              if (!t) { if (clearable) onChange(null); return; }
              const parsed = valueToDate(mode, t);
              if (parsed) onChange(dateToValue(mode, clamp(parsed)));
            },
            style: {
              flex: 1, minHeight: 44, boxSizing: "border-box", borderWidth: 1, borderStyle: "solid", borderRadius: 12,
              paddingLeft: 12, paddingRight: 12, borderColor: colors.border, backgroundColor: colors.card,
              color: colors.foreground, fontFamily: fonts.body, fontSize: 14,
            },
          })}
          {clearable && value ? (
            <Pressable testID={`${testID}-clear`} onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel={`Clear ${label ?? "date"}`} style={[styles.clear, { borderColor: colors.border }]}>
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text> : null}
      <View style={styles.row}>
        <Pressable
          testID={testID}
          onPress={start}
          accessibilityRole="button"
          accessibilityLabel={a11yLabel}
          accessibilityHint="Opens a picker"
          style={({ pressed }) => [styles.field, { flex: 1, borderColor: colors.border, backgroundColor: colors.card, opacity: pressed ? 0.8 : 1 }]}
        >
          <Feather name={mode === "time" ? "clock" : "calendar"} size={16} color={colors.mutedForeground} />
          <Text style={[styles.valueText, { color: display ? colors.foreground : colors.mutedForeground }]}>
            {display ?? placeholder ?? "Choose a date"}
          </Text>
        </Pressable>
        {clearable && value ? (
          <Pressable
            testID={`${testID}-clear`}
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${label ?? "date"}`}
            style={[styles.clear, { borderColor: colors.border }]}
          >
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>
      {open && Platform.OS === "android" ? (
        <DateTimePicker
          testID={`${testID}-picker`}
          value={draft ?? current}
          mode={stage}
          onChange={onAndroid}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
        />
      ) : null}
      {open && Platform.OS !== "android" ? (
        <View style={[styles.iosPanel, { borderColor: colors.border, backgroundColor: colors.card }]}>
          <DateTimePicker
            testID={`${testID}-picker`}
            value={draft ?? current}
            mode={mode}
            display="spinner"
            onChange={onIOS}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            textColor={colors.foreground}
          />
          <View style={styles.iosActions}>
            <Pressable testID={`${testID}-cancel`} onPress={close} accessibilityRole="button" accessibilityLabel="Cancel" style={styles.iosBtn}>
              <Text style={[styles.iosBtnText, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
            <Pressable
              testID={`${testID}-done`}
              onPress={() => { const d = clamp(draft ?? current); close(); onChange(dateToValue(mode, d)); }}
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={styles.iosBtn}
            >
              <Text style={[styles.iosBtnText, { color: colors.primary }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 12 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  field: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, fontFamily: fonts.body, fontSize: 14 },
  valueText: { fontFamily: fonts.body, fontSize: 14, flexShrink: 1 },
  clear: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  iosPanel: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  iosActions: { flexDirection: "row", justifyContent: "flex-end", gap: 4, paddingHorizontal: 8, paddingBottom: 6 },
  iosBtn: { minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  iosBtnText: { fontFamily: fonts.bodySemibold, fontSize: 15 },
});
