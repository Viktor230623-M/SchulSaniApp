import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/ScreenHeader";
import { t } from "@/constants/i18n";
import { confirmAction } from "@/lib/dialog";
import { useListPadding } from "@/hooks/useScreenInsets";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { ChatGroupItem, ChatMemberCandidate, ChatMessageItem } from "@/models";
import ApiService, { UnlockRequiredError } from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

export default function ChatScreen() {
  const language = useAppStore((state) => state.language);
  const lang = language === "de" ? "de" : "en";
  const tr = (key: string) => t(`chat.${key}`, lang);
  const memberCountLabel = (n: number) => t(n === 1 ? "chat.memberCountOne" : "chat.memberCountOther", lang).replace("{count}", String(n));
  const theme = getTheme(useAppStore((state) => state.theme));
  const dark = istDunklesThema(theme.background);
  const insets = useSafeAreaInsets();
  const listPadding = useListPadding();
  const user = useAppStore((state) => state.user);
  const canManage = has("roster.manage");

  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [legacyCount, setLegacyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupTitleFocused, setGroupTitleFocused] = useState(false);
  const [candidates, setCandidates] = useState<ChatMemberCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const activeGroup = useMemo(() => groups.find((group) => group.id === activeGroupId) ?? null, [groups, activeGroupId]);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      setGroups(await ApiService.getChatGroups());
    } catch {
      setLoadFailed(true);
      setError(tr("error"));
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => { void loadGroups(); }, [loadGroups]);

  const loadMessages = useCallback(async (groupId: string) => {
    setLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      const history = await ApiService.getChatMessages(groupId);
      setMessages(history.messages);
      setLegacyCount(history.legacyPendingCount);
    } catch (cause) {
      setLoadFailed(true);
      setMessages([]);
      setLegacyCount(0);
      setError(cause instanceof UnlockRequiredError ? tr("locked") : tr("error"));
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    if (activeGroupId) void loadMessages(activeGroupId);
    else { setMessages([]); setLegacyCount(0); setError(null); setLoadFailed(false); setLoading(false); }
  }, [activeGroupId, loadMessages]);

  const retryLoad = () => activeGroupId ? void loadMessages(activeGroupId) : void loadGroups();

  function openGroup(groupId: string) {
    setMessages([]);
    setLegacyCount(0);
    setLoadFailed(false);
    setError(null);
    setLoading(true);
    setActiveGroupId(groupId);
  }

  async function openCreate() {
    setError(null);
    setSelectedIds([]);
    setGroupTitle("");
    setGroupTitleFocused(false);
    try {
      setCandidates(await ApiService.getChatCandidates());
      setCreateOpen(true);
    } catch {
      setError(tr("error"));
    }
  }

  async function openMemberManager() {
    if (!activeGroup) return;
    setError(null);
    setSelectedIds(activeGroup.members.map((member) => member.userId));
    try {
      setCandidates(await ApiService.getChatCandidates());
      setMembersOpen(true);
    } catch {
      setError(tr("error"));
    }
  }

  function toggleMember(userId: string) {
    setSelectedIds((current) => current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId]);
  }

  async function createGroup() {
    const title = groupTitle.trim();
    if (!title || busy) return;
    setBusy(true);
    setError(null);
    try {
      const group = await ApiService.createChatGroup(title, selectedIds);
      setGroups((current) => [...current, group]);
      setCreateOpen(false);
      openGroup(group.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("noKey"));
    } finally {
      setBusy(false);
    }
  }

  async function saveMembers() {
    if (!activeGroup || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await ApiService.rotateChatGroupMembers(activeGroup.id, selectedIds);
      setGroups((current) => current.map((group) => group.id === updated.id ? updated : group));
      setMembersOpen(false);
      await loadMessages(activeGroup.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("noKey"));
    } finally {
      setBusy(false);
    }
  }

  async function setupEncryption() {
    if (!activeGroup || busy) return;
    setBusy(true);
    setError(null);
    try {
      await ApiService.initializeChatGroupKey(activeGroup.id);
      await loadGroups();
      await loadMessages(activeGroup.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("noKey"));
    } finally {
      setBusy(false);
    }
  }

  async function migrateHistory() {
    if (!activeGroup || busy) return;
    const confirmed = await confirmAction({
      title: tr("migrateConfirmTitle"),
      message: tr("migrateConfirmBody"),
      confirmLabel: tr("migrate"),
      cancelLabel: tr("cancel"),
    });
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      await ApiService.migrateLegacyChatHistory(activeGroup.id);
      await loadMessages(activeGroup.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage() {
    const content = draft.trim();
    if (!activeGroup || !content || busy) return;
    setBusy(true);
    setError(null);
    try {
      const message = await ApiService.sendChatMessage(activeGroup.id, content);
      setMessages((current) => [...current, message]);
      setDraft("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setBusy(false);
    }
  }

  async function toggleMute() {
    if (!activeGroup) return;
    setBusy(true);
    try {
      await ApiService.setChatGroupMuted(activeGroup.id, !activeGroup.isMuted);
      setGroups((current) => current.map((group) => group.id === activeGroup.id
        ? { ...group, isMuted: !group.isMuted, members: group.members.map((member) => member.userId === user?.id ? { ...member, muted: !group.isMuted } : member) }
        : group));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setBusy(false);
    }
  }

  const pageContent = activeGroup ? (
      <View style={[styles.page, { paddingTop: listPadding.paddingTop }]}>
      <ScreenHeader
        title={activeGroup.title}
        subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{memberCountLabel(activeGroup.memberCount)}</Text>}
        onBack={() => setActiveGroupId(null)}
        theme={theme}
        lang={lang}
        dunkel={dark}
        actions={<Pressable accessibilityRole="button" accessibilityLabel={activeGroup.isMuted ? tr("unmute") : tr("mute")} onPress={() => void toggleMute()} style={styles.headerButton}>
          <Text style={[styles.actionText, { color: theme.action }]}>{activeGroup.isMuted ? tr("unmute") : tr("mute")}</Text>
        </Pressable>}
      />
      <Text accessibilityRole="text" style={[styles.notice, { backgroundColor: theme.card, color: theme.textSecondary, borderColor: theme.cardBorder }]}>{tr("encryptedNotice")}</Text>
      {activeGroup.keyVersion === 0 && canManage ? (
          <Pressable accessibilityRole="button" onPress={() => void setupEncryption()} style={[styles.primaryButton, { backgroundColor: theme.actionFill }]}>
          <Text style={[styles.primaryText, { color: theme.onAction }]}>{tr("encryptionSetup")}</Text>
        </Pressable>
      ) : null}
      {legacyCount > 0 && canManage && activeGroup.keyVersion > 0 ? (
        <View style={[styles.legacyBox, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.body, { color: theme.text }]}>{t("chat.legacyPending", lang).replace("{count}", String(legacyCount))}</Text>
          <Pressable accessibilityRole="button" onPress={() => void migrateHistory()} style={[styles.secondaryButton, { borderColor: theme.action }]}>
            <Text style={[styles.actionText, { color: theme.action }]}>{tr("migrate")}</Text>
          </Pressable>
        </View>
      ) : null}
      {canManage ? <Pressable accessibilityRole="button" onPress={() => void openMemberManager()} style={styles.memberButton}>
        <Text style={[styles.actionText, { color: theme.action }]}>{tr("members")}</Text>
      </Pressable> : null}
      {error ? <View style={styles.errorRow}>
        <Text accessibilityRole="alert" style={[styles.error, { color: theme.dangerText }]}>{error}</Text>
        {loadFailed ? <Pressable accessibilityRole="button" onPress={retryLoad} style={styles.retryButton}>
          <Text style={[styles.actionText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
        </Pressable> : null}
      </View> : null}
      {loading ? <ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /> : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.messages, { paddingBottom: 16 }]}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={!loading && !loadFailed ? <Text style={[styles.emptyMessages, { color: theme.textSecondary }]}>{activeGroup.keyVersion === 0 ? tr("locked") : tr("noMessages")}</Text> : null}
          renderItem={({ item }) => <View style={[styles.messageBubble, { alignSelf: item.isMine ? "flex-end" : "flex-start", backgroundColor: item.isMine ? "#166534" : theme.card, borderColor: theme.cardBorder }]}>
            {!item.isMine ? <Text style={[styles.author, { color: theme.textSecondary }]}>{item.authorName ?? ""}</Text> : null}
            <Text accessibilityLabel={item.isMine ? `${tr("you")}: ${item.content}` : item.content} style={[styles.messageText, { color: item.isMine ? "#FFFFFF" : theme.text }]}>{item.content}</Text>
            <Text style={[styles.timestamp, { color: item.isMine ? "rgba(255,255,255,0.78)" : theme.textSecondary }]}>{new Date(item.createdAt).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>}
        />
      )}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top + 52}>
        <View style={[styles.composer, { backgroundColor: theme.background, borderTopColor: theme.cardBorder, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={activeGroup.keyVersion > 0 && !busy}
            placeholder={tr("message")}
            placeholderTextColor={theme.textTertiary}
            accessibilityLabel={tr("message")}
            multiline
            maxLength={2000}
            style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr("send")} accessibilityState={{ disabled: !draft.trim() || busy || activeGroup.keyVersion < 1 }} disabled={!draft.trim() || busy || activeGroup.keyVersion < 1} onPress={() => void sendMessage()} style={[styles.sendButton, { backgroundColor: !draft.trim() || busy || activeGroup.keyVersion < 1 ? theme.backgroundTertiary : theme.actionFill }]}>
            <Text style={[styles.primaryText, { color: !draft.trim() || busy || activeGroup.keyVersion < 1 ? theme.textTertiary : theme.onAction }]}>{busy ? tr("sending") : tr("send")}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  ) : (
    <FlatList
      data={groups}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.groupList, listPadding]}
      ListHeaderComponent={<>
        <ScreenHeader
          title={tr("title")}
          subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{tr("intro")}</Text>}
          theme={theme} lang={lang} dunkel={dark}
          actions={groups.length > 0 && canManage ? <Pressable accessibilityRole="button" onPress={() => void openCreate()} style={[styles.primaryButton, { backgroundColor: theme.actionFill }]}>
          <Text style={[styles.primaryText, { color: theme.onAction }]}>{tr("create")}</Text>
          </Pressable> : undefined}
        />
        {error ? <View style={styles.errorRow}>
          <Text accessibilityRole="alert" style={[styles.error, { color: theme.dangerText }]}>{error}</Text>
          {loadFailed ? <Pressable accessibilityRole="button" onPress={retryLoad} style={styles.retryButton}>
            <Text style={[styles.actionText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
          </Pressable> : null}
        </View> : null}
        {loading ? <ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /> : null}
      </>}
      ListEmptyComponent={!loading && !loadFailed ? (
        <View style={[styles.emptyState, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.emptyIcon, { backgroundColor: theme.actionFill }]}>
            <Ionicons name="chatbubbles-outline" size={28} color={theme.onAction} />
          </View>
          <View accessible accessibilityRole="header" accessibilityLabel={tr("emptyTitle")}>
            <Text accessible={false} style={[styles.emptyTitle, { color: theme.text }]}>{tr("emptyTitle")}</Text>
          </View>
          <Text style={[styles.empty, { color: theme.textSecondary }]}>{tr(canManage ? "emptyManager" : "empty")}</Text>
          {canManage ? <Pressable accessibilityRole="button" accessibilityLabel={tr("create")} onPress={() => void openCreate()} style={[styles.emptyCreateButton, { backgroundColor: theme.actionFill }]}>
            <Ionicons accessible={false} name="add" size={20} color={theme.onAction} />
            <Text style={[styles.primaryText, { color: theme.onAction }]}>{tr("create")}</Text>
          </Pressable> : null}
        </View>
      ) : null}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${memberCountLabel(item.memberCount)}`} onPress={() => openGroup(item.id)} style={({ pressed }) => [styles.groupCard, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.76 : 1 }]}>
        <Text style={[styles.groupTitle, { color: theme.text }]}>{item.title}</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{memberCountLabel(item.memberCount)}{item.keyVersion > 0 ? ` · ${tr("secure")}` : ""}</Text>
      </Pressable>}
    />
  );

  const eligibleCandidates = candidates.filter((candidate) => candidate.id !== user?.id && (membersOpen ? activeGroup?.members.some((member) => member.userId === candidate.id) || candidate.hasEncryptionKey : true));

  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    {pageContent}
    <Modal visible={createOpen || membersOpen} transparent animationType="slide" onRequestClose={() => { if (busy) return; setCreateOpen(false); setMembersOpen(false); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalBackdrop}>
      <View style={[styles.modalBackdropContent, { backgroundColor: theme.overlay }]}>
        <View accessibilityViewIsModal style={[styles.modal, { backgroundColor: theme.background }]}>
          <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent} keyboardShouldPersistTaps="handled">
          <View accessible accessibilityRole="header" accessibilityLabel={membersOpen ? tr("members") : tr("createTitle")}>
            <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{membersOpen ? tr("members") : tr("createTitle")}</Text>
          </View>
          {membersOpen ? <Text accessibilityRole="text" style={[styles.notice, { backgroundColor: theme.card, color: theme.textSecondary, borderColor: theme.cardBorder }]}>{tr("membersHistoryNotice")}</Text> : null}
          {createOpen ? <>
            <Text style={[styles.inputLabel, { color: theme.text }]}>{tr("groupName")}</Text>
            <TextInput value={groupTitle} onChangeText={(value) => setGroupTitle(value.replace(/\t/g, ""))} onFocus={() => setGroupTitleFocused(true)} onBlur={() => setGroupTitleFocused(false)} maxLength={80} accessibilityLabel={tr("groupName")} placeholder={tr("groupName")} placeholderTextColor={theme.textTertiary} style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: groupTitleFocused ? theme.action : theme.inputBorder, borderWidth: groupTitleFocused ? 2 : 1, color: theme.text }]} />
          </> : null}
          {eligibleCandidates.length === 0 ? <View style={[styles.emptyCandidatesState, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Ionicons name="people-outline" size={20} color={theme.textSecondary} />
              </View>
              <Text accessibilityRole="text" style={[styles.emptyCandidates, { color: theme.textSecondary }]}>{tr("noCandidates")}</Text>
            </View> : null}
          {error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.dangerText }]}>{error}</Text> : null}
          </ScrollView>
          {eligibleCandidates.length > 0 ? <FlatList
            data={eligibleCandidates}
            keyExtractor={(item) => item.id}
            style={styles.candidateList}
            renderItem={({ item }) => {
              const checked = selectedIds.includes(item.id);
              const disabled = !item.hasEncryptionKey;
              return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={`${item.name}${disabled ? `, ${tr("noKey")}` : ""}`} disabled={disabled} onPress={() => toggleMember(item.id)} style={[styles.candidateRow, { backgroundColor: disabled ? theme.backgroundTertiary : theme.card, borderBottomColor: theme.cardBorder }]}>
                <Text style={[styles.body, { color: disabled ? theme.textTertiary : theme.text }]}>{item.name}</Text>
                <Text style={[styles.actionText, { color: disabled ? theme.textTertiary : checked ? theme.action : theme.textTertiary }]}>{checked ? "✓" : "○"}</Text>
              </Pressable>;
            }}
          /> : null}
          <View style={[styles.modalActions, { paddingBottom: Math.max(12, insets.bottom) }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => { setCreateOpen(false); setMembersOpen(false); }} style={[styles.modalButton, busy ? { opacity: 0.5 } : null]}>
              <Text style={[styles.actionText, { color: theme.textSecondary }]}>{tr("cancel")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || (createOpen && !groupTitle.trim()) }} disabled={busy || (createOpen && !groupTitle.trim())} onPress={() => void (membersOpen ? saveMembers() : createGroup())} style={[styles.modalButton, { backgroundColor: busy || (createOpen && !groupTitle.trim()) ? theme.backgroundTertiary : theme.actionFill }]}>
              <Text style={[styles.primaryText, { color: busy || (createOpen && !groupTitle.trim()) ? theme.text : theme.onAction }]}>{busy ? tr("sending") : tr("save")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  page: { flex: 1, width: "100%", maxWidth: 840, alignSelf: "center", paddingHorizontal: 16, paddingTop: 12 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  headerButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  actionText: { fontSize: 16, fontWeight: "600" },
  primaryButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 14 },
  primaryText: { fontSize: 16, fontWeight: "700" },
  groupList: { gap: 12, alignItems: "center" },
  groupCard: { width: "100%", maxWidth: 840, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, minHeight: 72, justifyContent: "center" },
  groupTitle: { fontSize: 18, fontWeight: "700", marginBottom: 4 },
  emptyState: { width: "100%", maxWidth: 580, alignSelf: "center", marginTop: 48, padding: 24, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, gap: 10, alignItems: "flex-start" },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyCreateButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, paddingHorizontal: 16, marginTop: 8 },
  emptyTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  empty: { fontSize: 16, lineHeight: 24 },
  notice: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  legacyBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 8, marginBottom: 8 },
  body: { fontSize: 16, lineHeight: 23 },
  secondaryButton: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
  memberButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 4 },
  error: { fontSize: 15, lineHeight: 21, marginVertical: 8 },
  errorRow: { alignItems: "flex-start" },
  retryButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  messages: { flexGrow: 1, justifyContent: "flex-end", gap: 8, paddingVertical: 12 },
  emptyMessages: { textAlign: "center", padding: 20, fontSize: 16, lineHeight: 24 },
  messageBubble: { maxWidth: "88%", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 4 },
  author: { fontSize: 13, fontWeight: "600" },
  messageText: { fontSize: 16, lineHeight: 22 },
  timestamp: { fontSize: 12, alignSelf: "flex-end" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, textAlignVertical: "top" },
  sendButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 14 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end" },
  modalBackdropContent: { flex: 1, justifyContent: "flex-end" },
  modal: { width: "100%", maxWidth: 680, maxHeight: "85%", alignSelf: "center", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20 },
  modalBody: { flexShrink: 1 },
  modalBodyContent: { paddingBottom: 4 },
  modalTitle: { fontSize: 22, fontWeight: "700", marginBottom: 12 },
  inputLabel: { fontSize: 14, fontWeight: "600", marginBottom: 6 },
  candidateList: { maxHeight: 380, marginTop: 8 },
  emptyCandidatesState: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  emptyCandidates: { flex: 1, paddingVertical: 10, fontSize: 15, lineHeight: 22 },
  candidateRow: { minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
  modalActions: { flexShrink: 0, flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 12 },
  modalButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 14 },
});
