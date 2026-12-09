import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet } from "react-native";

import { useIsTabRoot } from "@/contexts/TabRootContext";
import { useColors } from "@/hooks/useColors";

/**
 * 44pt back control. Goes back when history exists, otherwise lands on Today.
 * Renders nothing when the screen is shown as a top-level tab.
 */
export function ScreenBackButton({ fallback = "/(tabs)", testID = "button-back" }: { fallback?: string; testID?: string }) {
  const colors = useColors();
  const isTabRoot = useIsTabRoot();
  if (isTabRoot) return null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={4}
      onPress={() => {
        if (router.canGoBack?.() ?? true) router.back();
        else router.replace(fallback as never);
      }}
      style={({ pressed }) => [styles.btn, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Feather name="arrow-left" size={22} color={colors.foreground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
