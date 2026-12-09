import { useAuth } from "@clerk/expo";
import { Feather } from "@expo/vector-icons";
import { getGetCirclesQueryKey, useAcceptCircleInvite } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/constants/fonts";
import { isEnabled } from "@/constants/features";
import { useColors } from "@/hooks/useColors";
import { aiErrorStatus } from "@/utils/aiErrors";
import { clearPendingInvite, inviteErrorMessage, isTerminalInviteError, parseInviteInput, savePendingInvite } from "@/utils/inviteToken";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;

export function InviteScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { isSignedIn } = useAuth();
  const params = useLocalSearchParams<{ token?: string }>();
  const initial = parseInviteInput(String(params.token ?? ""));
  const [token, setToken] = useState<string | null>(initial);
  const [paste, setPaste] = useState("");
  const accept = useAcceptCircleInvite();
  const [done, setDone] = useState(false);

  // Preserve the invite across sign-in / sign-up.
  useEffect(() => {
    if (token && !isSignedIn) void savePendingInvite(token);
  }, [token, isSignedIn]);

  function handleAccept() {
    if (!token) return;
    accept.mutate({ data: { token } }, {
      onSuccess: () => { void clearPendingInvite(); setDone(true); qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() }); },
      onError: (e) => { if (isTerminalInviteError(aiErrorStatus(e))) void clearPendingInvite(); },
    });
  }

  const status = accept.isError ? aiErrorStatus(accept.error) : undefined;
  const errMsg = inviteErrorMessage(status);

  // Persist before leaving for auth so the token survives sign-in / sign-up.
  async function goAuth(path: "/(auth)/sign-in" | "/(auth)/sign-up") {
    if (token) await savePendingInvite(token);
    router.push(path as any);
  }

  async function applyPasted() {
    const t = parseInviteInput(paste);
    if (!t) return;
    if (!isSignedIn) await savePendingInvite(t);
    setToken(t);
  }

  return (
    <View style={[s.wrap, { backgroundColor: colors.background, paddingTop: insets.top + WEB_TOP_INSET + 24, paddingBottom: insets.bottom + 24 }]}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)" as any))} hitSlop={12} style={{ alignSelf: "flex-start" }}>
        <Feather name="x" size={22} color={colors.foreground} />
      </Pressable>
      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.primary + "44" }]}>
        <Feather name="users" size={26} color={colors.primary} />
        <Text style={[s.title, { color: colors.foreground }]}>{done ? "You're connected" : "You've been invited"}</Text>
        <Text style={[s.body, { color: colors.mutedForeground }]}>
          {done
            ? "You now share a private connection. You'll each see the other in your own groups. Nothing from your Vault is shared unless you turn it on for this person in Chosen Family."
            : "Someone wants to add you to their chosen family on 333 Lives. Accepting creates a private two-way connection."}
        </Text>
        {!done ? (
          <Text testID="text-invite-sharing" style={[s.body, { color: colors.mutedForeground }]}>
            Joining shares your What's Good posts and shared events with each other. Nothing from either Vault is shared unless each of you separately turns it on.
          </Text>
        ) : null}

        {done ? (
          <Pressable testID="button-invite-done" onPress={() => router.replace("/(tabs)/life/circles" as any)} style={[s.btn, { backgroundColor: colors.primary }]}>
            <Text style={[s.btnText, { color: colors.primaryForeground }]}>See my circles</Text>
          </Pressable>
        ) : !token ? (
          <>
            <TextInput testID="input-invite-paste" value={paste} onChangeText={setPaste} autoCapitalize="none" autoCorrect={false}
              placeholder="Paste the link or code" placeholderTextColor={colors.mutedForeground + "99"}
              style={[s.input, { color: colors.foreground, borderColor: colors.border }]} />
            <Pressable testID="button-invite-use-code" onPress={() => void applyPasted()} style={[s.btn, { backgroundColor: colors.primary, opacity: paste.trim() ? 1 : 0.5 }]} disabled={!paste.trim()}>
              <Text style={[s.btnText, { color: colors.primaryForeground }]}>Continue</Text>
            </Pressable>
            {paste.trim() && !parseInviteInput(paste) ? <Text style={[s.err, { color: colors.destructive }]}>That code doesn't look right.</Text> : null}
          </>
        ) : !isSignedIn ? (
          <>
            <Pressable testID="button-invite-signin" onPress={() => void goAuth("/(auth)/sign-in")} style={[s.btn, { backgroundColor: colors.primary }]}>
              <Text style={[s.btnText, { color: colors.primaryForeground }]}>Sign in to accept</Text>
            </Pressable>
            <Pressable testID="button-invite-signup" onPress={() => void goAuth("/(auth)/sign-up")}>
              <Text style={[s.link, { color: colors.primary }]}>New here? Create an account</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable testID="button-accept-invite" onPress={handleAccept} disabled={accept.isPending} style={[s.btn, { backgroundColor: colors.primary, opacity: accept.isPending ? 0.7 : 1 }]}>
              {accept.isPending ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[s.btnText, { color: colors.primaryForeground }]}>Accept invite</Text>}
            </Pressable>
            {accept.isError ? <Text testID="text-invite-error" style={[s.err, { color: colors.destructive }]}>{errMsg}</Text> : null}
          </>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 20, gap: 24 },
  card: { borderWidth: 1, borderRadius: 20, padding: 24, gap: 14, alignItems: "stretch" },
  title: { fontFamily: fonts.serifBold, fontSize: 26 },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  btn: { borderRadius: 999, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  btnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
  link: { fontFamily: fonts.sub, fontSize: 14, textAlign: "center" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: fonts.body, fontSize: 15 },
  err: { fontFamily: fonts.body, fontSize: 13 },
});

/** Circle invites are switched off for v1 (constants/features.ts); old links land on Today. */
export default function InviteRoute() {
  if (!isEnabled("circles")) return <Redirect href={"/(tabs)" as never} />;
  return <InviteScreen />;
}
