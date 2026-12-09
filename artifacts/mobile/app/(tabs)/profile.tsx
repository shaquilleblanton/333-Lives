import { useClerk } from "@clerk/expo";
import { Feather } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  useGetMe,
  useUpdateMe,
  useDeleteMe,
  getGetMeQueryKey,
  getGetDashboardQueryKey,
  getGetAiSettingsQueryKey,
  useGetAiSettings,
  useUpdateAiSettings,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/constants/fonts";
import { WEB_URLS } from "@/constants/links";
import { THEMES, useTheme } from "@/contexts/ThemeContext";
import { appVersionLabel } from "@/utils/appVersion";
import { ReminderSettings } from "@/components/ReminderSettings";
import { useColors } from "@/hooks/useColors";
import { ScreenBackButton } from "@/components/ScreenBackButton";
import { isEnabled } from "@/constants/features";
import { AI_CONSENT_COPY } from "@/components/AiConsentCard";
import { clearAllLocalAppData } from "@/utils/accountCleanup";
import { SignedImage } from "@/components/SignedImage";

const WEB_TOP_INSET = Platform.OS === "web" ? 67 : 0;
const WEB_BOTTOM_INSET = Platform.OS === "web" ? 100 : 0;

function MenuItem({
  icon, label, sub, onPress, danger, rightLabel, testID, accessibilityRole,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  sub?: string;
  onPress?: () => void;
  danger?: boolean;
  rightLabel?: string;
  testID?: string;
  accessibilityRole?: "button" | "link";
}) {
  const colors = useColors();
  const iconColor = danger ? "#f87171" : colors.mutedForeground;
  const textColor = danger ? "#f87171" : colors.foreground;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole={accessibilityRole}
      style={({ pressed }) => [
        styles.menuItem,
        { backgroundColor: pressed ? colors.muted + "40" : "transparent", borderBottomColor: colors.border },
      ]}
    >
      <View style={[styles.menuIcon, { backgroundColor: iconColor + "1A" }]}>
        <Feather name={icon} size={18} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.menuLabel, { color: textColor }]}>{label}</Text>
        {sub ? <Text style={[styles.menuSub, { color: colors.mutedForeground }]}>{sub}</Text> : null}
      </View>
      {rightLabel ? (
        <Text style={[styles.rightLabel, { color: colors.mutedForeground }]}>{rightLabel}</Text>
      ) : onPress ? (
        <Feather name="chevron-right" size={16} color={colors.mutedForeground + "60"} />
      ) : null}
    </Pressable>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>{title}</Text>
      <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {children}
      </View>
    </View>
  );
}

function EditProfileModal({ visible, name: initName, bio: initBio, onClose, onSave, isSaving }: {
  visible: boolean;
  name: string;
  bio: string;
  onClose: () => void;
  onSave: (name: string, bio: string) => void;
  isSaving: boolean;
}) {
  const colors = useColors();
  const [name, setName] = useState(initName);
  const [bio, setBio] = useState(initBio);

  React.useEffect(() => {
    if (visible) { setName(initName); setBio(initBio); }
  }, [visible, initName, initBio]);

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={{ flex: 1 }}>
        <Pressable style={styles.overlay} onPress={onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sheetTitle, { color: colors.foreground }]}>Edit Profile</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={colors.mutedForeground + "99"}
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
            autoFocus
          />
          <TextInput
            value={bio}
            onChangeText={setBio}
            placeholder="A short bio (optional)"
            placeholderTextColor={colors.mutedForeground + "99"}
            style={[styles.input, styles.textArea, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={onClose} style={[styles.cancelBtn, { borderColor: colors.border, flex: 1 }]}>
              <Text style={[styles.cancelBtnText, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onSave(name.trim(), bio.trim())}
              disabled={!name.trim() || isSaving}
              style={[styles.saveBtn, { backgroundColor: colors.primary, flex: 1, opacity: !name.trim() || isSaving ? 0.5 : 1 }]}
            >
              {isSaving ? <ActivityIndicator color={colors.primaryForeground} size="small" /> : (
                <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>Save</Text>
              )}
            </Pressable>
          </View>
        </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function ThemePickerModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const { theme, setTheme } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide">
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.sheetTitle, { color: colors.foreground }]}>Choose Theme</Text>
        <View style={{ gap: 10 }}>
          {THEMES.map(t => (
            <Pressable
              key={t.id}
              onPress={() => { setTheme(t.id); onClose(); }}
              style={[styles.themeRow, {
                borderColor: theme === t.id ? colors.primary : colors.border,
                backgroundColor: theme === t.id ? colors.primary + "10" : colors.background,
              }]}
            >
              {/* Colour preview swatches */}
              <View style={styles.themePreviews}>
                {t.preview.map((c, i) => (
                  <View key={i} style={[styles.themeSwatch, { backgroundColor: c, borderColor: colors.border }]} />
                ))}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.themeLabel, { color: theme === t.id ? colors.primary : colors.foreground }]}>{t.label}</Text>
                <Text style={[styles.themeDesc, { color: colors.mutedForeground }]}>{t.description}</Text>
              </View>
              {theme === t.id ? <Feather name="check" size={16} color={colors.primary} /> : null}
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

function DeleteAccountModal({
  visible,
  onClose,
  onConfirm,
  isDeleting,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
  isDeleting: boolean;
}) {
  const colors = useColors();
  const [confirmation, setConfirmation] = useState("");

  React.useEffect(() => {
    if (!visible) setConfirmation("");
  }, [visible]);

  const confirmed = confirmation.trim().toUpperCase() === "DELETE";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable style={styles.overlay} onPress={isDeleting ? undefined : onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sheetTitle, { color: "#f87171" }]}>Delete account?</Text>
            <Text style={[styles.deleteCopy, { color: colors.mutedForeground }]}>
              This permanently deletes your account records and local app data. Associated media cleanup is best effort,
              and authentication deletion may be retried. This cannot be undone.
            </Text>
            <Text style={[styles.deletePrompt, { color: colors.foreground }]}>
              Type DELETE to confirm.
            </Text>
            <TextInput
              value={confirmation}
              onChangeText={setConfirmation}
              placeholder="DELETE"
              placeholderTextColor={colors.mutedForeground + "99"}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!isDeleting}
              testID="delete-account-confirmation"
              style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={onClose}
                disabled={isDeleting}
                style={[styles.cancelBtn, { borderColor: colors.border, flex: 1, opacity: isDeleting ? 0.5 : 1 }]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.mutedForeground }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={onConfirm}
                disabled={!confirmed || isDeleting}
                accessibilityState={{ disabled: !confirmed || isDeleting }}
                testID="delete-account-submit"
                style={[styles.deleteBtn, { flex: 1, opacity: !confirmed || isDeleting ? 0.5 : 1 }]}
              >
                {isDeleting ? <ActivityIndicator color="#fff" size="small" /> : (
                  <Text style={styles.deleteBtnText}>Delete account</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export default function ProfileScreen() {
  const colors = useColors();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const { data: me, isLoading } = useGetMe();
  const updateMe = useUpdateMe();
  const deleteMe = useDeleteMe();
  const { data: aiSettings } = useGetAiSettings();
  const updateAi = useUpdateAiSettings();
  const [editOpen, setEditOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const topPad = insets.top + WEB_TOP_INSET + 12;
  const botPad = insets.bottom + WEB_BOTTOM_INSET + 24;

  const displayName = me?.name ?? "";
  const bio = me?.bio ?? "";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

  async function handleSave(name: string, newBio: string) {
    try {
      await updateMe.mutateAsync({ data: { name, bio: newBio } } as any);
      qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
      qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
      setEditOpen(false);
    } catch { Alert.alert("Couldn't save", "Please try again."); }
  }

  // Turning on never silently consents: first enable requires the explicit consent copy.
  function setAiEnabled(next: boolean) {
    const onSuccess = (s: any) => qc.setQueryData(getGetAiSettingsQueryKey(), s);
    const onError = () => Alert.alert("Couldn't update Coach", "Please try again.");
    if (!next) { updateAi.mutate({ data: { enabled: false } }, { onSuccess, onError }); return; }
    if (aiSettings?.consentAt) { updateAi.mutate({ data: { enabled: true } }, { onSuccess, onError }); return; }
    const doConsent = () => updateAi.mutate({ data: { consent: true, enabled: true } }, { onSuccess, onError });
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm(AI_CONSENT_COPY)) doConsent();
      return;
    }
    Alert.alert("Turn on Coach", AI_CONSENT_COPY, [
      { text: "Not now", style: "cancel" },
      { text: "Turn on", onPress: doConsent },
    ]);
  }

  async function handleViewAppTour() {
    try {
      await AsyncStorage.removeItem("hasSeenOnboarding");
      router.push("/onboarding" as any);
    } catch { Alert.alert("Couldn't open the tour", "Please try again."); }
  }

  async function handleOpenWebResource(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Couldn’t open this page", "Please try again or visit 333lives.app in your browser.");
    }
  }

  function confirmSignOut() {
    if (Platform.OS === "web") {
      const ok = typeof window !== "undefined" && typeof window.confirm === "function"
        ? window.confirm("Sign out of 333 Lives?")
        : false;
      if (ok) void signOut();
      return;
    }
    Alert.alert("Sign out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
    ]);
  }

  async function handleDeleteAccount() {
    try {
      // Server first: nothing local is touched unless deletion is confirmed.
      await deleteMe.mutateAsync();
    } catch {
      Alert.alert(
        "Couldn't delete account",
        "Your account is still signed in. Please try again shortly. If it continues to fail, contact support for help completing the request.",
      );
      return;
    }
    // Query cache is cleared inside, before signOut (which clears Clerk's tokens).
    const cleanup = await clearAllLocalAppData(qc);
    setDeleteOpen(false);
    try {
      await signOut();
    } catch {
      // Account is gone server-side; session is unusable either way.
    }
    if (!cleanup.ok) {
      Alert.alert(
        "Account deleted",
        "Your account was deleted, but some files on this device couldn't be removed. Uninstalling the app removes them.",
      );
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <ScreenBackButton testID="profile-back" />

      {/* Avatar + name */}
      <View style={styles.avatarSection}>
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginBottom: 20 }} />
        ) : (
          <>
            <View style={[styles.avatar, { backgroundColor: colors.primary + "26", borderColor: colors.primary + "50", overflow: "hidden" }]}>
              <SignedImage
                testID="profile-avatar-image"
                accessUrl={me?.avatarAccessUrl}
                legacyPath={me?.avatarUrl}
                mediaRef={me ? { resource: "avatar", id: me.id } : null}
                style={{ width: "100%", height: "100%" }}
                fallback={<Text style={[styles.avatarText, { color: colors.primary }]}>{initials}</Text>}
              />
            </View>
            <Text style={[styles.name, { color: colors.foreground }]}>{displayName || "Your Profile"}</Text>
            {bio ? <Text style={[styles.bio, { color: colors.mutedForeground }]}>{bio}</Text> : null}
            <Pressable
              onPress={() => setEditOpen(true)}
              style={({ pressed }) => [styles.editProfileBtn, { borderColor: colors.border, backgroundColor: pressed ? colors.muted + "40" : "transparent" }]}
            >
              <Feather name="edit-2" size={13} color={colors.mutedForeground} />
              <Text style={[styles.editProfileText, { color: colors.mutedForeground }]}>Edit Profile</Text>
            </Pressable>
          </>
        )}
      </View>

      <Section title="HIGHLIGHTS">
        <MenuItem
          icon="calendar"
          label="Year in Review"
          sub="Your year, wrapped"
          onPress={() => router.push("/review" as any)}
        />
      </Section>

      {isEnabled("circles") ? (
      <Section title="PEOPLE">
        <MenuItem
          icon="link"
          label="Chosen Family"
          sub="Private groups, invites and connections"
          testID="profile-circles"
          onPress={() => router.push("/(tabs)/life/circles" as any)}
        />
      </Section>

      ) : null}

      {isEnabled("aiCoach") ? (
      <Section title="COACH">
        <View style={[styles.aiRow, { borderColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.aiLabel, { color: colors.foreground }]}>AI Coach</Text>
            <Text style={[styles.aiSub, { color: colors.mutedForeground }]}>
              {aiSettings?.consentAt ? "Uses Claude by Anthropic. Never sees your Vault, letters or recordings." : "Off until you agree to how it works."}
            </Text>
          </View>
          <Switch
            testID="switch-ai-enabled"
            value={!!aiSettings?.enabled && !!aiSettings?.consentAt}
            disabled={!aiSettings || updateAi.isPending}
            onValueChange={setAiEnabled}
            trackColor={{ true: colors.primary, false: colors.muted }}
          />
        </View>
      </Section>
      ) : null}

      <Section title="ACCOUNT">
        <MenuItem
          icon="message-square"
          label="Feedback"
          sub="Share ideas or report issues"
          onPress={() => router.push("/(tabs)/feedback" as any)}
        />
        <MenuItem
          icon="award"
          label="Streak"
          sub="Your intention-setting history"
          onPress={() => router.push("/(tabs)/streak" as any)}
        />
        <MenuItem
          icon="trash-2"
          label="Delete account"
          sub="Permanently remove your account and data"
          danger
          testID="delete-account-menu-item"
          onPress={() => setDeleteOpen(true)}
        />
      </Section>

      <Section title="REMINDERS"><ReminderSettings /></Section>
      <Section title="APP">
        <MenuItem icon="moon" label="Appearance" sub="Choose your theme"
          rightLabel={THEMES.find(t => t.id === theme)?.label ?? "Charcoal"}
          onPress={() => setThemeOpen(true)} />
        <MenuItem icon="play-circle" label="View App Tour" sub="Replay the intro walkthrough"
          onPress={handleViewAppTour} />
        {isEnabled("pulse") ? (
          <MenuItem icon="shield" label="Blocked People" sub="Manage who you've blocked in What's Good"
            testID="menu-blocked-people" onPress={() => router.push("/(tabs)/blocked-people" as any)} />
        ) : null}
        <MenuItem icon="info" label="Version" rightLabel={appVersionLabel() ?? "Unavailable"} testID="menu-version" />
      </Section>

      <Section title="HELP & LEGAL">
        <MenuItem
          icon="book-open"
          label="Help Center"
          sub="Guides, answers, and support resources"
          onPress={() => router.push("/help" as any)}
        />
        <MenuItem
          icon="compass"
          label="How 333 Lives Works"
          sub="A quick guide to the core features"
          onPress={() => router.push("/instructions" as any)}
        />
        <MenuItem
          icon="shield"
          label="Privacy Policy"
          sub="How we protect your information"
          accessibilityRole="link"
          testID="profile-privacy"
          onPress={() => void handleOpenWebResource(WEB_URLS.privacy)}
        />
        <MenuItem
          icon="file-text"
          label="Terms of Service"
          sub="The terms for using 333 Lives"
          accessibilityRole="link"
          testID="profile-terms"
          onPress={() => void handleOpenWebResource(WEB_URLS.terms)}
        />
        <MenuItem
          icon="mail"
          label="Contact Support"
          sub="Get help from the 333 Lives team"
          accessibilityRole="link"
          testID="profile-support"
          onPress={() => void handleOpenWebResource(WEB_URLS.support)}
        />
      </Section>

      <Section title="SESSION">
        <MenuItem icon="log-out" label="Sign out" danger onPress={confirmSignOut} />
      </Section>

      <EditProfileModal
        visible={editOpen}
        name={displayName}
        bio={bio}
        onClose={() => setEditOpen(false)}
        onSave={handleSave}
        isSaving={updateMe.isPending}
      />
      <ThemePickerModal visible={themeOpen} onClose={() => setThemeOpen(false)} />
      <DeleteAccountModal
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
        isDeleting={deleteMe.isPending}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  avatarSection: { alignItems: "center", marginBottom: 32, paddingTop: 8 },
  avatar: { width: 80, height: 80, borderRadius: 40, borderWidth: 2, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  avatarText: { fontFamily: fonts.serifBold, fontSize: 28 },
  name: { fontFamily: fonts.serif, fontSize: 24, marginBottom: 6 },
  bio: { fontFamily: fonts.sub, fontSize: 13, textAlign: "center", maxWidth: 260, lineHeight: 18, marginBottom: 12 },
  editProfileBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  editProfileText: { fontFamily: fonts.sub, fontSize: 13 },
  section: { marginBottom: 24 },
  sectionTitle: { fontFamily: fonts.subSemibold, fontSize: 11, letterSpacing: 1.5, marginBottom: 8, marginLeft: 4 },
  sectionCard: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 16, gap: 14, borderBottomWidth: 1 },
  menuIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  menuLabel: { fontFamily: fonts.bodyMedium, fontSize: 15 },
  menuSub: { fontFamily: fonts.sub, fontSize: 12, marginTop: 2 },
  rightLabel: { fontFamily: fonts.sub, fontSize: 13 },
  overlay: { flex: 1 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1, padding: 24, paddingBottom: 40, gap: 12 },
  sheetTitle: { fontFamily: fonts.serif, fontSize: 22, marginBottom: 4 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, fontFamily: fonts.body, fontSize: 14 },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  cancelBtn: { borderRadius: 999, paddingVertical: 13, alignItems: "center", borderWidth: 1 },
  cancelBtnText: { fontFamily: fonts.sub, fontSize: 14 },
  saveBtn: { borderRadius: 999, paddingVertical: 14, alignItems: "center" },
  saveBtnText: { fontFamily: fonts.subSemibold, fontSize: 15 },
  aiRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  aiLabel: { fontFamily: fonts.bodyMedium, fontSize: 15 },
  aiSub: { fontFamily: fonts.body, fontSize: 12, marginTop: 2, lineHeight: 17 },
  deleteCopy: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  deletePrompt: { fontFamily: fonts.bodyMedium, fontSize: 14, marginTop: 4 },
  deleteBtn: { backgroundColor: "#dc2626", borderRadius: 999, paddingVertical: 14, alignItems: "center" },
  deleteBtnText: { color: "#fff", fontFamily: fonts.subSemibold, fontSize: 15 },
  themeRow: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 1, padding: 12 },
  themePreviews: { flexDirection: "row", gap: 3 },
  themeSwatch: { width: 18, height: 18, borderRadius: 9, borderWidth: 1 },
  themeLabel: { fontFamily: fonts.bodyMedium, fontSize: 14 },
  themeDesc: { fontFamily: fonts.sub, fontSize: 11, marginTop: 2 },
});
