import { useUser } from "@clerk/expo";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router } from "expo-router";
import React from "react";
import { Platform, Pressable, StyleSheet, Text } from "react-native";

import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";

/** Circular avatar in the top-right of each main tab; opens Profile. */
export function HeaderProfileButton() {
  const colors = useColors();
  const { user } = useUser();
  const initial = (user?.firstName ?? user?.primaryEmailAddress?.emailAddress ?? "?").trim().charAt(0).toUpperCase();

  return (
    <Pressable
      testID="button-profile"
      accessibilityRole="button"
      accessibilityLabel="Open profile and settings"
      hitSlop={6}
      onPress={() => {
        if (Platform.OS !== "web") void Haptics.selectionAsync();
        router.push("/(tabs)/profile" as never);
      }}
      style={({ pressed }) => [
        styles.btn,
        { borderColor: colors.border, backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {user?.hasImage && user.imageUrl ? (
        <Image source={{ uri: user.imageUrl }} style={styles.img} contentFit="cover" transition={150} />
      ) : (
        <Text style={[styles.initial, { color: colors.primary }]}>{initial}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  img: { width: "100%", height: "100%" },
  initial: { fontFamily: fonts.serifBold, fontSize: 17 },
});
