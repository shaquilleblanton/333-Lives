import { Feather } from "@expo/vector-icons";
import {
  getGetCircleInvitesQueryKey,
  getGetCircleMembersQueryKey,
  getGetCirclesQueryKey,
  getGetVaultFamilyItemsQueryKey,
  getGetVaultFamilyMembersQueryKey,
  useCreateCircle,
  useCreateCircleInvite,
  useGetCircleInvites,
  useGetCircleMembers,
  useGetCircles,
  useLeaveCircle,
  useRemoveCircleMember,
  useRevokeCircleInvite,
  useSetVaultSharing,
} from "@workspace/api-client-react";
import type { Circle, CircleInvite, CircleMember } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ErrorRetryView } from "@/components/ErrorRetryView";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { inviteWebUrl, parseInviteInput } from "@/utils/inviteToken";
import { apiOrigin } from "@/utils/media";
import { SignedImage } from "@/components/SignedImage";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

function confirm(title: string, body: string, action: string, onOk: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${body}`)) onOk();
    return;
  }
  Alert.alert(title, body, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onOk },
  ]);
}

function initials(name: string) {
  return name.split(" ").filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase() || "?";
}

function confirmShare(name: string, onOk: () => void) {
  const title = `Share your Family Vault with ${name}?`;
  const body = `${name} will be able to see the Vault items you've marked Family. Nothing else in your Vault changes, and this doesn't give you access to theirs. You can turn this off any time.`;
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${body}`)) onOk();
    return;
  }
  Alert.alert(title, body, [
    { text: "Cancel", style: "cancel" },
    { text: "Share", onPress: onOk },
  ]);
}

export function VaultSharingControl({ circle, member }: { circle: Circle; member: CircleMember }) {
  const colors = useColors();
  const qc = useQueryClient();
  const setSharing = useSetVaultSharing();
  const [failed, setFailed] = useState<boolean | null>(null);
  const enabled = member.vaultSharingEnabled === true;
  const theyShare = member.vaultSharedWithMe === true;

  function send(next: boolean) {
    setFailed(null);
    setSharing.mutate({ userId: member.userId, data: { enabled: next } }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetCircleMembersQueryKey(circle.id) });
        qc.invalidateQueries({ queryKey: getGetVaultFamilyItemsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetVaultFamilyMembersQueryKey() });
      },
      onError: () => setFailed(next),
    });
  }
  function toggle() {
    if (setSharing.isPending) return;
    if (enabled) send(false);
    else confirmShare(member.name, () => send(true));
  }

  return (
    <View style={s.vaultBox}>
      <Pressable
        testID={`toggle-vault-share-${member.userId}`}
        accessibilityRole="switch"
        accessibilityState={{ checked: enabled, disabled: setSharing.isPending }}
        accessibilityLabel={`Share my Family Vault items with ${member.name}`}
        disabled={setSharing.isPending}
        onPress={toggle}
        style={s.vaultRow}
      >
        <Text style={[s.vaultLabel, { color: colors.foreground }]}>Share my Family Vault items with {member.name}</Text>
        {setSharing.isPending ? <ActivityIndicator color={colors.primary} /> : (
          <View style={[s.track, { backgroundColor: enabled ? colors.primary : colors.border }]}>
            <View style={[s.thumb, { backgroundColor: colors.card, alignSelf: enabled ? "flex-end" : "flex-start" }]} />
          </View>
        )}
      </Pressable>
      <Text testID={`text-vault-share-state-${member.userId}`} style={[s.vaultNote, { color: colors.mutedForeground }]}>
        {enabled ? `On. ${member.name} can see your Family Vault items.` : `Off. ${member.name} can't see anything in your Vault.`}
      </Text>
      <Text testID={`text-vault-shared-with-me-${member.userId}`} style={[s.vaultNote, { color: colors.mutedForeground }]}>
        {theyShare
          ? `${member.name} shares their Family Vault items with you. That's their choice, separate from yours.`
          : `${member.name} hasn't shared their Vault with you. That's their choice, separate from yours.`}
      </Text>
      {failed !== null ? (
        <Pressable testID={`retry-vault-share-${member.userId}`} onPress={() => send(failed)}>
          <Text style={[s.vaultNote, { color: colors.destructive }]}>Couldn't update Vault sharing. Nothing changed. Tap to retry.</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function MemberRow({ circle, member }: { circle: Circle; member: CircleMember }) {
  const colors = useColors();
  const qc = useQueryClient();
  const remove = useRemoveCircleMember();
  const leave = useLeaveCircle();
  const busy = remove.isPending || leave.isPending;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetCircleMembersQueryKey(circle.id) });
    qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() });
  };
  return (
    <View style={[s.memberWrap, { borderColor: colors.border }]}>
    <View testID={`circle-member-${member.userId}`} style={s.memberRow}>
      <SignedImage
        accessUrl={member.avatarAccessUrl}
        mediaRef={member.avatarAccessUrl ? { resource: "avatar", id: member.userId } : null}
        style={s.avatar}
        fallback={
          <View style={[s.avatar, { backgroundColor: colors.primary + "22", alignItems: "center", justifyContent: "center" }]}>
            <Text style={{ fontFamily: fonts.subSemibold, color: colors.primary, fontSize: 13 }}>{initials(member.name)}</Text>
          </View>
        }
      />
      <Text style={[s.memberName, { color: colors.foreground }]} numberOfLines={1}>{member.name}</Text>
      {busy ? <ActivityIndicator color={colors.primary} /> : (
        <View style={{ flexDirection: "row", gap: 14 }}>
          <Pressable
            testID={`leave-member-${member.userId}`}
            hitSlop={8}
            onPress={() => confirm("Leave their circle?", `This ends your connection with ${member.name}. You'll be removed from their group and they'll be removed from yours, and any Vault sharing between you stops.`, "Leave",
              () => leave.mutate({ id: member.peerCircleId }, { onSuccess: refresh, onError: () => Alert.alert("Couldn't leave", "Please try again.") }))}
          >
            <Feather name="log-out" size={16} color={colors.mutedForeground} />
          </Pressable>
          <Pressable
            testID={`remove-member-${member.userId}`}
            hitSlop={8}
            onPress={() => confirm("Remove connection?", `This removes ${member.name} from this group and you from theirs.`, "Remove",
              () => remove.mutate({ id: circle.id, userId: member.userId }, { onSuccess: refresh, onError: () => Alert.alert("Couldn't remove", "Please try again.") }))}
          >
            <Feather name="user-x" size={16} color={colors.destructive} />
          </Pressable>
        </View>
      )}
    </View>
    {circle.isFamily ? <VaultSharingControl circle={circle} member={member} /> : null}
    </View>
  );
}

function InviteRow({ circle, invite }: { circle: Circle; invite: CircleInvite }) {
  const colors = useColors();
  const qc = useQueryClient();
  const revoke = useRevokeCircleInvite();
  return (
    <View testID={`circle-invite-${invite.id}`} style={[s.memberRow, s.divider, { borderColor: colors.border }]}>
      <Feather name="link" size={14} color={colors.mutedForeground} />
      <Text style={[s.inviteText, { color: colors.mutedForeground }]}>
        Pending link · expires {new Date(invite.expiresAt).toLocaleDateString()}
      </Text>
      <Pressable
        testID={`revoke-invite-${invite.id}`}
        disabled={revoke.isPending}
        onPress={() => revoke.mutate({ id: circle.id, inviteId: invite.id }, {
          onSuccess: () => qc.invalidateQueries({ queryKey: getGetCircleInvitesQueryKey(circle.id) }),
          onError: () => Alert.alert("Couldn't revoke", "Please try again."),
        })}
      >
        <Text style={{ fontFamily: fonts.sub, fontSize: 13, color: colors.destructive }}>{revoke.isPending ? "Revoking" : "Revoke"}</Text>
      </Pressable>
    </View>
  );
}

function CircleCard({ circle }: { circle: Circle }) {
  const colors = useColors();
  const qc = useQueryClient();
  const [open, setOpen] = useState(circle.isFamily);
  const members = useGetCircleMembers(circle.id, { query: { enabled: open, queryKey: getGetCircleMembersQueryKey(circle.id) } });
  const invites = useGetCircleInvites(circle.id, { query: { enabled: open, queryKey: getGetCircleInvitesQueryKey(circle.id) } });
  const createInvite = useCreateCircleInvite();
  const [lastLink, setLastLink] = useState<string | null>(null);

  async function handleInvite() {
    try {
      const inv = await createInvite.mutateAsync({ id: circle.id });
      qc.invalidateQueries({ queryKey: getGetCircleInvitesQueryKey(circle.id) });
      if (!inv.token) return;
      const url = inviteWebUrl(apiOrigin(), inv.token);
      setLastLink(url);
      await Share.share({
        message: `Join my ${circle.name} circle on 333 Lives: ${url}\n\nOr paste this code in the app: ${inv.token}`,
      });
    } catch {
      Alert.alert("Couldn't create invite", "Please try again.");
    }
  }

  return (
    <View testID={`circle-${circle.id}`} style={[s.card, { backgroundColor: colors.card, borderColor: circle.isFamily ? colors.primary + "55" : colors.border }]}>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.cardHead}>
        <Feather name={circle.isFamily ? "home" : "users"} size={16} color={colors.primary} />
        <Text style={[s.cardTitle, { color: colors.foreground }]}>{circle.name}</Text>
        {circle.isFamily ? <Text style={[s.badge, { color: colors.primary, borderColor: colors.primary + "55" }]}>DEFAULT</Text> : null}
        <View style={{ flex: 1 }} />
        <Feather name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedForeground} />
      </Pressable>
      {open ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          {members.isLoading ? <ActivityIndicator color={colors.primary} /> : members.isError ? (
            <Pressable onPress={() => members.refetch()}><Text style={{ color: colors.mutedForeground, fontFamily: fonts.body }}>Couldn't load members. Tap to retry.</Text></Pressable>
          ) : (members.data ?? []).length === 0 ? (
            <Text style={[s.empty, { color: colors.mutedForeground }]}>No one here yet. Send a private link to someone you trust.</Text>
          ) : (members.data ?? []).map((m) => <MemberRow key={m.userId} circle={circle} member={m} />)}
          {(invites.data ?? []).map((inv) => <InviteRow key={inv.id} circle={circle} invite={inv} />)}
          {lastLink ? <Text selectable style={[s.inviteText, { color: colors.mutedForeground }]}>{lastLink}</Text> : null}
          <Pressable
            testID={`invite-to-circle-${circle.id}`}
            onPress={handleInvite}
            disabled={createInvite.isPending}
            style={({ pressed }) => [s.outlineBtn, { borderColor: colors.primary + "66", opacity: pressed || createInvite.isPending ? 0.7 : 1 }]}
          >
            <Feather name="share" size={14} color={colors.primary} />
            <Text style={{ fontFamily: fonts.subSemibold, color: colors.primary, fontSize: 14 }}>
              {createInvite.isPending ? "Creating link" : "Invite someone"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export default function CirclesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useGetCircles();
  const createCircle = useCreateCircle();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  function handleCreate() {
    const n = name.trim();
    if (!n) return;
    createCircle.mutate({ data: { name: n } }, {
      onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: getGetCirclesQueryKey() }); },
      onError: () => Alert.alert("Couldn't create group", "Please try again."),
    });
  }

  function handleCode() {
    const token = parseInviteInput(code);
    if (!token) { Alert.alert("That code doesn't look right", "Paste the full invite link or code you received."); return; }
    setCode("");
    router.push(`/invite/${token}` as any);
  }

  const sorted = [...(data ?? [])].sort((a, b) => Number(b.isFamily) - Number(a.isFamily));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: insets.top + WEB_TOP_INSET + 12, paddingBottom: insets.bottom + WEB_BOTTOM_INSET + 32, paddingHorizontal: 20, gap: 14 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}><Feather name="arrow-left" size={22} color={colors.foreground} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.foreground }]}>Chosen Family</Text>
          <Text style={[s.sub, { color: colors.mutedForeground }]}>Private groups of people you trust. Each connection is just between the two of you.</Text>
        </View>
      </View>

      {isLoading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> : isError ? (
        <ErrorRetryView onRetry={() => refetch()} />
      ) : sorted.map((c) => <CircleCard key={c.id} circle={c} />)}

      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
        <Text style={[s.section, { color: colors.mutedForeground }]}>NEW GROUP</Text>
        <TextInput
          testID="input-circle-name"
          value={name}
          onChangeText={setName}
          maxLength={200}
          placeholder="e.g. Sunday dinner crew"
          placeholderTextColor={colors.mutedForeground + "99"}
          style={[s.input, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Pressable testID="button-create-circle" onPress={handleCreate} disabled={!name.trim() || createCircle.isPending}
          style={[s.solidBtn, { backgroundColor: colors.primary, opacity: !name.trim() || createCircle.isPending ? 0.5 : 1 }]}>
          <Text style={{ fontFamily: fonts.subSemibold, color: colors.primaryForeground, fontSize: 15 }}>{createCircle.isPending ? "Creating" : "Create group"}</Text>
        </Pressable>
      </View>

      <View style={[s.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
        <Text style={[s.section, { color: colors.mutedForeground }]}>HAVE AN INVITE?</Text>
        <TextInput
          testID="input-invite-code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Paste the link or code"
          placeholderTextColor={colors.mutedForeground + "99"}
          style={[s.input, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Pressable testID="button-open-invite" onPress={handleCode} disabled={!code.trim()}
          style={[s.outlineBtn, { borderColor: colors.primary + "66", opacity: code.trim() ? 1 : 0.5 }]}>
          <Text style={{ fontFamily: fonts.subSemibold, color: colors.primary, fontSize: 14 }}>Open invite</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", gap: 12, alignItems: "flex-start", marginBottom: 6 },
  title: { fontFamily: fonts.serifBold, fontSize: 28, lineHeight: 34 },
  sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, marginTop: 4 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  cardTitle: { fontFamily: fonts.serif, fontSize: 18 },
  badge: { fontFamily: fonts.subSemibold, fontSize: 9, letterSpacing: 1, borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  memberWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  vaultBox: { marginLeft: 42, gap: 4, paddingBottom: 6 },
  vaultRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  vaultLabel: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  vaultNote: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17 },
  track: { width: 38, height: 22, borderRadius: 11, padding: 2, justifyContent: "center" },
  thumb: { width: 18, height: 18, borderRadius: 9 },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  memberName: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15 },
  inviteText: { flex: 1, fontFamily: fonts.body, fontSize: 12 },
  empty: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  section: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.2 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontFamily: fonts.body, fontSize: 15 },
  solidBtn: { borderRadius: 999, paddingVertical: 13, alignItems: "center" },
  outlineBtn: { flexDirection: "row", gap: 8, borderWidth: 1, borderRadius: 999, paddingVertical: 11, alignItems: "center", justifyContent: "center" },
});
