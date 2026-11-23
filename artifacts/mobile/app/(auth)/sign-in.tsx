import { useSSO } from "@clerk/expo";
import * as AuthSession from "expo-auth-session";
import { Link, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { useSignInSteps } from "@/hooks/useSignInSteps";
import { SignInChallenge } from "@/components/SignInChallenge";
import { AppleSignIn } from "@/components/AppleSignIn";
import { navigateAfterAuth } from "@/utils/authNavigation";
import { clearPendingSignup, setPendingSignup } from "@/utils/pendingSignup";

// Preloads the browser on Android to reduce authentication load time.
export const useWarmUpBrowser = () => {
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);
};

// Handle any pending authentication sessions
WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  useWarmUpBrowser();
  const { startSSOFlow } = useSSO();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [ssoError, setSsoError] = useState<string | null>(null);
  const [ssoLoading, setSsoLoading] = useState(false);
  const flow = useSignInSteps(async ({ session, decorateUrl }) => {
    if (session?.currentTask) {
      setSsoError("Your account needs another security step. Please restart sign-in or contact support.");
      return;
    }
    await navigateAfterAuth(router, decorateUrl);
  });
  const { errors } = flow;
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    if (["needs_second_factor", "needs_client_trust", "needs_new_password", "needs_protect_check"].includes(flow.signIn.status ?? "")) void flow.advance();
  }, [flow]);

  const handleSubmit = async () => {
    await flow.password(emailAddress, password);
  };

  const handleGoogle = useCallback(async () => {
    if (ssoLoading || flow.busy) return;
    clearPendingSignup();
    setSsoLoading(true);
    setSsoError(null);
    try {
      const result = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: AuthSession.makeRedirectUri(),
      });
      const { createdSessionId, setActive } = result;
      if (createdSessionId && result.signIn?.firstFactorVerification?.status === "transferable") {
        setPendingSignup(result);
        router.replace("/(auth)/sign-up");
        return;
      }
      if (createdSessionId) {
        await setActive!({
          session: createdSessionId,
          navigate: async ({ session, decorateUrl }) => {
            if (session?.currentTask) { setSsoError("Your account needs another security step. Please restart sign-in or contact support."); return; }
            await navigateAfterAuth(router, decorateUrl);
          },
        });
      } else if (result.authSessionResult?.type === "cancel" || result.authSessionResult?.type === "dismiss") {
        setSsoError("Google sign-in was cancelled.");
      } else if (result.signUp?.status === "missing_requirements") {
        router.replace("/(auth)/sign-up");
      } else {
        await flow.advance();
      }
    } catch {
      setSsoError("Google sign-in didn't complete. Please try again.");
    } finally {
      setSsoLoading(false);
    }
  }, [startSSOFlow, router, ssoLoading, flow]);

  const busy = flow.busy || ssoLoading;
  if (flow.stage !== "credentials") return <SignInChallenge flow={flow} email={emailAddress} onEmail={setEmailAddress} />;

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.container,
        { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 40 },
      ]}
    >
      <Image
        source={require("@/assets/logo-mark.png")}
        style={styles.logoImg}
        resizeMode="contain"
      />
      <Text style={[styles.title, { color: colors.foreground }]}>Welcome back</Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        Sign in to continue your 333 journey
      </Text>

      <AppleSignIn />
      <Pressable
        testID="signin-google"
        accessibilityRole="button"
        accessibilityLabel="Continue with Google"
        style={({ pressed }) => [
          styles.ssoButton,
          { backgroundColor: colors.card, borderColor: colors.border },
          ssoLoading && styles.buttonDisabled,
          pressed && styles.pressed,
        ]}
        onPress={handleGoogle}
        disabled={ssoLoading || busy}
      >
        {ssoLoading ? (
          <ActivityIndicator color={colors.foreground} size="small" />
        ) : (
          <Text style={[styles.ssoButtonText, { color: colors.foreground }]}>
            Continue with Google
          </Text>
        )}
      </Pressable>
      {ssoError && <Text style={[styles.error, { color: colors.destructive }]}>{ssoError}</Text>}

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerText, { color: colors.mutedForeground }]}>or</Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <Text style={[styles.label, { color: colors.mutedForeground }]}>Email address</Text>
      <TextInput
        style={[
          styles.input,
          { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
        ]}
        autoCapitalize="none"
        accessibilityLabel="Email address"
        autoComplete="email"
        value={emailAddress}
        placeholder="you@example.com"
        placeholderTextColor={colors.mutedForeground}
        onChangeText={setEmailAddress}
        keyboardType="email-address"
      />
      {errors.fields.identifier && (
        <Text style={[styles.error, { color: colors.destructive }]}>
          {errors.fields.identifier.message}
        </Text>
      )}

      <Text style={[styles.label, { color: colors.mutedForeground }]}>Password</Text>
      <TextInput
        style={[
          styles.input,
          { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground },
        ]}
        value={password}
        accessibilityLabel="Password"
        autoComplete="current-password"
        placeholder="Your password"
        placeholderTextColor={colors.mutedForeground}
        secureTextEntry
        onChangeText={setPassword}
      />
      {errors.fields.password && (
        <Text style={[styles.error, { color: colors.destructive }]}>
          {errors.fields.password.message}
        </Text>
      )}
      {errors.global && errors.global.length > 0 && (
        <Text style={[styles.error, { color: colors.destructive }]}>{errors.global[0].message}</Text>
      )}
      {flow.message && <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{flow.message}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Forgot password" testID="signin-forgot-password"
        disabled={busy} onPress={flow.forgot} style={styles.linkRow}>
        <Text style={[styles.link, { color: colors.primary }]}>Forgot password?</Text>
      </Pressable>

      <Pressable
        testID="signin-email-submit"
        accessibilityRole="button"
        accessibilityLabel="Sign in"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.primary },
          (!emailAddress || !password || busy) && styles.buttonDisabled,
          pressed && styles.pressed,
        ]}
        onPress={handleSubmit}
        disabled={!emailAddress || !password || busy}
      >
        {busy ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>Sign in</Text>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Email me a sign-in code" disabled={busy || !emailAddress.trim()}
        testID="signin-email-code" onPress={() => { void flow.emailCode(emailAddress); }} style={styles.linkRow}>
        <Text style={[styles.link, { color: colors.primary }]}>Email me a sign-in code</Text>
      </Pressable>

      <View style={styles.linkRow}>
        <Text style={[styles.linkLabel, { color: colors.mutedForeground }]}>
          New to 333 Lives?{" "}
        </Text>
        <Link href="/(auth)/sign-up" asChild>
          <Pressable accessibilityRole="link" accessibilityLabel="Create an account" style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={[styles.link, { color: colors.primary }]}>Create an account</Text>
          </Pressable>
        </Link>
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 28, maxWidth: 460, width: "100%", alignSelf: "center" },
  brand: { fontFamily: fonts.serifBold, fontSize: 18, letterSpacing: 1, marginBottom: 20 },
  logoImg: { width: 160, height: 160, alignSelf: "center", marginBottom: 12 },
  title: { fontFamily: fonts.serifBold, fontSize: 32, marginBottom: 6 },
  subtitle: { fontFamily: fonts.sub, fontSize: 15, marginBottom: 28 },
  ageGate: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  checkmark: { fontFamily: fonts.subSemibold, fontSize: 15, lineHeight: 19 },
  ageText: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  ssoButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
  },
  ssoButtonText: { fontFamily: fonts.subSemibold, fontSize: 15 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 22 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontFamily: fonts.sub, fontSize: 13 },
  label: {
    fontFamily: fonts.sub,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontFamily: fonts.body,
    fontSize: 15,
    marginBottom: 14,
  },
  error: { fontFamily: fonts.body, fontSize: 13, marginBottom: 10 },
  button: {
    borderRadius: 10,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 10,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.subSemibold, fontSize: 16 },
  pressed: { opacity: 0.85 },
  linkRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 26 },
  linkLabel: { fontFamily: fonts.body, fontSize: 14 },
  link: { fontFamily: fonts.bodySemibold, fontSize: 14 },
});
