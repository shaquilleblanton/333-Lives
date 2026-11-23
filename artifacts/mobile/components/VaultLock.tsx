import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as LocalAuthentication from "expo-local-authentication";
import { useColors } from "@/hooks/useColors";

export const VAULT_BACKGROUND_LOCK_MS = 5 * 60 * 1000;
export function shouldRelockVault(leftAt: number | null, now: number) {
  return leftAt !== null && now - leftAt >= VAULT_BACKGROUND_LOCK_MS;
}
export function VaultLock({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const [unlocked, setUnlocked] = useState(Platform.OS === "web");
  const [message, setMessage] = useState("Unlock with Face ID, Touch ID, or your device passcode.");
  const busy = useRef(false);
  const generation = useRef(0);
  const leftAt = useRef<number | null>(null);
  const unlock = useCallback(async () => {
    if (busy.current || Platform.OS === "web") return;
    busy.current = true;
    const attempt = generation.current;
    try {
      const hardware = await LocalAuthentication.hasHardwareAsync();
      if (!hardware) setMessage("Biometrics aren’t available on this device. Use your device passcode to unlock.");
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock your Vault", fallbackLabel: "Use device passcode",
        disableDeviceFallback: false,
      });
      if (attempt !== generation.current) return;
      setUnlocked(result.success);
      if (!result.success) setMessage("Your Vault is locked. Use device authentication to try again. Set a device passcode in Settings if needed.");
    } catch { if (attempt === generation.current) setMessage("Device authentication is unavailable. Set a device passcode in Settings, then try again."); }
    finally { busy.current = false; }
  }, []);
  useFocusEffect(useCallback(() => {
    if (Platform.OS === "web") return;
    setUnlocked(false);
    void unlock();
    return () => {
      generation.current++;
      setUnlocked(false);
      void LocalAuthentication.cancelAuthenticate().catch(() => {});
    };
  }, [unlock]));
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      if (busy.current) return; // Native biometric UI may briefly make the app inactive.
      if (state === "background") leftAt.current = Date.now();
      if (state === "active") {
        if (shouldRelockVault(leftAt.current, Date.now())) setUnlocked(false);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);
  if (unlocked) return <>{children}</>;
  return <View style={{ flex: 1, justifyContent: "center", padding: 28, gap: 20, backgroundColor: colors.background }}>
    <Text style={{ color: colors.foreground, fontSize: 24 }}>Your Vault is locked</Text>
    <Text accessibilityRole="alert" style={{ color: colors.mutedForeground }}>{message}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Unlock Vault" onPress={() => void unlock()} style={{ minHeight: 48, padding: 14, backgroundColor: colors.primary, borderRadius: 12 }}>
      <Text style={{ color: colors.primaryForeground }}>Unlock Vault</Text>
    </Pressable>
  </View>;
}
