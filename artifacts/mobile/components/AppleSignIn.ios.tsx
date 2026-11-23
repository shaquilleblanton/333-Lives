import React, { useState } from "react";
import { View, Text } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import { useSignInWithApple } from "@clerk/expo/apple";
import { useRouter } from "expo-router";
import { clearPendingSignup, getPendingSignup, setPendingSignup } from "@/utils/pendingSignup";
import { navigateAfterAuth } from "@/utils/authNavigation";
import { useColors } from "@/hooks/useColors";

export function AppleSignIn({ ageConfirmed }: { ageConfirmed?: boolean }) {
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const router = useRouter();
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signIn() {
    if (busy || ageConfirmed === false) return;
    setBusy(true);
    setError("");
    try {
      const result = getPendingSignup() ?? await startAppleAuthenticationFlow();
      if (!result.createdSessionId || !result.setActive) return; // Native cancellation is not an error.
      const newUser = "signIn" in result && result.signIn?.firstFactorVerification?.status === "transferable";
      if (newUser && ageConfirmed !== true) {
        setPendingSignup(result);
        router.replace("/(auth)/sign-up");
        return;
      }
      await result.setActive({
        session: result.createdSessionId,
        navigate: async ({ session, decorateUrl }) => {
          if (session?.currentTask) {
            setError("Please sign in with email to finish your account's security step.");
            return;
          }
          clearPendingSignup();
          await navigateAfterAuth(router, decorateUrl);
        },
      });
    } catch (cause) {
      if ((cause as { code?: string })?.code !== "ERR_REQUEST_CANCELED") {
        setError("Apple sign-in could not finish. Please try again.");
      }
    } finally { setBusy(false); }
  }
  return (
    <View style={{ marginBottom: 14 }}>
      <View accessibilityState={{ disabled: busy || ageConfirmed === false }} pointerEvents={busy || ageConfirmed === false ? "none" : "auto"} style={{ opacity: busy || ageConfirmed === false ? 0.5 : 1 }}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={8}
          style={{ width: "100%", height: 50 }}
          onPress={() => void signIn()}
        />
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.destructive, marginTop: 8 }}>{error}</Text>}
    </View>
  );
}
