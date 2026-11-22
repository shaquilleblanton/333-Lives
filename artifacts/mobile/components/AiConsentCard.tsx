import { Feather } from "@expo/vector-icons";
import {
  getGetAiSettingsQueryKey,
  useGetAiSettings,
  useUpdateAiSettings,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { aiAllowed } from "@/utils/aiErrors";

export const AI_CONSENT_COPY =
  "Coach uses Claude by Anthropic. It sees your name, streak, habits and goals, never your Vault, letters or recordings.";

/** Shared AI gate: generation only runs when enabled and consented. */
export function useAiAccess() {
  const q = useGetAiSettings();
  return {
    settings: q.data,
    isLoading: q.isLoading,
    allowed: aiAllowed(q.data),
    needsConsent: !!q.data && !q.data.consentAt,
    disabled: !!q.data && !!q.data.consentAt && !q.data.enabled,
  };
}

export function AiConsentCard({ disabled }: { disabled?: boolean }) {
  const colors = useColors();
  const qc = useQueryClient();
  const update = useUpdateAiSettings();

  function accept() {
    update.mutate(
      { data: disabled ? { enabled: true } : { consent: true, enabled: true } },
      { onSuccess: (s) => qc.setQueryData(getGetAiSettingsQueryKey(), s) },
    );
  }

  return (
    <View testID="ai-consent-card" style={[st.card, { backgroundColor: colors.card, borderColor: colors.primary + "55" }]}>
      <View style={st.head}>
        <Feather name="shield" size={14} color={colors.primary} />
        <Text style={[st.label, { color: colors.primary }]}>{disabled ? "Coach is off" : "Before we begin"}</Text>
      </View>
      <Text testID="ai-consent-copy" style={[st.body, { color: colors.foreground }]}>{AI_CONSENT_COPY}</Text>
      {update.isError ? (
        <Text style={[st.err, { color: colors.destructive ?? "#e57373" }]}>Couldn't save. Please try again.</Text>
      ) : null}
      <Pressable
        testID="ai-consent-accept"
        onPress={accept}
        disabled={update.isPending}
        style={({ pressed }) => [st.btn, { backgroundColor: colors.primary, opacity: pressed || update.isPending ? 0.8 : 1 }]}
      >
        {update.isPending ? <ActivityIndicator color={colors.primaryForeground} /> : (
          <Text style={[st.btnText, { color: colors.primaryForeground }]}>{disabled ? "Turn Coach on" : "I understand, turn on Coach"}</Text>
        )}
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 18, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase" },
  body: { fontFamily: fonts.serif, fontSize: 16, lineHeight: 24 },
  err: { fontFamily: fonts.body, fontSize: 13 },
  btn: { borderRadius: 999, paddingVertical: 13, alignItems: "center" },
  btnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
});
