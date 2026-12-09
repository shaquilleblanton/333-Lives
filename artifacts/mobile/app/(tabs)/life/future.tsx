import { Feather } from "@expo/vector-icons";
import {
  useGetMessages,
  useCreateMessage,
  useUnlockMessage,
  useDeleteMessage,
  getGetMessagesQueryKey,
  localDay,
  parseLocalDay,
  shiftLocalDay,
} from "@workspace/api-client-react";
import type { Message, UnlockedMessage } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorRetryView } from "@/components/ErrorRetryView";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { ScreenBackButton } from "@/components/ScreenBackButton";
import { HeaderProfileButton } from "@/components/HeaderProfileButton";
import { useIsTabRoot } from "@/contexts/TabRootContext";
import { DateTimeField } from "@/components/DateTimeField";
import { SignedAudioButton } from "@/components/SignedAudioButton";
import { signedMedia } from "@/utils/signedMedia";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

/** Unlock dates are calendar days stored as UTC midnight; read the literal day. */
export function unlockDayLabel(value: string): string {
  const d = parseLocalDay(value.slice(0, 10));
  return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Date unknown";
}

/**
 * Older recorded messages. Playback only ever uses the server's signed URL
 * (issued after unlock, ~1h). No raw storage fallback. If a re-mint is refused
 * (passcode messages must be unlocked again), onRelock asks the user to re-enter it.
 */
export function MessageMedia({ msg, accessUrl, onRelock }: { msg: Pick<Message, "id" | "type" | "title">; accessUrl: string | null | undefined; onRelock: () => void }) {
  const colors = useColors();
  const [opening, setOpening] = useState(false);
  if (msg.type === "text") return null;
  if (!accessUrl) {
    return <Text testID={`message-media-missing-${msg.id}`} style={[styles.msgMeta, { color: colors.mutedForeground, marginTop: 8 }]}>This recording isn't available to play right now.</Text>;
  }
  const ref = { resource: "message" as const, id: msg.id };
  if (msg.type === "audio") {
    return (
      <View style={{ marginTop: 10, alignSelf: "flex-start" }}>
        <SignedAudioButton testID={`button-play-message-${msg.id}`} accessUrl={accessUrl} legacyPath={null} mediaRef={ref}
          label="recording" color={colors.primary} borderColor={colors.primary + "40"} onUnavailable={onRelock} />
      </View>
    );
  }
  async function openVideo() {
    setOpening(true);
    try {
      const url = await signedMedia.fresh(accessUrl, null, ref);
      if (!url) { onRelock(); return; }
      await Linking.openURL(url);
    } catch {
      Alert.alert("Couldn't open this video", "Please try again in a moment.");
    } finally { setOpening(false); }
  }
  return (
    <Pressable testID={`button-open-video-${msg.id}`} onPress={openVideo} disabled={opening} accessibilityRole="button" accessibilityLabel={`Open video ${msg.title}`}
      style={({ pressed }) => [styles.mediaBtn, { borderColor: colors.primary + "40", opacity: pressed || opening ? 0.7 : 1 }]}>
      {opening ? <ActivityIndicator size="small" color={colors.primary} /> : <Feather name="film" size={14} color={colors.primary} />}
      <Text style={[styles.mediaBtnText, { color: colors.primary }]}>Open video</Text>
    </Pressable>
  );
}

function MessageCard({ msg, onDelete }: { msg: Message; onDelete: () => void }) {
  const colors = useColors();
  const [passcode, setPasscode] = useState("");
  const [revealed, setRevealed] = useState<UnlockedMessage | null>(null);
  const unlockMsg = useUnlockMessage();

  const dateReached = msg.dateReached;
  const requiresPasscode = msg.requiresPasscode && !revealed;
  const isOpen = msg.isUnlocked || !!revealed;
  const displayContent = revealed?.content ?? msg.content;
  const mediaAccessUrl = revealed ? revealed.audioAccessUrl : msg.audioAccessUrl;
  function relock() {
    if (msg.hasPasscode) {
      setRevealed(null);
      Alert.alert("Unlock again", "For your privacy, playback links expire. Enter the passcode again to listen.");
    } else {
      Alert.alert("Couldn't load this recording", "Please try again in a moment.");
    }
  }

  async function handleUnlock() {
    try {
      const result = await unlockMsg.mutateAsync({ id: msg.id, data: { passcode } });
      setRevealed(result);
      setPasscode("");
    } catch (error) {
      if ((error as { status?: number })?.status === 401 && passcode.trim()) Alert.alert("Wrong passcode", "That passcode doesn't match. Please try again.");
      else Alert.alert("Couldn't unlock", "Check your connection and try again.");
    }
  }

  return (
    <View style={[styles.msgCard, { backgroundColor: colors.card, borderColor: isOpen ? colors.primary + "40" : colors.border }]}>
      <View style={styles.msgHeader}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather
              name={isOpen ? "unlock" : requiresPasscode ? "key" : "lock"}
              size={14}
              color={isOpen ? colors.primary : colors.mutedForeground}
            />
            <Text style={[styles.msgTitle, { color: isOpen ? colors.foreground : colors.mutedForeground }]}>{msg.title}</Text>
          </View>
          <Text style={[styles.msgMeta, { color: colors.mutedForeground }]}>
            Unlocks: {unlockDayLabel(msg.unlockDate)}
          </Text>
          {msg.recipientName ? <Text style={[styles.msgMeta, { color: colors.mutedForeground }]}>To: {msg.recipientName}</Text> : null}
        </View>
        <View style={[styles.typeBadge, { backgroundColor: colors.muted + "40" }]}>
          <Text style={[styles.typeText, { color: colors.mutedForeground }]}>{msg.type}</Text>
        </View>
        <Pressable testID={`button-delete-message-${msg.id}`} onPress={onDelete} accessibilityRole="button" accessibilityLabel={`Delete ${msg.title}`} style={styles.iconBtn}>
          <Feather name="trash-2" size={15} color={colors.destructive} />
        </Pressable>
      </View>

      {isOpen ? (
        <View>
          {displayContent ? (
            <Text style={[styles.msgContent, { color: colors.foreground }]} numberOfLines={4}>{displayContent}</Text>
          ) : null}
          <MessageMedia msg={msg} accessUrl={mediaAccessUrl} onRelock={relock} />
        </View>
      ) : requiresPasscode && dateReached ? (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <TextInput
              value={passcode}
              onChangeText={setPasscode}
              placeholder="Enter passcode"
              accessibilityLabel="Message passcode"
              placeholderTextColor={colors.mutedForeground + "99"}
              secureTextEntry
              style={[styles.input, { flex: 1, backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
            />
            <Pressable
              onPress={handleUnlock}
              disabled={!passcode || unlockMsg.isPending}
              style={[styles.revealBtn, { backgroundColor: colors.primary, opacity: !passcode ? 0.5 : 1 }]}
            >
              {unlockMsg.isPending ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : <Text style={[styles.revealBtnText, { color: colors.primaryForeground }]}>Reveal</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      ) : (
        <View style={[styles.sealedBox, { backgroundColor: colors.muted + "20", borderColor: colors.border }]}>
          <Text style={[styles.sealedText, { color: colors.mutedForeground }]}>SEALED</Text>
        </View>
      )}
    </View>
  );
}

function ComposeModal({ visible, onClose, onSave, isSaving }: {
  visible: boolean;
  onClose: () => void;
  onSave: (data: any) => Promise<boolean>;
  isSaving: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [recipient, setRecipient] = useState("");
  const [unlockDate, setUnlockDate] = useState("");
  const [content, setContent] = useState("");
  const [passcode, setPasscode] = useState("");

  function reset() { setTitle(""); setRecipient(""); setUnlockDate(""); setContent(""); setPasscode(""); }

  async function submit() {
    if (!title.trim() || !unlockDate.trim() || !content.trim()) return;
    const literal = parseLocalDay(unlockDate) ? unlockDate : null;
    if (!literal) { Alert.alert("Choose a date", "Pick the day this message should open."); return; }
    const saved = await onSave({
      title: title.trim(),
      recipientName: recipient.trim() || undefined,
      type: "text",
      content: content.trim() || undefined,
      // Literal calendar day; avoids UTC shifting (e.g. UTC+14).
      unlockDate: literal,
      passcode: passcode.trim() || undefined,
    });
    if (saved) reset();
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.modalHeader, { paddingTop: insets.top + 16, borderBottomColor: colors.border }]}>
          <Pressable onPress={() => { reset(); onClose(); }} accessibilityRole="button" accessibilityLabel="Close message editor" style={styles.iconBtn}>
            <Feather name="x" size={22} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.modalTitle, { color: colors.foreground }]}>Seal a Message</Text>
          <View style={{ width: 22 }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
          <TextInput value={title} onChangeText={setTitle} placeholder="Title / Subject" placeholderTextColor={colors.mutedForeground + "99"} autoFocus
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]} />
          <TextInput value={recipient} onChangeText={setRecipient} placeholder="Recipient name (optional)" placeholderTextColor={colors.mutedForeground + "99"}
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]} />
          <DateTimeField mode="date" label="Opens on" placeholder="Choose an unlock date" value={unlockDate || null}
            onChange={(v) => setUnlockDate(v ?? "")} minimumDate={parseLocalDay(shiftLocalDay(localDay(), 1)) ?? undefined} testID="input-unlock-date" />
          <Text style={[styles.msgMeta, { color: colors.mutedForeground, marginTop: -6 }]}>Stays sealed in this app until that day. It is not sent to anyone automatically.</Text>

          <TextInput value={content} onChangeText={setContent}
            placeholder="Write your message…"
            placeholderTextColor={colors.mutedForeground + "99"} multiline numberOfLines={8} textAlignVertical="top"
            style={[styles.input, styles.textArea, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]} />
          <TextInput value={passcode} onChangeText={setPasscode} accessibilityLabel="Secret passcode (optional)" placeholder="Secret passcode (optional)" placeholderTextColor={colors.mutedForeground + "99"} secureTextEntry
            style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]} />
          <Pressable onPress={submit} disabled={!title.trim() || !unlockDate.trim() || !content.trim() || isSaving} testID="button-seal-message"
            style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: !title.trim() || !unlockDate.trim() || !content.trim() || isSaving ? 0.5 : 1 }]}>
            {isSaving ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>Seal & Lock</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function FutureScreen() {
  const isTabRoot = useIsTabRoot();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { data: messages, isLoading, isError, refetch, isRefetching } = useGetMessages();
  const createMessage = useCreateMessage();
  const deleteMessage = useDeleteMessage();
  const [composeOpen, setComposeOpen] = useState(false);

  function invalidate() { qc.invalidateQueries({ queryKey: getGetMessagesQueryKey() }); }

  async function handleSave(data: any) {
    try {
      await createMessage.mutateAsync({ data });
      invalidate();
      setComposeOpen(false);
      return true;
    } catch { Alert.alert("Couldn't seal message", "Please try again."); return false; }
  }

  function confirmDelete(m: Message) {
    Alert.alert("Delete this message?", `"${m.title}" will be permanently removed. This can't be undone.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await deleteMessage.mutateAsync({ id: m.id }); invalidate(); }
        catch { Alert.alert("Couldn't delete message", "Please try again."); }
      } },
    ]);
  }

  const topPad = insets.top + WEB_TOP_INSET + 12;
  const botPad = insets.bottom + WEB_BOTTOM_INSET + 24;

  if (isError) {
    return (
      <ErrorRetryView
        message="We couldn't load your future messages. Check your connection and try again."
        onRetry={refetch}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={messages ?? []}
        keyExtractor={m => String(m.id)}
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 20, gap: 12 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View style={styles.pageHeader}>
            <ScreenBackButton />
            <View style={{ flex: 1 }}>
              <Text style={[styles.pageTitle, { color: colors.foreground }]}>Future Messages</Text>
              <Text style={[styles.pageSub, { color: colors.mutedForeground }]}>Words suspended in time.</Text>
            </View>
            <Pressable onPress={() => setComposeOpen(true)} accessibilityRole="button" accessibilityLabel="Add future message" style={[styles.addBtn, { backgroundColor: colors.primary }]}>
              <Feather name="plus" size={20} color={colors.primaryForeground} />
            </Pressable>
            {isTabRoot ? <HeaderProfileButton /> : null}
          </View>
        }
        ListEmptyComponent={
          isLoading ? <View style={styles.empty}><ActivityIndicator color={colors.primary} /></View> : (
            <View style={styles.empty}>
              <Feather name="lock" size={40} color={colors.mutedForeground + "50"} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No messages sealed</Text>
              <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>Plant a thought for tomorrow.</Text>
            </View>
          )
        }
        renderItem={({ item }) => <MessageCard msg={item} onDelete={() => confirmDelete(item)} />}
      />
      <ComposeModal visible={composeOpen} onClose={() => setComposeOpen(false)} onSave={handleSave} isSaving={createMessage.isPending} />
    </View>
  );
}

const styles = StyleSheet.create({
  mediaBtn: { marginTop: 10, alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12 },
  mediaBtnText: { fontFamily: fonts.bodyMedium, fontSize: 13 },
  pageHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 },
  backBtn: { padding: 4 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -10, marginRight: -10 },
  pageTitle: { fontFamily: fonts.serifBold, fontSize: 28 },
  pageSub: { fontFamily: fonts.sub, fontSize: 13, marginTop: 2 },
  addBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  msgCard: { borderRadius: 16, borderWidth: 1, padding: 16 },
  msgHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 10 },
  msgTitle: { fontFamily: fonts.serif, fontSize: 16 },
  msgMeta: { fontFamily: fonts.sub, fontSize: 12, marginTop: 2 },
  msgContent: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  typeText: { fontFamily: fonts.sub, fontSize: 11, textTransform: "capitalize" },
  sealedBox: { borderRadius: 10, borderWidth: 1, borderStyle: "dashed", paddingVertical: 12, alignItems: "center", marginTop: 4 },
  sealedText: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 2 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, fontFamily: fonts.body, fontSize: 14 },
  textArea: { minHeight: 160, textAlignVertical: "top" },
  revealBtn: { borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11, justifyContent: "center" },
  revealBtnText: { fontFamily: fonts.subSemibold, fontSize: 14 },
  empty: { alignItems: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 20 },
  emptySub: { fontFamily: fonts.sub, fontSize: 14, textAlign: "center" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1 },
  modalTitle: { fontFamily: fonts.serif, fontSize: 20 },
  fieldLabel: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 8 },
  typePills: { flexDirection: "row", gap: 8 },
  typePill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  typePillText: { fontFamily: fonts.sub, fontSize: 13 },
  saveBtn: { borderRadius: 999, paddingVertical: 14, alignItems: "center" },
  saveBtnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
});
