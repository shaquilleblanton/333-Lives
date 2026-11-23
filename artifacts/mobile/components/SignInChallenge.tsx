import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollViewCompat } from "./KeyboardAwareScrollViewCompat";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { methodLabels, type useSignInSteps } from "@/hooks/useSignInSteps";

export function SignInChallenge({ flow, email, onEmail }: {
  flow: ReturnType<typeof useSignInSteps>; email: string; onEmail: (value: string) => void;
}) {
  const colors = useColors(), insets = useSafeAreaInsets();
  const [code, setCode] = useState(""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  useEffect(() => { setCode(""); setPassword(""); setConfirm(""); }, [flow.stage, flow.method]);
  const title = flow.stage === "reset-email" ? "Reset your password" : flow.stage === "reset-code" ? "Check your email"
    : flow.stage === "new-password" ? "Choose a new password" : flow.stage === "unsupported" ? "One more security step"
    : flow.second ? "Verify it's you" : "Enter your sign-in code";
  const input = [styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }];
  const action = (label: string, onPress: () => void, testID: string, disabled = false) => (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || flow.busy }}
      disabled={disabled || flow.busy} onPress={onPress} style={[styles.button, { backgroundColor: colors.primary, opacity: disabled || flow.busy ? 0.5 : 1 }]}>
      <Text style={{ color: colors.primaryForeground, fontFamily: fonts.subSemibold, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
  return <KeyboardAwareScrollViewCompat style={{ flex: 1, backgroundColor: colors.background }}
    contentContainerStyle={[styles.container, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>{title}</Text>
    {(flow.stage === "verification" || flow.stage === "reset-code") && <>
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        {flow.stage === "reset-code" ? "Enter the password reset code sent to your email."
          : flow.method === "totp" ? "Enter the code from your authenticator app."
          : flow.method === "backup" ? "Enter one of your unused backup codes."
          : `Enter the ${flow.method === "email" ? "email" : "text message"} code to continue.`}
      </Text>
      <TextInput accessibilityLabel="Verification code" testID="auth-verification-code" value={code} onChangeText={setCode}
        textContentType="oneTimeCode" autoComplete="one-time-code" autoCapitalize="none" autoCorrect={false}
        keyboardType={flow.method === "backup" ? "default" : "number-pad"} maxLength={64} style={input}
        placeholder="Verification code" placeholderTextColor={colors.mutedForeground}
        returnKeyType="done" onSubmitEditing={() => { if (code.trim()) void flow.verify(code); }} />
      {action("Verify code", () => { void flow.verify(code); }, "auth-verify-code", !code.trim())}
      {(flow.stage === "reset-code" || flow.method === "email" || flow.method === "phone") &&
        <Pressable accessibilityRole="button" accessibilityLabel="Send a new code" onPress={() => { void flow.resend(); }} disabled={flow.busy} style={styles.link}>
          <Text style={{ color: colors.primary, fontFamily: fonts.sub }}>Send a new code</Text>
        </Pressable>}
      {flow.stage === "verification" && flow.methods.filter(m => m !== flow.method).map(m =>
        <Pressable key={m} accessibilityRole="button" accessibilityLabel={`Use ${methodLabels[m]}`} testID={`auth-method-${m}`}
          disabled={flow.busy} onPress={() => { void flow.choose(m); }} style={styles.link}>
          <Text style={{ color: colors.primary, fontFamily: fonts.sub }}>Use {methodLabels[m].toLowerCase()}</Text>
        </Pressable>)}
    </>}
    {flow.stage === "reset-email" && <>
      <Text style={[styles.text, { color: colors.mutedForeground }]}>We'll email you a code so you can choose a new password.</Text>
      <TextInput accessibilityLabel="Email address" value={email} onChangeText={onEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email"
        style={input} placeholder="you@example.com" placeholderTextColor={colors.mutedForeground} />
      {action("Send reset code", () => { void flow.requestReset(email); }, "auth-send-reset", !email.trim())}
    </>}
    {flow.stage === "new-password" && <>
      <TextInput accessibilityLabel="New password" testID="auth-new-password" value={password} onChangeText={setPassword} secureTextEntry
        autoComplete="new-password" style={input} placeholder="New password" placeholderTextColor={colors.mutedForeground} />
      <TextInput accessibilityLabel="Confirm new password" testID="auth-confirm-password" value={confirm} onChangeText={setConfirm} secureTextEntry
        autoComplete="new-password" style={input} placeholder="Confirm new password" placeholderTextColor={colors.mutedForeground} />
      {action("Save new password", () => { void flow.newPassword(password, confirm); }, "auth-save-password", !password || !confirm)}
    </>}
    {flow.message && <Text accessibilityRole="alert" style={[styles.text, { color: colors.destructive }]}>{flow.message}</Text>}
    {flow.errors.fields.code && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{flow.errors.fields.code.message}</Text>}
    {flow.errors.fields.password && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{flow.errors.fields.password.message}</Text>}
    {flow.busy && <ActivityIndicator accessibilityLabel="Working" color={colors.primary} />}
    <Pressable accessibilityRole="button" accessibilityLabel="Back to sign in" testID="auth-start-over" disabled={flow.busy}
      onPress={() => { void flow.restart(); }} style={styles.link}>
      <Text style={{ color: colors.primary, fontFamily: fonts.sub }}>Back to sign in</Text>
    </Pressable>
  </KeyboardAwareScrollViewCompat>;
}
const styles = StyleSheet.create({
  container: { width: "100%", maxWidth: 460, alignSelf: "center", paddingHorizontal: 28, gap: 16 },
  title: { fontFamily: fonts.serifBold, fontSize: 28 },
  text: { fontFamily: fonts.body, fontSize: 16 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 16, fontFamily: fonts.body },
  button: { minHeight: 48, borderRadius: 10, padding: 14, alignItems: "center", justifyContent: "center" },
  link: { minHeight: 44, paddingVertical: 12, justifyContent: "center", alignItems: "center" },
});
