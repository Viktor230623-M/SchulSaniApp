import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ChatError, ChatIcon, ChatPageHeader, ChatPrimaryAction, ChatSectionTitle, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useChatGroup } from "@/components/chat/useChatGroup";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import { confirmAction } from "@/lib/dialog";
import ApiService, { UnlockRequiredError } from "@/services/ApiService";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function ChatGroupDetailsScreen() {
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = String(params.groupId ?? "");
  const { lang, theme, dark, canManage, tr } = useChatEnvironment();
  const padding = useTabListPadding();
  const { group, loading, failed, reload } = useChatGroup(groupId);
  const [pendingAction, setPendingAction] = useState<"mute" | "encryption" | "migration" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [legacyCount, setLegacyCount] = useState<number | null>(null);
  const [historyLocked, setHistoryLocked] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyRetry, setHistoryRetry] = useState(0);
  const nativeHeaderBase = useNativeTabHeaderOptions(tr("groupDetails"), true);

  useFocusEffect(useCallback(() => {
    let active = true;
    setHistoryError(false);
    if (group?.keyVersion && group.keyVersion > 0) {
      void ApiService.getChatMessages(groupId).then((history) => {
        if (active) {
          setLegacyCount(history.legacyPendingCount);
          setHistoryLocked(false);
        }
      }).catch((cause) => {
        if (!active) return;
        if (cause instanceof UnlockRequiredError) {
          setHistoryLocked(true);
        } else {
          setHistoryLocked(false);
          setHistoryError(true);
        }
      });
    } else {
      setLegacyCount(null);
      setHistoryLocked(false);
    }
    return () => { active = false; };
  }, [group?.keyVersion, groupId, historyRetry]));

  const backToThread = () => router.canGoBack() ? router.back() : router.replace(`/(tabs)/chat/${encodeURIComponent(groupId)}` as Href);
  const openMembers = () => router.push(`/(tabs)/chat/${encodeURIComponent(groupId)}/members` as Href);
  const headerOptions = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeaderBase,
    headerBackVisible: false,
    headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={backToThread} accessibilityLabel={tr("backToThread")} />,
    headerRight: () => <HeaderIconButton icon="settings-outline" testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={tr("settings")} />,
  };

  const toggleMute = async () => {
    if (!group || pendingAction) return;
    setPendingAction("mute");
    setActionError(null);
    try {
      await ApiService.setChatGroupMuted(group.id, !group.isMuted);
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setPendingAction(null);
    }
  };

  const setupEncryption = async () => {
    if (!group || !canManage || pendingAction) return;
    setPendingAction("encryption");
    setActionError(null);
    try {
      await ApiService.initializeChatGroupKey(group.id);
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : tr("noKey"));
    } finally {
      setPendingAction(null);
    }
  };

  const migrateHistory = async () => {
    if (!group || !canManage || pendingAction) return;
    const confirmed = await confirmAction({
      title: tr("migrateConfirmTitle"),
      message: tr("migrateConfirmBody"),
      confirmLabel: tr("migrate"),
      cancelLabel: tr("cancel"),
    });
    if (!confirmed) return;
    setPendingAction("migration");
    setActionError(null);
    try {
      const migrated = await ApiService.migrateLegacyChatHistory(group.id);
      setLegacyCount(Math.max(0, (legacyCount ?? migrated) - migrated));
      await reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setPendingAction(null);
    }
  };

  if (!loading && !group) {
    return <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={headerOptions} />
      <View style={[styles.content, padding]}>
        <ChatPageHeader title={tr("groupDetails")} onBack={backToThread} theme={theme} lang={lang} dark={dark} />
        <ChatError message={failed ? tr("error") : tr("groupNotFound")} theme={theme} onRetry={failed ? () => void reload() : undefined} retryLabel={tr("retryLoad")} />
      </View>
    </View>;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ ...headerOptions, title: tr("groupDetails") }} />
      {loading || !group ? <View style={[styles.loading, { paddingTop: padding.paddingTop }]}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : (
        <ScrollView contentContainerStyle={[styles.content, padding]} showsVerticalScrollIndicator={false}>
          <ChatPageHeader title={tr("groupDetails")} onBack={backToThread} theme={theme} lang={lang} dark={dark} />
          {actionError ? <ChatError message={actionError} theme={theme} /> : null}
          <ChatSurface theme={theme} style={styles.groupCard}>
            <ChatIcon theme={theme} size={25} />
            <View style={styles.groupText}>
              <Text accessibilityRole="header" style={[styles.groupTitle, { color: theme.text }]}>{group.title}</Text>
              <Text style={[styles.groupMeta, { color: theme.textSecondary }]}>{tr(group.memberCount === 1 ? "memberCountOne" : "memberCountOther").replace("{count}", String(group.memberCount))}</Text>
            </View>
          </ChatSurface>

          <ChatSectionTitle theme={theme}>{tr("encryptionSection")}</ChatSectionTitle>
          <ChatSurface theme={theme} style={styles.sectionCard}>
            <View style={styles.statusLine}>
              <View style={[styles.statusIcon, { backgroundColor: group.keyVersion > 0 ? theme.tintLight : theme.backgroundTertiary }]}>
                <Ionicons name={group.keyVersion > 0 ? "lock-closed" : "lock-open-outline"} size={17} color={group.keyVersion > 0 ? theme.action : theme.textSecondary} />
              </View>
              <View style={styles.statusCopy}>
                <Text style={[styles.statusTitle, { color: theme.text }]}>{group.keyVersion > 0 ? tr("encryptedState") : tr("notEncryptedState")}</Text>
                <Text style={[styles.statusBody, { color: theme.textSecondary }]}>{tr(group.keyVersion > 0 ? "encryptedNotice" : "unencryptedNotice")}</Text>
              </View>
            </View>
            {group.keyVersion === 0 && canManage ? <ChatPrimaryAction label={tr("encryptionSetup")} onPress={() => void setupEncryption()} theme={theme} loading={pendingAction === "encryption"} disabled={pendingAction !== null} /> : null}
            {group.keyVersion > 0 && canManage && legacyCount !== null && legacyCount > 0 ? <View style={styles.legacyAction}>
              <Text style={[styles.statusBody, { color: theme.textSecondary }]}>{tr("legacyPending").replace("{count}", String(legacyCount))}</Text>
              <ChatPrimaryAction label={tr("migrate")} onPress={() => void migrateHistory()} theme={theme} loading={pendingAction === "migration"} disabled={pendingAction !== null || historyLocked} />
            </View> : null}
            {historyLocked ? <Text style={[styles.statusBody, { color: theme.textSecondary }]}>{tr("locked")}</Text> : null}
            {historyError ? <ChatError message={tr("historyLoadError")} theme={theme} onRetry={() => setHistoryRetry((attempt) => attempt + 1)} retryLabel={tr("retryLoad")} /> : null}
          </ChatSurface>

          <ChatSectionTitle theme={theme}>{tr("notificationsSection")}</ChatSectionTitle>
          <Pressable accessibilityRole="button" accessibilityLabel={group.isMuted ? tr("unmute") : tr("mute")} accessibilityState={{ busy: pendingAction === "mute" }} disabled={pendingAction !== null} onPress={() => void toggleMute()} style={({ pressed }) => [styles.optionCard, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 }]}>
            <View style={[styles.statusIcon, { backgroundColor: theme.backgroundSecondary }]}>
              <Ionicons name={group.isMuted ? "notifications-off-outline" : "notifications-outline"} size={18} color={theme.action} />
            </View>
            <View style={styles.statusCopy}>
              <Text style={[styles.statusTitle, { color: theme.text }]}>{group.isMuted ? tr("unmute") : tr("mute")}</Text>
              <Text style={[styles.statusBody, { color: theme.textSecondary }]}>{group.isMuted ? tr("mutedDescription") : tr("unmutedDescription")}</Text>
            </View>
            {pendingAction === "mute" ? <ActivityIndicator size="small" color={theme.action} /> : <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />}
          </Pressable>

          {canManage ? <>
            <ChatSectionTitle theme={theme}>{tr("members")}</ChatSectionTitle>
            <Pressable accessibilityRole="button" onPress={openMembers} style={({ pressed }) => [styles.optionCard, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 }]}>
              <View style={[styles.statusIcon, { backgroundColor: theme.tintLight }]}><Ionicons name="people-outline" size={18} color={theme.action} /></View>
              <View style={styles.statusCopy}>
                <Text style={[styles.statusTitle, { color: theme.text }]}>{tr("members")}</Text>
                <Text style={[styles.statusBody, { color: theme.textSecondary }]}>{tr("membersSubtitle")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
            </Pressable>
          </> : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 14 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  groupCard: { minHeight: 112, flexDirection: "row", alignItems: "center", gap: 16, borderRadius: 28 },
  groupText: { flex: 1, minWidth: 0, gap: 4 },
  groupTitle: { fontSize: 23, lineHeight: 30, fontWeight: "700" },
  groupMeta: { fontSize: 14, lineHeight: 20 },
  sectionCard: { borderRadius: 24, gap: 14 },
  statusLine: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  statusIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  statusCopy: { flex: 1, minWidth: 0, gap: 4 },
  statusTitle: { fontSize: 15, lineHeight: 21, fontWeight: "700" },
  statusBody: { fontSize: 14, lineHeight: 21 },
  legacyAction: { gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(127,127,127,0.22)", paddingTop: 14 },
  optionCard: { minHeight: 78, borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
});
