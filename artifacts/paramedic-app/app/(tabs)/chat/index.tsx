import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Crypto from "expo-crypto";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, type Href } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { RefreshActivity } from "@/components/RefreshActivity";
import { InlineRefreshButton } from "@/components/InlineRefreshButton";
import { ManagementHeaderButton } from "@/components/ManagementHeaderButton";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { confirmAction } from "@/lib/dialog";
import { useListPadding } from "@/hooks/useScreenInsets";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { ChatGroupItem, ChatMemberCandidate, ChatMessageItem } from "@/models";
import ApiService, { UnlockRequiredError } from "@/services/ApiService";
import { createChatRequestGuard } from "@/services/chatRequestGuard.mjs";
import { has, useAppStore } from "@/store/useAppStore";

export default function ChatScreen() {
  const language = useAppStore((state) => state.language);
  const lang = language === "de" ? "de" : "en";
  const tr = (key: string) => t(`chat.${key}`, lang);
  const memberCountLabel = (n: number) => t(n === 1 ? "chat.memberCountOne" : "chat.memberCountOther", lang).replace("{count}", String(n));
  const theme = getTheme(useAppStore((state) => state.theme));
  const dark = istDunklesThema(theme.background);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const listPadding = useListPadding();
  const user = useAppStore((state) => state.user);
  const canManage = has("roster.manage");

  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [groupQuery, setGroupQuery] = useState("");
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [legacyCount, setLegacyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sendFailed, setSendFailed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [chatActionsOpen, setChatActionsOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupTitleFocused, setGroupTitleFocused] = useState(false);
  const [candidates, setCandidates] = useState<ChatMemberCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const messageRequestGuard = useRef(createChatRequestGuard());
  const activeGroupIdRef = useRef<string | null>(null);
  const messagesListRef = useRef<FlatList<ChatMessageItem>>(null);
  const scrollToLatestRef = useRef<"animated" | "immediate" | false>(false);
  const sendAttemptIdRef = useRef<string | null>(null);

  const activeGroup = useMemo(() => groups.find((group) => group.id === activeGroupId) ?? null, [groups, activeGroupId]);
  const nativeHeaderOptions = useNativeTabHeaderOptions(activeGroup?.title ?? tr("title"), true);
  const visibleGroups = useMemo(() => {
    const query = groupQuery.trim().toLocaleLowerCase(lang);
    const ordered = [...groups].sort((a, b) => {
      const aTime = Date.parse(a.updatedAt || a.createdAt) || 0;
      const bTime = Date.parse(b.updatedAt || b.createdAt) || 0;
      return bTime - aTime;
    });
    if (!query) return ordered;
    return ordered.filter((group) => group.title.toLocaleLowerCase(lang).includes(query));
  }, [groupQuery, groups, lang]);

  const loadGroups = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      setGroups(await ApiService.getChatGroups());
    } catch {
      setLoadFailed(true);
      setError(tr("error"));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [lang]);

  useEffect(() => { void loadGroups(); }, [loadGroups]);

  const loadMessages = useCallback(async (groupId: string, quiet = false) => {
    if (activeGroupIdRef.current !== groupId) return;
    const request = messageRequestGuard.current.begin();
    if (!quiet) setLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      const history = await ApiService.getChatMessages(groupId);
      if (!messageRequestGuard.current.isCurrent(request)) return;
      scrollToLatestRef.current = "immediate";
      setMessages(history.messages);
      setMessageCursor(history.nextCursor);
      setLegacyCount(history.legacyPendingCount);
    } catch (cause) {
      if (!messageRequestGuard.current.isCurrent(request)) return;
      setLoadFailed(true);
      if (!quiet) setMessages([]);
      setMessageCursor(null);
      setLegacyCount(0);
      setError(cause instanceof UnlockRequiredError ? tr("locked") : tr("error"));
    } finally {
      if (messageRequestGuard.current.isCurrent(request) && !quiet) setLoading(false);
    }
  }, [lang]);

  const loadOlderMessages = useCallback(async () => {
    if (!activeGroupId || !messageCursor || loadingOlder) return;
    const groupId = activeGroupId;
    const request = messageRequestGuard.current.begin();
    setLoadingOlder(true);
    setError(null);
    try {
      const history = await ApiService.getChatMessages(groupId, messageCursor);
      if (!messageRequestGuard.current.isCurrent(request) || activeGroupIdRef.current !== groupId) return;
      setMessages((current) => [...history.messages, ...current]);
      setMessageCursor(history.nextCursor);
    } catch {
      if (messageRequestGuard.current.isCurrent(request)) setError(tr("error"));
    } finally {
      if (messageRequestGuard.current.isCurrent(request)) setLoadingOlder(false);
    }
  }, [activeGroupId, loadingOlder, messageCursor, lang]);

  useEffect(() => {
    if (activeGroupId) void loadMessages(activeGroupId);
    else { setMessages([]); setLegacyCount(0); setError(null); setLoadFailed(false); setLoading(false); }
  }, [activeGroupId, loadMessages]);

  const retryLoad = () => activeGroupId ? void loadMessages(activeGroupId) : void loadGroups();
  const refreshCurrentView = async () => {
    if (pullRefreshing) return;
    setPullRefreshing(true);
    try {
      if (activeGroupId) await loadMessages(activeGroupId, true);
      else await loadGroups(true);
    } finally {
      setPullRefreshing(false);
    }
  };

  function openGroup(groupId: string) {
    messageRequestGuard.current.invalidate();
    sendAttemptIdRef.current = null;
    setSendFailed(false);
    activeGroupIdRef.current = groupId;
    scrollToLatestRef.current = "immediate";
    setMessages([]);
    setMessageCursor(null);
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
    setSendFailed(false);
    const clientMessageId = sendAttemptIdRef.current ?? Crypto.randomUUID();
    sendAttemptIdRef.current = clientMessageId;
    try {
      const message = await ApiService.sendChatMessage(activeGroup.id, content, clientMessageId);
      scrollToLatestRef.current = "animated";
      setMessages((current) => [...current, message]);
      setGroups((current) => current.map((group) => group.id === activeGroup.id ? {
        ...group,
        updatedAt: message.createdAt,
        lastMessageAt: message.createdAt,
        lastMessagePreview: message.content,
        lastMessageIsMine: true,
        lastMessageAuthorName: message.authorName,
      } : group));
      setDraft("");
      setSendFailed(false);
      sendAttemptIdRef.current = null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
      setSendFailed(true);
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
      <TabScreenHeader
        title={activeGroup.title}
        subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{memberCountLabel(activeGroup.memberCount)}</Text>}
        onBack={() => { messageRequestGuard.current.invalidate(); activeGroupIdRef.current = null; setActiveGroupId(null); }}
        theme={theme}
        lang={lang}
        dunkel={dark}
        actions={<View style={styles.webHeaderActions}>
          <ManagementHeaderButton />
          <Pressable accessibilityRole="button" accessibilityLabel={activeGroup.isMuted ? tr("unmute") : tr("mute")} onPress={() => void toggleMute()} style={styles.headerButton}>
            <Ionicons accessible={false} name={activeGroup.isMuted ? "notifications-outline" : "notifications-off-outline"} size={20} color={theme.action} />
          </Pressable>
        </View>}
      />
      {Platform.OS === "web" && <InlineRefreshButton onPress={() => { void refreshCurrentView(); }} refreshing={pullRefreshing} label={t("common.refresh", lang)} theme={theme} />}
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
        <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{error}</Text>
        {sendFailed ? <Pressable accessibilityRole="button" onPress={() => void sendMessage()} style={styles.retryButton}>
          <Text style={[styles.actionText, { color: theme.action }]}>{tr("retrySend")}</Text>
        </Pressable> : null}
        {loadFailed ? <Pressable accessibilityRole="button" onPress={retryLoad} style={styles.retryButton}>
          <Text style={[styles.actionText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
        </Pressable> : null}
      </View> : null}
      {loading ? <ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /> : (
        <FlatList
          ref={messagesListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={messageCursor ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: loadingOlder }} disabled={loadingOlder} onPress={() => void loadOlderMessages()} style={styles.loadOlderButton}>
            <Text style={[styles.actionText, { color: theme.action }]}>{loadingOlder ? tr("loadingOlder") : tr("loadOlder")}</Text>
          </Pressable> : null}
          contentContainerStyle={[styles.messages, { paddingBottom: 16 }]}
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onContentSizeChange={() => {
            if (!scrollToLatestRef.current) return;
            const animated = scrollToLatestRef.current === "animated";
            scrollToLatestRef.current = false;
            messagesListRef.current?.scrollToEnd({ animated });
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={pullRefreshing} onRefresh={() => { void refreshCurrentView(); }} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />}
          ListEmptyComponent={!loading && !loadFailed ? <Text style={[styles.emptyMessages, { color: theme.textSecondary }]}>{activeGroup.keyVersion === 0 ? tr("locked") : tr("noMessages")}</Text> : null}
          renderItem={({ item }) => <View style={[styles.messageBubble, { alignSelf: item.isMine ? "flex-end" : "flex-start", backgroundColor: item.isMine ? "#166534" : theme.card, borderColor: theme.cardBorder }]}>
            {!item.isMine ? <Text style={[styles.author, { color: theme.textSecondary }]}>{item.authorName ?? ""}</Text> : null}
            <Text accessibilityLabel={item.isMine ? `${tr("you")}: ${item.content}` : item.content} style={[styles.messageText, { color: item.isMine ? "#FFFFFF" : theme.text }]}>{item.content}</Text>
            <Text style={[styles.timestamp, { color: item.isMine ? "rgba(255,255,255,0.78)" : theme.textSecondary }]}>{new Date(item.createdAt).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>}
        />
      )}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top + 52}>
        <View style={[styles.composer, { backgroundColor: theme.background, borderTopColor: theme.cardBorder, paddingBottom: listPadding.paddingBottom }]}>
          <TextInput
            value={draft}
            onChangeText={(value) => { setDraft(value); setSendFailed(false); sendAttemptIdRef.current = null; }}
            editable={activeGroup.keyVersion > 0 && !busy}
            placeholder={tr("message")}
            placeholderTextColor={theme.textTertiary}
            accessibilityLabel={tr("message")}
            multiline
            maxLength={2000}
            returnKeyType="default"
            style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={busy ? tr("sending") : tr("send")} accessibilityHint={tr("sendHint")} accessibilityState={{ disabled: !draft.trim() || busy || activeGroup.keyVersion < 1, busy }} disabled={!draft.trim() || busy || activeGroup.keyVersion < 1} onPress={() => void sendMessage()} style={({ pressed }) => [styles.sendButton, { backgroundColor: !draft.trim() || busy || activeGroup.keyVersion < 1 ? theme.backgroundTertiary : theme.actionFill, opacity: pressed ? 0.78 : 1 }]}>
            {busy ? <ActivityIndicator accessibilityLabel={tr("sending")} size="small" color={theme.textTertiary} /> : <Ionicons accessible={false} name="arrow-up" size={22} color={!draft.trim() || activeGroup.keyVersion < 1 ? theme.textTertiary : theme.onAction} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  ) : (
    <FlatList
      data={visibleGroups}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.groupList, listPadding]}
      ListHeaderComponent={<>
        <TabScreenHeader
          title={tr("title")}
          subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{tr("intro")}</Text>}
          theme={theme} lang={lang} dunkel={dark}
          actions={groups.length > 0 && canManage ? <Pressable accessibilityRole="button" onPress={() => void openCreate()} style={[styles.primaryButton, { backgroundColor: theme.actionFill }]}>
          <Text style={[styles.primaryText, { color: theme.onAction }]}>{tr("create")}</Text>
          </Pressable> : undefined}
        />
        {Platform.OS === "web" && <InlineRefreshButton onPress={() => { void refreshCurrentView(); }} refreshing={pullRefreshing} label={t("common.refresh", lang)} theme={theme} />}
        <Text accessibilityRole="text" style={[styles.notice, { backgroundColor: theme.card, color: theme.textSecondary, borderColor: theme.cardBorder }]}>{tr("retentionNotice")}</Text>
        {groups.length > 0 ? <View style={[styles.searchWrap, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder }]}>
          <Ionicons accessible={false} name="search" size={18} color={theme.textTertiary} />
          <TextInput
            value={groupQuery}
            onChangeText={setGroupQuery}
            placeholder={tr("search")}
            placeholderTextColor={theme.textTertiary}
            accessibilityLabel={tr("search")}
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={[styles.searchInput, { color: theme.text }]}
          />
        </View> : null}
        {error ? <View style={styles.errorRow}>
          <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{error}</Text>
          {loadFailed ? <Pressable accessibilityRole="button" onPress={retryLoad} style={styles.retryButton}>
            <Text style={[styles.actionText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
          </Pressable> : null}
        </View> : null}
        {loading ? <ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /> : null}
      </>}
      showsVerticalScrollIndicator={false}
      refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={pullRefreshing} onRefresh={() => { void refreshCurrentView(); }} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />}
      ListEmptyComponent={!loading && !loadFailed && groupQuery.trim() ? (
        <View style={styles.searchEmpty}>
          <Text style={[styles.empty, { color: theme.textSecondary }]}>{tr("noSearchResults")}</Text>
        </View>
      ) : !loading && !loadFailed && groups.length === 0 ? (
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
      renderItem={({ item }) => {
        const preview = item.lastMessagePreview || memberCountLabel(item.memberCount);
        const previewText = item.lastMessagePreview && item.lastMessageIsMine
          ? `${tr("lastMessageYou")}: ${preview}`
          : item.lastMessagePreview && item.lastMessageAuthorName
            ? `${item.lastMessageAuthorName}: ${preview}`
            : preview;
        const timestampValue = item.lastMessageAt ?? item.updatedAt;
        const timestamp = timestampValue ? new Date(timestampValue) : null;
        const locale = lang === "de" ? "de-DE" : "en-GB";
        const timestampLabel = timestamp && !Number.isNaN(timestamp.getTime())
          ? timestamp.toDateString() === new Date().toDateString()
            ? timestamp.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
            : timestamp.toLocaleDateString(locale, { day: "2-digit", month: "short" })
          : "";
        return <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${previewText}${timestampLabel ? `, ${timestampLabel}` : ""}`} onPress={() => openGroup(item.id)} style={({ pressed }) => [styles.groupCard, { borderColor: theme.cardBorder, backgroundColor: pressed ? theme.backgroundTertiary : theme.background }]}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.groupAvatar, { backgroundColor: theme.actionFill }]}>
          <Ionicons name="people" size={22} color={theme.onAction} />
        </View>
        <View style={styles.groupRowText}>
          <View style={styles.groupTitleRow}>
            <Text numberOfLines={1} style={[styles.groupTitle, { color: theme.text }]}>{item.title}</Text>
            {timestampLabel ? <Text style={[styles.groupTimestamp, { color: theme.textTertiary }]}>{timestampLabel}</Text> : null}
          </View>
          <Text numberOfLines={1} style={[styles.groupPreview, { color: item.lastMessagePreview ? theme.textSecondary : theme.textTertiary }]}>{previewText}{item.keyVersion > 0 ? ` · ${tr("secure")}` : ""}</Text>
        </View>
        <Ionicons accessible={false} name="chevron-forward" size={18} color={theme.textTertiary} />
      </Pressable>;
      }}
    />
  );

  const eligibleCandidates = candidates.filter((candidate) => candidate.id !== user?.id && (membersOpen ? activeGroup?.members.some((member) => member.userId === candidate.id) || candidate.hasEncryptionKey : true));

  const openChatActions = () => {
    setChatActionsOpen(true);
  };

  const chatActions = [
    ...(activeGroup && canManage ? [{ label: t("tabs.manage", lang), onPress: () => router.push("/admin" as Href) }] : []),
    ...(activeGroup ? [{ label: activeGroup.isMuted ? tr("unmute") : tr("mute"), onPress: () => void toggleMute() }] : []),
    { label: t("tabs.settings", lang), onPress: () => router.push("/settings") },
  ];
  const actionSheetBottomPadding = Math.max(16, insets.bottom);
  const actionSheetHeight = Math.min(windowHeight * 0.7, 120 + actionSheetBottomPadding + chatActions.length * 52);

  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <Stack.Screen
      options={{
        ...nativeHeaderOptions,
        headerLeft: () => activeGroup ? (
          <HeaderIconButton
            icon="chevron-back"
            onPress={() => { messageRequestGuard.current.invalidate(); activeGroupIdRef.current = null; setActiveGroupId(null); }}
            accessibilityLabel={t("common.back", lang)}
          />
        ) : <ManagementHeaderButton />,
        headerRight: () => (
          <View style={styles.nativeHeaderActions}>
            {activeGroup ? <HeaderIconButton
              icon="ellipsis-horizontal"
              onPress={openChatActions}
              accessibilityLabel={t("tabs.more", lang)}
            /> : <>
              {canManage && groups.length > 0 ? <HeaderIconButton
                icon="add"
                tone="accent"
                onPress={() => void openCreate()}
                accessibilityLabel={tr("create")}
              /> : null}
              <HeaderIconButton
                icon="ellipsis-horizontal"
                onPress={openChatActions}
                accessibilityLabel={t("tabs.more", lang)}
              />
            </>}
          </View>
        ),
      }}
    />
    <RefreshActivity visible={pullRefreshing} color={theme.action} backgroundColor={theme.background} dark={dark} />
    {pageContent}
    <Modal visible={chatActionsOpen} transparent animationType="fade" onRequestClose={() => setChatActionsOpen(false)}>
      <View style={[styles.modalBackdropContent, { backgroundColor: theme.overlay }]}>
        <View accessibilityViewIsModal style={[styles.actionSheet, { height: actionSheetHeight, paddingBottom: actionSheetBottomPadding, backgroundColor: theme.background }]}>
          <View accessibilityRole="header" style={styles.actionSheetHeader}>
            <Text style={[styles.modalTitle, styles.actionSheetTitle, { color: theme.text }]}>{t("tabs.more", lang)}</Text>
          </View>
          <ScrollView style={styles.actionSheetList} contentContainerStyle={styles.actionSheetListContent} showsVerticalScrollIndicator={false}>
            {chatActions.map((action) => <Pressable key={action.label} accessibilityRole="button" onPress={() => { setChatActionsOpen(false); action.onPress(); }} style={({ pressed }) => [styles.actionSheetItem, { borderBottomColor: theme.cardBorder, backgroundColor: pressed ? theme.backgroundTertiary : theme.background }]}>
              <Text style={[styles.actionText, { color: theme.text }]}>{action.label}</Text>
            </Pressable>)}
          </ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setChatActionsOpen(false)} style={[styles.modalButton, styles.actionSheetClose, { backgroundColor: theme.card }]}>
            <Text style={[styles.actionText, { color: theme.textSecondary }]}>{tr("cancel")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
    <Modal visible={createOpen || membersOpen} transparent animationType="slide" onRequestClose={() => { if (busy) return; setCreateOpen(false); setMembersOpen(false); }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalBackdrop}>
      <View style={[styles.modalBackdropContent, { backgroundColor: theme.overlay }]}>
        <View accessibilityViewIsModal style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={[styles.sheetHandle, { backgroundColor: theme.textTertiary }]} />
          <FlatList
            data={eligibleCandidates}
            keyExtractor={(item) => item.id}
            style={styles.candidateList}
            contentContainerStyle={styles.candidateListContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={<View>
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
              {error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
            </View>}
            renderItem={({ item }) => {
              const checked = selectedIds.includes(item.id);
              const disabled = !item.hasEncryptionKey;
              return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={`${item.name}${disabled ? `, ${tr("noKey")}` : ""}`} accessibilityHint={disabled ? tr("noKey") : undefined} disabled={disabled} onPress={() => toggleMember(item.id)} style={({ pressed }) => [styles.candidateRow, { backgroundColor: disabled ? theme.backgroundTertiary : theme.card, borderBottomColor: theme.cardBorder, opacity: pressed && !disabled ? 0.72 : 1 }]}>
                <View style={styles.candidateName}>
                  <Text style={[styles.body, { color: disabled ? theme.textTertiary : theme.text }]}>{item.name}</Text>
                  {disabled ? <Text style={[styles.candidateUnavailable, { color: theme.textTertiary }]}>{tr("noKey")}</Text> : null}
                </View>
                <View style={styles.memberCheckTarget}><Ionicons name={disabled ? "lock-closed" : checked ? "checkmark-circle" : "ellipse-outline"} size={24} color={disabled ? theme.textTertiary : checked ? theme.action : theme.textTertiary} /></View>
              </Pressable>;
            }}
          />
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
  webHeaderActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  nativeHeaderActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  actionText: { fontSize: 16, fontWeight: "600" },
  primaryButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 14 },
  primaryText: { fontSize: 16, fontWeight: "700" },
  groupList: { width: "100%", gap: 0, alignItems: "stretch" },
  groupCard: { width: "100%", maxWidth: 840, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 4, paddingVertical: 12, minHeight: 76, flexDirection: "row", alignItems: "center", gap: 12 },
  groupAvatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  groupRowText: { flex: 1, minWidth: 0, gap: 4 },
  groupTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  groupTitle: { fontSize: 17, fontWeight: "700" },
  groupTimestamp: { fontSize: 12, marginLeft: "auto" },
  groupPreview: { fontSize: 14, lineHeight: 19 },
  searchWrap: { width: "100%", maxWidth: 840, minHeight: 46, borderRadius: 13, borderWidth: 1, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  searchInput: { flex: 1, minHeight: 44, paddingVertical: 8, fontSize: 16 },
  searchEmpty: { minHeight: 120, justifyContent: "center", alignItems: "center" },
  emptyState: { width: "100%", maxWidth: 580, alignSelf: "center", marginTop: 48, padding: 24, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, gap: 10, alignItems: "flex-start" },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyCreateButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, paddingHorizontal: 16, marginTop: 8 },
  emptyTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  empty: { fontSize: 16, lineHeight: 24 },
  notice: { width: "100%", maxWidth: 840, alignSelf: "center", flexShrink: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  legacyBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 8, marginBottom: 8 },
  body: { fontSize: 16, lineHeight: 23 },
  secondaryButton: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
  memberButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 4 },
  error: { fontSize: 15, lineHeight: 21, marginVertical: 8 },
  errorRow: { alignItems: "flex-start" },
  retryButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  messages: { flexGrow: 1, justifyContent: "flex-end", gap: 8, paddingVertical: 12 },
  loadOlderButton: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  emptyMessages: { textAlign: "center", padding: 20, fontSize: 16, lineHeight: 24 },
  messageBubble: { maxWidth: "88%", borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 4 },
  author: { fontSize: 13, fontWeight: "600" },
  messageText: { fontSize: 16, lineHeight: 22 },
  timestamp: { fontSize: 12, alignSelf: "flex-end" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, textAlignVertical: "top" },
  composerInput: { borderRadius: 22, textAlignVertical: "center", minHeight: 46, paddingHorizontal: 16 },
  sendButton: { width: 46, height: 46, justifyContent: "center", alignItems: "center", borderRadius: 23 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end" },
  modalBackdropContent: { flex: 1, justifyContent: "flex-end" },
  modal: { flex: 1, minHeight: 0, width: "100%", maxWidth: 680, maxHeight: "92%", alignSelf: "center", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  sheetHandle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, opacity: 0.5, marginBottom: 14 },
  modalTitle: { fontSize: 22, fontWeight: "700", marginBottom: 12 },
  inputLabel: { fontSize: 14, fontWeight: "600", marginBottom: 6 },
  candidateList: { flex: 1, minHeight: 0, marginTop: 8 },
  candidateListContent: { flexGrow: 1, paddingBottom: 8 },
  emptyCandidatesState: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  emptyCandidates: { flex: 1, paddingVertical: 10, fontSize: 15, lineHeight: 22 },
  candidateRow: { minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6, paddingHorizontal: 4 },
  candidateName: { flex: 1, minWidth: 0, paddingRight: 8 },
  candidateUnavailable: { fontSize: 12, lineHeight: 16 },
  memberCheckTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  modalActions: { flexShrink: 0, flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 12 },
  modalButton: { minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 12, paddingHorizontal: 14 },
  actionSheet: { width: "100%", maxWidth: 520, maxHeight: "70%", alignSelf: "center", padding: 16, borderRadius: 22 },
  actionSheetHeader: { minHeight: 48, justifyContent: "center" },
  actionSheetTitle: { marginBottom: 0 },
  actionSheetList: { flex: 1, minHeight: 0 },
  actionSheetListContent: { paddingBottom: 4 },
  actionSheetItem: { minHeight: 52, justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  actionSheetClose: { marginTop: 12 },
});
