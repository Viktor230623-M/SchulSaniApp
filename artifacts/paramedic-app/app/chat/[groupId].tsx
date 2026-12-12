import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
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
import { ChatError, ChatIconAction, ChatPageHeader, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { createChatSendGuard } from "@/components/chat/chatSendGuard.mjs";
import { getChatReceiptStatus } from "@/components/chat/chatReceiptPresentation.mjs";
import { useChatGroup } from "@/components/chat/useChatGroup";
import { useStackPagePadding } from "@/hooks/useScreenInsets";
import type { ChatMessageItem, ChatReadReceipt } from "@/models";
import { confirmAction } from "@/lib/dialog";
import ApiService, { UnlockRequiredError } from "@/services/ApiService";
import { createChatRequestGuard } from "@/services/chatRequestGuard.mjs";
import { describeChatHistoryError } from "@/services/chatHistoryErrors.mjs";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function ChatThreadScreen() {
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = String(params.groupId ?? "");
  const { lang, theme, dark, canManage, tr } = useChatEnvironment();
  const { width, height } = useWindowDimensions();
  const compactWidth = width < 720;
  const compactHeight = height < 650;
  const pageMaxWidth = compactWidth ? undefined : Math.min(1200, width - 48);
  const bubbleMaxWidth: number | "88%" = compactWidth ? "88%" : Math.min(720, width * 0.72);
  const padding = useStackPagePadding();
  const insets = useSafeAreaInsets();
  const { group, loading: groupLoading, failed: groupFailed, reload: reloadGroup } = useChatGroup(groupId);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [unreadableCount, setUnreadableCount] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [readReceipts, setReadReceipts] = useState<Record<string, ChatReadReceipt["readers"]>>({});
  const [receiptLoadedIds, setReceiptLoadedIds] = useState<Record<string, true>>({});
  const [receiptMessage, setReceiptMessage] = useState<ChatMessageItem | null>(null);
  const acknowledgedIds = useRef(new Set<string>());
  const visibleIncomingIds = useRef(new Set<string>());
  const historyGuard = useRef(createChatRequestGuard());
  const sendGuard = useRef(createChatSendGuard());
  const activeGroupIdRef = useRef(groupId);
  const draftRef = useRef(draft);
  const sendAttemptIdRef = useRef<string | null>(null);
  const listRef = useRef<FlatList<ChatMessageItem>>(null);
  const scrollToEndRef = useRef(false);
  activeGroupIdRef.current = groupId;
  draftRef.current = draft;

  const nativeHeaderBase = useNativeTabHeaderOptions(group?.title ?? tr("title"), true);

  useEffect(() => {
    sendGuard.current.invalidate();
    sendAttemptIdRef.current = null;
    setDraft("");
    setMessages([]);
    setCursor(null);
    setSendError(null);
    setSendFailed(false);
    setSending(false);
    acknowledgedIds.current.clear();
    visibleIncomingIds.current.clear();
    setReadReceipts({});
    setReceiptLoadedIds({});
    setReceiptMessage(null);
  }, [groupId]);

  const loadMessages = useCallback(async (targetGroupId: string, quiet = false) => {
    const request = historyGuard.current.begin();
    if (!quiet) setHistoryLoading(true);
    setHistoryFailed(false);
    setHistoryError(null);
    setUnreadableCount(0);
    try {
      const history = await ApiService.getChatMessages(targetGroupId);
      if (!historyGuard.current.isCurrent(request) || activeGroupIdRef.current !== targetGroupId) return;
      scrollToEndRef.current = true;
      setMessages(history.messages);
      setCursor(history.nextCursor);
      setUnreadableCount(history.unreadableCount);
    } catch (cause) {
      if (!historyGuard.current.isCurrent(request) || activeGroupIdRef.current !== targetGroupId) return;
      setHistoryFailed(true);
      setHistoryError(cause instanceof UnlockRequiredError ? tr("locked") : describeChatHistoryError(cause, tr));
      if (!quiet) setMessages([]);
    } finally {
      if (historyGuard.current.isCurrent(request) && activeGroupIdRef.current === targetGroupId) {
        if (!quiet) setHistoryLoading(false);
        setRefreshing(false);
      }
    }
  }, [tr]);

  useFocusEffect(useCallback(() => {
    void loadMessages(groupId);
    return () => { historyGuard.current.invalidate(); };
  }, [groupId, loadMessages]));

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ item: ChatMessageItem; isViewable: boolean }> }) => {
    visibleIncomingIds.current = new Set(viewableItems.flatMap(({ item, isViewable }) => isViewable && !item.isMine && item.status === "visible" ? [item.id] : []));
    const visibleIds = viewableItems.flatMap(({ item, isViewable }) => {
      if (!isViewable || item.isMine || item.status !== "visible" || acknowledgedIds.current.has(item.id)) return [];
      acknowledgedIds.current.add(item.id);
      return [item.id];
    });
    if (visibleIds.length) void ApiService.markChatRead(activeGroupIdRef.current, visibleIds).catch(() => {
      visibleIds.forEach((id) => acknowledgedIds.current.delete(id));
    });
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60, minimumViewTime: 500 }).current;

  useFocusEffect(useCallback(() => {
    let disposed = false;
    const refreshReceipts = async () => {
      if (AppState.currentState !== "active") return;
      const retryIds = [...visibleIncomingIds.current].filter((id) => !acknowledgedIds.current.has(id));
      if (retryIds.length) {
        retryIds.forEach((id) => acknowledgedIds.current.add(id));
        try { await ApiService.markChatRead(groupId, retryIds); }
        catch { retryIds.forEach((id) => acknowledgedIds.current.delete(id)); }
      }
      const outgoing = messages.filter((message) => message.isMine && message.status === "visible").map((message) => message.id);
      for (let index = 0; index < outgoing.length; index += 50) {
        try {
          const batch = await ApiService.getChatReadReceipts(groupId, outgoing.slice(index, index + 50));
          if (!disposed && activeGroupIdRef.current === groupId) {
            setReadReceipts((current) => ({ ...current, ...Object.fromEntries(batch.map((item) => [item.messageId, item.readers])) }));
            setReceiptLoadedIds((current) => ({ ...current, ...Object.fromEntries(batch.map((item) => [item.messageId, true as const])) }));
          }
        } catch { /* Receipt metadata is optional; the conversation remains usable. */ }
      }
    };
    void refreshReceipts();
    const timer = setInterval(() => { void refreshReceipts(); }, 15_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [groupId, messages]));

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    await Promise.all([loadMessages(groupId, true), reloadGroup()]);
    setRefreshing(false);
  };

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    const targetGroupId = groupId;
    const request = historyGuard.current.begin();
    setLoadingOlder(true);
    setHistoryError(null);
    try {
      const history = await ApiService.getChatMessages(targetGroupId, cursor);
      if (!historyGuard.current.isCurrent(request) || activeGroupIdRef.current !== targetGroupId) return;
      setMessages((current) => [...history.messages, ...current]);
      setCursor(history.nextCursor);
      setUnreadableCount((current) => current + history.unreadableCount);
    } catch (cause) {
      if (historyGuard.current.isCurrent(request) && activeGroupIdRef.current === targetGroupId) setHistoryError(cause instanceof UnlockRequiredError ? tr("locked") : tr("error"));
    } finally {
      if (historyGuard.current.isCurrent(request) && activeGroupIdRef.current === targetGroupId) setLoadingOlder(false);
    }
  };

  const sendMessage = async () => {
    const content = draft.trim();
    if (!group || !content || sending || group.keyVersion < 1) return;
    const targetGroupId = group.id;
    const request = sendGuard.current.begin(targetGroupId);
    const clientMessageId = sendAttemptIdRef.current ?? Crypto.randomUUID();
    sendAttemptIdRef.current = clientMessageId;
    setSending(true);
    setSendFailed(false);
    setSendError(null);
    try {
      const message = await ApiService.sendChatMessage(targetGroupId, content, clientMessageId);
      if (!sendGuard.current.isCurrent(request, activeGroupIdRef.current) || message.groupId !== targetGroupId) return;
      scrollToEndRef.current = true;
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
      if (draftRef.current === content) {
        setDraft("");
        sendAttemptIdRef.current = null;
      }
    } catch (cause) {
      if (!sendGuard.current.isCurrent(request, activeGroupIdRef.current)) return;
      setSendError(cause instanceof UnlockRequiredError ? tr("locked") : cause instanceof Error ? cause.message : tr("error"));
      setSendFailed(true);
    } finally {
      if (sendGuard.current.isCurrent(request, activeGroupIdRef.current)) setSending(false);
    }
  };

  const backToIndex = () => router.canGoBack() ? router.back() : router.replace("/(tabs)/chat");
  const openDetails = () => router.push(`/chat/${encodeURIComponent(groupId)}/details` as Href);
  const detailsAction = <ChatIconAction icon="information-circle-outline" label={tr("groupDetails")} onPress={openDetails} theme={theme} />;
  const nativeHeaderOptions = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeaderBase,
    headerBackVisible: false,
    headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={backToIndex} accessibilityLabel={tr("conversationList")} />,
    headerRight: () => <View style={styles.nativeActions}>
      <HeaderIconButton icon="information-circle-outline" onPress={openDetails} accessibilityLabel={tr("groupDetails")} />
      <HeaderIconButton icon="settings-outline" onPress={() => router.push("/settings")} accessibilityLabel={tr("settings")} />
    </View>,
  };
  const nativeMissingHeaderOptions = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeaderBase,
    title: tr("title"),
    headerBackVisible: false,
    headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={backToIndex} accessibilityLabel={tr("conversationList")} />,
    headerRight: () => <HeaderIconButton icon="settings-outline" onPress={() => router.push("/settings")} accessibilityLabel={tr("settings")} />,
  };

  const messagesForList = useMemo(() => messages, [messages]);
  const locale = lang === "de" ? "de-DE" : "en-GB";
  const activeReceiptReaders = receiptMessage ? readReceipts[receiptMessage.id] ?? [] : [];
  const receiptSentAt = receiptMessage ? new Date(receiptMessage.createdAt) : null;

  if (!groupLoading && !group) {
    return <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={nativeMissingHeaderOptions} />
      <View style={[styles.page, padding, { maxWidth: pageMaxWidth, gap: compactHeight ? 6 : 10 }]}>
        <ChatPageHeader title={tr("title")} onBack={backToIndex} theme={theme} lang={lang} dark={dark} />
        <ChatError message={groupFailed ? tr("error") : tr("groupNotFound")} theme={theme} onRetry={groupFailed ? () => void reloadGroup() : undefined} retryLabel={tr("retryLoad")} />
      </View>
    </View>;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ ...nativeHeaderOptions, title: group?.title ?? tr("title") }} />
      <View style={[styles.page, padding, { maxWidth: pageMaxWidth, gap: compactHeight ? 6 : 10 }]}>
        <ChatPageHeader
          title={group?.title ?? tr("title")}
          subtitle={group ? <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{tr(group.memberCount === 1 ? "memberCountOne" : "memberCountOther").replace("{count}", String(group.memberCount))}</Text> : undefined}
          onBack={backToIndex}
          actions={detailsAction}
          theme={theme}
          lang={lang}
          dark={dark}
        />
        {historyError || unreadableCount > 0 || groupFailed ? <ChatError message={historyError ?? (unreadableCount > 0 ? tr(unreadableCount === 1 ? "historyIntegrityWarningOne" : "historyIntegrityWarningOther").replace("{count}", String(unreadableCount)) : tr("error"))} theme={theme} onRetry={() => void refresh()} retryLabel={tr("retryLoad")} /> : null}
        {groupLoading || !group ? <View style={styles.loading}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : (
          <KeyboardAvoidingView style={styles.keyboardArea} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top + 52}>
            <ChatSurface theme={theme} padded={false} style={[styles.chatPanel, { borderRadius: compactWidth ? 24 : 30 }]}>
              <View style={[styles.securityLine, { borderBottomColor: theme.cardBorder, minHeight: compactHeight ? 40 : 44 }]}>
                <View style={[styles.securityIcon, { backgroundColor: group.keyVersion > 0 ? theme.tintLight : theme.backgroundTertiary }]}><Ionicons name={group.keyVersion > 0 ? "lock-closed" : "lock-open-outline"} size={14} color={group.keyVersion > 0 ? theme.action : theme.textSecondary} /></View>
                <Text style={[styles.securityText, { color: theme.textSecondary }]}>{group.keyVersion > 0 ? tr("encryptedState") : tr("notEncryptedState")}</Text>
              </View>
              {canManage && group.conversationType !== "direct" && group.memberCount === 1 ? <View style={[styles.soloBanner, { backgroundColor: theme.tintLight }]}>
                <Text style={[styles.soloBannerText, { color: theme.text }]}>{tr("soloGroupTitle")}</Text>
                <Pressable accessibilityRole="button" onPress={() => router.push(`/chat/${encodeURIComponent(groupId)}/members` as Href)} style={styles.soloBannerAction}>
                  <Text style={[styles.soloBannerActionText, { color: theme.action }]}>{tr("selectMembers")}</Text>
                </Pressable>
              </View> : null}
              {group.keyVersion === 0 && !canManage ? <View style={[styles.encryptionHelp, { backgroundColor: theme.backgroundSecondary }]}>
                <Ionicons accessible={false} name="information-circle-outline" size={18} color={theme.textSecondary} />
                <Text style={[styles.encryptionHelpText, { color: theme.textSecondary }]}>{tr("encryptionNeedsManager")}</Text>
              </View> : null}
              {historyLoading ? <View style={styles.loading}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : (
                <FlatList
                  ref={listRef}
                  data={messagesForList}
                  keyExtractor={(item) => item.id}
                  style={[styles.messageList, { backgroundColor: theme.backgroundSecondary }]}
                  contentContainerStyle={[styles.messageContent, { paddingHorizontal: compactWidth ? 12 : 24, paddingTop: compactHeight ? 10 : 18, paddingBottom: compactHeight ? 12 : 24 }]}
                  maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
                  onContentSizeChange={() => {
                    if (scrollToEndRef.current) {
                      scrollToEndRef.current = false;
                      listRef.current?.scrollToEnd({ animated: false });
                    }
                  }}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  onViewableItemsChanged={onViewableItemsChanged}
                  viewabilityConfig={viewabilityConfig}
                  refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={theme.action} />}
                  ListHeaderComponent={cursor ? <Pressable accessibilityRole="button" accessibilityState={{ disabled: loadingOlder }} disabled={loadingOlder} onPress={() => void loadOlder()} style={styles.loadOlder}>
                    {loadingOlder ? <ActivityIndicator size="small" color={theme.action} /> : <Text style={[styles.loadOlderText, { color: theme.action }]}>{tr("loadOlder")}</Text>}
                  </Pressable> : undefined}
                  ListEmptyComponent={!historyFailed && unreadableCount === 0 ? <View style={styles.emptyMessages}>
                    <Text style={[styles.emptyTitle, { color: theme.text }]}>{tr("noMessages")}</Text>
                    <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>{tr(group.keyVersion > 0 ? "firstMessageHint" : "firstMessageHintUnencrypted")}</Text>
                  </View> : undefined}
                  renderItem={({ item, index }) => {
                    const previous = messagesForList[index - 1];
                    const dayKey = new Date(item.createdAt).toDateString();
                    const needsDay = !previous || new Date(previous.createdAt).toDateString() !== dayKey;
                    const receiptStatus = item.isMine
                      ? getChatReceiptStatus(
                          readReceipts[item.id]?.length ?? 0,
                          Math.max(1, (group.members?.length ?? group.memberCount) - 1),
                          tr,
                        )
                      : null;
                    const timestamp = new Date(item.createdAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
                    const bubbleStyle = [styles.messageBubble, { maxWidth: bubbleMaxWidth }, item.isMine ? styles.outgoingBubble : styles.incomingBubble, {
                      backgroundColor: item.isMine ? theme.actionFill : theme.card,
                      borderColor: item.isMine ? theme.actionFill : theme.cardBorder,
                    }];
                    const bubbleContent = <>
                      {!item.isMine ? <Text style={[styles.author, { color: theme.action }]}>{item.authorName ?? ""}</Text> : null}
                      <Text accessibilityLabel={item.isMine ? `${tr("you")}: ${item.content}` : item.content} style={[styles.messageText, { color: item.isMine ? theme.onAction : theme.text }]}>{item.content}</Text>
                      <View style={styles.messageMeta}>
                        <Text style={[styles.timestamp, { color: item.isMine ? theme.onAction : theme.textTertiary }]}>{timestamp}</Text>
                        {receiptStatus ? <Text style={[styles.receiptLabel, { color: receiptStatus.fullyRead ? "#075178" : theme.onAction }]}>{receiptStatus.label ?? receiptStatus.glyph}</Text> : null}
                      </View>
                    </>;
                    return <View style={styles.messageItem}>
                      {needsDay ? <View style={[styles.dayPill, { backgroundColor: theme.backgroundSecondary }]}>
                        <Text style={[styles.dayText, { color: theme.textSecondary }]}>{chatDayLabel(item.createdAt, locale, tr)}</Text>
                      </View> : null}
                      {receiptStatus ? <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${tr("you")}: ${item.content}, ${timestamp}, ${receiptStatus.accessibilityLabel}`}
                        accessibilityHint={tr("receiptStatusHint")}
                        onPress={() => setReceiptMessage(item)}
                        style={bubbleStyle}
                      >{bubbleContent}</Pressable> : <View style={bubbleStyle}>{bubbleContent}</View>}
                    </View>;
                  }}
                />
              )}
              {sendError ? <View style={styles.sendErrorRow}>
                <Text accessibilityRole="alert" style={[styles.sendErrorText, { color: theme.danger }]}>{sendError}</Text>
                {sendFailed ? <Pressable accessibilityRole="button" onPress={() => void sendMessage()} style={styles.retrySend}>
                  <Text style={[styles.retryText, { color: theme.action }]}>{tr("retrySend")}</Text>
                </Pressable> : null}
              </View> : null}
              <View style={[styles.composerRegion, { backgroundColor: theme.background, paddingHorizontal: compactWidth ? 10 : 20, paddingTop: compactHeight ? 6 : 10, paddingBottom: compactHeight ? 6 : 12 }]}>
                <View style={[styles.composer, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder }]}>
                  <TextInput
                    value={draft}
                    onChangeText={(value) => {
                      setDraft(value);
                      draftRef.current = value;
                      setSendFailed(false);
                      setSendError(null);
                      if (!sending) sendAttemptIdRef.current = null;
                    }}
                    editable={group.keyVersion > 0 && !sending}
                    placeholder={tr("message")}
                    placeholderTextColor={theme.textTertiary}
                    accessibilityLabel={tr("message")}
                    multiline
                    maxLength={2000}
                    returnKeyType="default"
                    style={[styles.input, { color: theme.text }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={sending ? tr("sending") : sendFailed ? tr("retrySend") : tr("send")}
                    accessibilityHint={tr("sendHint")}
                    accessibilityState={{ disabled: !draft.trim() || sending || group.keyVersion < 1, busy: sending }}
                    disabled={!draft.trim() || sending || group.keyVersion < 1}
                    onPress={() => void sendMessage()}
                    style={({ pressed }) => [styles.sendButton, { backgroundColor: !draft.trim() || sending || group.keyVersion < 1 ? theme.backgroundTertiary : theme.actionFill }, pressed ? styles.pressed : null]}
                  >
                    {sending ? <ActivityIndicator accessibilityLabel={tr("sending")} size="small" color={theme.onAction} /> : <Ionicons accessible={false} name={sendFailed ? "refresh" : "arrow-up"} size={21} color={!draft.trim() || group.keyVersion < 1 ? theme.textTertiary : theme.onAction} />}
                  </Pressable>
                </View>
              </View>
            </ChatSurface>
          </KeyboardAvoidingView>
        )}
      </View>
      <Modal visible={receiptMessage !== null} transparent animationType="fade" onRequestClose={() => setReceiptMessage(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setReceiptMessage(null)}>
          <Pressable accessible={false} accessibilityViewIsModal onPress={(event) => event.stopPropagation()} style={[styles.receiptSheet, { backgroundColor: theme.card, borderColor: theme.cardBorder, maxHeight: Math.max(160, height - insets.top - insets.bottom - 24) }]}>
            <Text accessibilityRole="header" style={[styles.receiptTitle, { color: theme.text }]}>{tr("receiptDetails")}</Text>
            {receiptSentAt ? <View style={[styles.sentReceiptRow, { borderBottomColor: theme.cardBorder }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[styles.receiptSectionTitle, { color: theme.text }]}>{tr("sent")}</Text>
                <Text style={[styles.readerTime, { color: theme.textSecondary }]}>{receiptSentAt.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</Text>
              </View>
              <Text style={[styles.receiptLabel, { color: theme.action }]}>✓</Text>
            </View> : null}
            <Text style={[styles.receiptSectionTitle, { color: theme.text }]}>{tr("receiptReadBy")}</Text>
            {activeReceiptReaders.length > 0 ? <ScrollView style={styles.readerList} contentContainerStyle={styles.readerListContent}>
              {activeReceiptReaders.map((reader) => <View key={reader.userId} style={styles.readerRow}>
                <Text style={[styles.readerName, { color: theme.text }]}>{reader.name}</Text>
                <Text style={[styles.readerTime, styles.readerTimeRight, { color: theme.textSecondary }]}>{new Date(reader.readAt).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</Text>
              </View>)}
            </ScrollView> : null}
            {activeReceiptReaders.length === 0 ? <Text style={[styles.receiptEmpty, { color: theme.textSecondary }]}>{receiptMessage && receiptLoadedIds[receiptMessage.id] ? tr("receiptNoReads") : tr("receiptChecking")}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => setReceiptMessage(null)} style={styles.dismissReceipt}><Text style={{ color: theme.action, fontWeight: "700" }}>{tr("close")}</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function chatDayLabel(value: string, locale: string, tr: (key: string) => string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return tr("messageToday");
  if (date.toDateString() === yesterday.toDateString()) return tr("messageYesterday");
  return date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  page: { flex: 1, width: "100%", alignSelf: "center", gap: 10 },
  nativeActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  loading: { minHeight: 84, flex: 1, alignItems: "center", justifyContent: "center" },
  keyboardArea: { flex: 1, minHeight: 0 },
  chatPanel: { flex: 1, minHeight: 0, borderRadius: 28 },
  securityLine: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  securityIcon: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  securityText: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  soloBanner: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 2 },
  soloBannerText: { flex: 1, minWidth: 120, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  soloBannerAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  soloBannerActionText: { fontSize: 13, lineHeight: 18, fontWeight: "700" },
  encryptionHelp: { flexDirection: "row", alignItems: "flex-start", gap: 9, marginHorizontal: 14, marginTop: 12, padding: 12, borderRadius: 16 },
  encryptionHelpText: { flex: 1, fontSize: 14, lineHeight: 20 },
  messageList: { flex: 1, minHeight: 0 },
  messageContent: { flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24, gap: 10 },
  loadOlder: { minHeight: 44, alignSelf: "center", justifyContent: "center", alignItems: "center", paddingHorizontal: 16, marginBottom: 8 },
  loadOlderText: { fontSize: 14, fontWeight: "600" },
  emptyMessages: { minHeight: 180, justifyContent: "center", alignItems: "center", gap: 10, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, lineHeight: 24, fontWeight: "700", textAlign: "center" },
  emptyHint: { fontSize: 14, lineHeight: 21, textAlign: "center" },
  messageItem: { alignItems: "stretch", gap: 8 },
  dayPill: { alignSelf: "center", minHeight: 30, justifyContent: "center", paddingHorizontal: 13, borderRadius: 15, marginVertical: 4 },
  dayText: { fontSize: 12, lineHeight: 16, fontWeight: "600" },
  messageBubble: { minWidth: 88, borderRadius: 23, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  incomingBubble: { alignSelf: "flex-start", borderBottomLeftRadius: 8 },
  outgoingBubble: { alignSelf: "flex-end", borderBottomRightRadius: 8 },
  author: { fontSize: 12, lineHeight: 17, fontWeight: "700" },
  messageText: { fontSize: 16, lineHeight: 23 },
  timestamp: { alignSelf: "flex-end", fontSize: 11, lineHeight: 15, fontVariant: ["tabular-nums"] },
  messageMeta: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 6 },
  receiptLabel: { fontSize: 11, lineHeight: 15, fontWeight: "700" },
  sentReceiptRow: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  receiptSectionTitle: { fontSize: 14, lineHeight: 19, fontWeight: "700" },
  receiptEmpty: { minHeight: 38, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.42)", padding: 12 },
  receiptSheet: { width: "100%", maxWidth: 540, alignSelf: "center", borderWidth: StyleSheet.hairlineWidth, borderRadius: 28, padding: 20, gap: 14, marginBottom: 12 },
  receiptTitle: { fontSize: 19, fontWeight: "700" },
  readerList: { flexShrink: 1 },
  readerListContent: { gap: 8 },
  readerRow: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  readerName: { flex: 1, fontSize: 15, fontWeight: "600" },
  readerTime: { fontSize: 13, fontVariant: ["tabular-nums"] },
  readerTimeRight: { flexShrink: 1, textAlign: "right" },
  dismissReceipt: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  sendErrorRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 6 },
  sendErrorText: { flex: 1, fontSize: 13, lineHeight: 18 },
  retrySend: { minHeight: 40, justifyContent: "center", paddingHorizontal: 6 },
  retryText: { fontSize: 13, fontWeight: "700" },
  composerRegion: { flexShrink: 0, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
  composer: { minHeight: 54, flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 5, borderWidth: StyleSheet.hairlineWidth, borderRadius: 29 },
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, lineHeight: 21, textAlignVertical: "center" },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.78, transform: [{ scale: 0.96 }] },
});
