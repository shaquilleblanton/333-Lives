import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/constants/fonts";
import { TabRoot } from "@/contexts/TabRootContext";
import { useColors } from "@/hooks/useColors";
import FutureScreen from "./life/future";
import LegacyLettersScreen from "./life/legacy-letters";

type Segment = "future" | "letters";

const SEGMENTS: { key: Segment; label: string }[] = [
  { key: "future", label: "Future Messages" },
  { key: "letters", label: "Legacy Letters" },
];

/** Messages tab: Future Messages and Legacy Letters behind one segmented control. */
export default function MessagesTab() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ segment?: string }>();
  const [segment, setSegment] = useState<Segment>(params.segment === "letters" ? "letters" : "future");

  // The child screens pad for the status bar themselves; the switcher above already does.
  const childInsets = { ...insets, top: 0 };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.switcherWrap, { paddingTop: insets.top + 8 }]}>
        <View style={[styles.switcher, { backgroundColor: colors.muted + "40", borderColor: colors.border }]}>
          {SEGMENTS.map((s) => {
            const active = s.key === segment;
            return (
              <Pressable
                key={s.key}
                testID={`segment-${s.key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  if (active) return;
                  if (Platform.OS !== "web") void Haptics.selectionAsync();
                  setSegment(s.key);
                }}
                style={[styles.segment, active && { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.segmentText, { color: active ? colors.foreground : colors.mutedForeground }]}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <SafeAreaInsetsContext.Provider value={childInsets}>
        <TabRoot>
          <View style={{ flex: 1 }}>{segment === "future" ? <FutureScreen /> : <LegacyLettersScreen />}</View>
        </TabRoot>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  switcherWrap: { paddingHorizontal: 20 },
  switcher: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 3 },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: { fontFamily: fonts.subSemibold, fontSize: 13 },
});
