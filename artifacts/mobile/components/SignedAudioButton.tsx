import { Feather } from "@expo/vector-icons";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text } from "react-native";

import { fonts } from "@/constants/fonts";
import { legacyStorageUrl } from "@/utils/media";
import { signedMedia, type MediaRef } from "@/utils/signedMedia";

type Props = {
  accessUrl?: string | null;
  legacyPath?: string | null;
  mediaRef: MediaRef;
  label?: string;
  color: string;
  borderColor: string;
  testID?: string;
  /** Called instead of the generic alert when no playable URL can be issued (e.g. a passcode re-unlock is needed). */
  onUnavailable?: () => void;
};

/** In-app play/pause for a signed audio attachment; re-mints the URL right before playing. */
export function SignedAudioButton({ accessUrl, legacyPath, mediaRef, label = "Voice note", color, borderColor, testID = "button-play-audio", onUnavailable }: Props) {
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const playing = !!status?.playing;

  async function toggle() {
    if (playing) { player.pause(); return; }
    setLoading(true);
    try {
      if (loaded) {
        if (status?.didJustFinish || (status?.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
        player.play();
        return;
      }
      const url = await signedMedia.fresh(accessUrl, legacyStorageUrl(legacyPath), mediaRef);
      if (!url) {
        if (onUnavailable) { onUnavailable(); return; }
        throw new Error("no url");
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
      player.replace({ uri: url });
      setLoaded(true);
      player.play();
    } catch {
      Alert.alert("Couldn't play this recording", "Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Pressable
      testID={testID}
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={playing ? `Pause ${label}` : `Play ${label}`}
      style={({ pressed }) => [styles.btn, { borderColor, opacity: pressed ? 0.75 : 1 }]}
    >
      {loading ? <ActivityIndicator size="small" color={color} /> : <Feather name={playing ? "pause" : "play"} size={14} color={color} />}
      <Text style={[styles.text, { color }]} numberOfLines={1}>{playing ? "Pause" : "Play"} {label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderWidth: 1, borderRadius: 999, alignSelf: "flex-start" },
  text: { fontFamily: fonts.sub, fontSize: 13, flexShrink: 1 },
});
