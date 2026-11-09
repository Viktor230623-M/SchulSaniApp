import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ManagementHeaderButton } from "@/components/ManagementHeaderButton";
import { ChatError, ChatIcon, ChatPageHeader, ChatPrimaryAction, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import type { ChatGroupItem } from "@/models";
import ApiService from "@/services/ApiService";

export default function ChatIndexScreen() {
  const { lang, theme, dark, canManage, canSeeAdmin, tr } = useChatEnvironment();
  const { width } = useWindowDimensions();
  const responsiveMaxWidth = width < 720 ? undefined : Math.min(1100, width - 48);
  const contentPadding = useTabListPadding();
  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "direct" | "groups">("all");
  const nativeHeaderBase = useNativeTabHeaderOptions(tr("title"));

  const loadGroups = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    setFailed(false);
    try {
      setGroups(await ApiService.getChatGroups());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void loadGroups();
  }, [loadGroups]));

  const visibleGroups = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase(lang);
    const ordered = [...groups].sort((left, right) => {
      const leftTime = Date.parse(left.lastMessageAt ?? left.updatedAt ?? left.createdAt) || 0;
      const rightTime = Date.parse(right.lastMessageAt ?? right.updatedAt ?? right.createdAt) || 0;
      return rightTime - leftTime;
    });
    return ordered.filter((group) => {
      if (filter === "unread" && (group.unreadCount ?? 0) < 1) return false;
      if (filter === "direct" && group.conversationType !== "direct") return false;
      if (filter === "groups" && group.conversationType === "direct") return false;
      return !normalized || group.title.toLocaleLowerCase(lang).includes(normalized);
    });
  }, [filter, groups, lang, query]);

  const openCreate = () => router.push("/(tabs)/chat/create");
  const openPrivate = () => router.push("/(tabs)/chat/new");
  const nativeHeader = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeaderBase,
    title: tr("title"),
    ...(canSeeAdmin ? { headerLeft: () => <ManagementHeaderButton /> } : {}),
    headerRight: () => <View style={styles.nativeHeaderActions}>
      <HeaderIconButton icon="add" tone="accent" onPress={openPrivate} accessibilityLabel={tr("newConversation")} />
      <HeaderIconButton icon="settings-outline" testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={tr("settings")} />
    </View>,
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={nativeHeader} />
      <FlatList
        data={visibleGroups}
        keyExtractor={(group) => group.id}
        contentContainerStyle={[styles.list, contentPadding]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => { void loadGroups(true); }} tintColor={theme.action} />}
        ListHeaderComponent={
          <View style={[styles.headerContent, { maxWidth: responsiveMaxWidth }]}>
            <ChatPageHeader
              title={tr("title")}
              subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{tr("intro")}</Text>}
              theme={theme}
              lang={lang}
              dark={dark}
              actions={<ChatPrimaryAction label={tr("newConversation")} icon="add" onPress={openPrivate} theme={theme} />}
            />
            {canManage ? <ChatPrimaryAction label={tr("create")} icon="people" onPress={openCreate} theme={theme} outlined /> : null}
            <ChatSurface style={styles.retentionNotice} theme={theme}>
              <View style={styles.noticeRow}>
                <View style={[styles.noticeIcon, { backgroundColor: theme.tintLight }]}>
                  <Ionicons name="lock-closed-outline" size={16} color={theme.action} />
                </View>
                <Text style={[styles.noticeText, { color: theme.textSecondary }]}>{tr("retentionNotice")}</Text>
              </View>
            </ChatSurface>
            {groups.length > 0 ? <View style={[styles.searchWrap, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder }]}>
              <Ionicons accessible={false} name="search" size={19} color={theme.textTertiary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={tr("search")}
                placeholderTextColor={theme.textTertiary}
                accessibilityLabel={tr("search")}
                returnKeyType="search"
                clearButtonMode="while-editing"
                style={[styles.searchInput, { color: theme.text }]}
              />
            </View> : null}
            <View style={styles.filters} accessibilityRole="tablist">
              {(["all", "unread", "direct", "groups"] as const).map((value) => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)} style={[styles.filter, { backgroundColor: filter === value ? theme.tintLight : theme.card, borderColor: theme.cardBorder }]}>
                <Text style={[styles.filterText, { color: filter === value ? theme.action : theme.textSecondary }]}>{tr(`filter_${value}`)}</Text>
              </Pressable>)}
            </View>
            {loading ? <View style={styles.loadingRow}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : null}
            {failed ? <ChatError message={tr("error")} theme={theme} onRetry={() => { void loadGroups(); }} retryLabel={tr("retryLoad")} /> : null}
            {!loading && !failed && (query.trim() || filter !== "all") && visibleGroups.length === 0 ? <View style={styles.emptySearch}>
              <Text style={[styles.emptySearchText, { color: theme.textSecondary }]}>{tr(query.trim() ? "noSearchResults" : "noFilteredResults")}</Text>
            </View> : null}
            {!loading && !failed && groups.length === 0 ? <ChatSurface style={styles.emptyState} theme={theme}>
              <ChatIcon icon="chatbubbles-outline" theme={theme} size={26} />
              <Text accessibilityRole="header" style={[styles.emptyTitle, { color: theme.text }]}>{tr("emptyTitle")}</Text>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>{tr(canManage ? "emptyManager" : "empty")}</Text>
              {canManage ? <ChatPrimaryAction label={tr("create")} icon="add" onPress={openCreate} theme={theme} outlined /> : null}
            </ChatSurface> : null}
          </View>
        }
        renderItem={({ item }) => <ConversationRow group={item} maxWidth={responsiveMaxWidth} onPress={() => router.push(`/chat/${encodeURIComponent(item.id)}`)} theme={theme} lang={lang} tr={tr} />}
        ItemSeparatorComponent={() => <View style={styles.rowGap} />}
      />
    </View>
  );
}

function ConversationRow({ group, maxWidth, onPress, theme, lang, tr }: {
  group: ChatGroupItem;
  maxWidth?: number;
  onPress: () => void;
  theme: ReturnType<typeof useChatEnvironment>["theme"];
  lang: ReturnType<typeof useChatEnvironment>["lang"];
  tr: (key: string) => string;
}) {
  const preview = group.lastMessagePreview || tr(group.memberCount === 1 ? "memberCountOne" : "memberCountOther").replace("{count}", String(group.memberCount));
  const previewText = group.lastMessagePreview && group.lastMessageIsMine
    ? `${tr("lastMessageYou")}: ${preview}`
    : group.lastMessagePreview && group.lastMessageAuthorName
      ? `${group.lastMessageAuthorName}: ${preview}`
      : preview;
  const timestampValue = group.lastMessageAt ?? group.updatedAt;
  const timestamp = timestampValue ? new Date(timestampValue) : null;
  const locale = lang === "de" ? "de-DE" : "en-GB";
  const timestampLabel = timestamp && !Number.isNaN(timestamp.getTime())
    ? timestamp.toDateString() === new Date().toDateString()
      ? timestamp.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
      : timestamp.toLocaleDateString(locale, { day: "2-digit", month: "short" })
    : "";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.title}, ${previewText}${timestampLabel ? `, ${timestampLabel}` : ""}${group.keyVersion > 0 ? `, ${tr("secure")}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.conversationCard, { backgroundColor: theme.card, borderColor: theme.cardBorder, maxWidth }, pressed ? styles.pressed : null]}
    >
      <View style={[styles.avatar, { backgroundColor: theme.tintLight }]}><Text style={[styles.avatarText, { color: theme.action }]}>{group.title.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</Text></View>
      <View style={styles.conversationCopy}>
        <View style={styles.conversationTitleRow}>
          <Text numberOfLines={1} style={[styles.conversationTitle, { color: theme.text }]}>{group.title}</Text>
          <Text style={[styles.timestamp, { color: theme.textTertiary }]}>{timestampLabel}</Text>
        </View>
        <View style={styles.previewRow}>
          <Text numberOfLines={1} style={[styles.preview, { color: group.lastMessagePreview ? theme.textSecondary : theme.textTertiary }]}>{previewText}</Text>
          {group.keyVersion > 0 ? <Ionicons accessible={false} name="lock-closed" size={13} color={theme.action} /> : null}
          {group.isMuted ? <Ionicons accessible={false} name="notifications-off-outline" size={15} color={theme.textTertiary} /> : null}
        </View>
      </View>
      {(group.unreadCount ?? 0) > 0 ? <View style={[styles.unreadBadge, { backgroundColor: theme.actionFill }]}><Text style={[styles.unreadCount, { color: theme.onAction }]}>{group.unreadCount}</Text></View> : null}
      <Ionicons accessible={false} name="chevron-forward" size={17} color={theme.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { flexGrow: 1, gap: 10, alignItems: "stretch" },
  headerContent: { width: "100%", alignSelf: "center", gap: 14, marginBottom: 2 },
  nativeHeaderActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  retentionNotice: { width: "100%", maxWidth: 920, alignSelf: "stretch", borderRadius: 22, padding: 14 },
  noticeRow: { width: "100%", alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10 },
  noticeIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  noticeText: { flex: 1, flexShrink: 1, minWidth: 0, fontSize: 13, lineHeight: 19 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 2 },
  filter: { minHeight: 38, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, paddingHorizontal: 14, justifyContent: "center" },
  filterText: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 15, fontWeight: "700" },
  unreadBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  unreadCount: { fontSize: 11, fontWeight: "700" },
  searchWrap: { width: "100%", minHeight: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  searchInput: { flex: 1, minHeight: 48, paddingVertical: 10, fontSize: 16 },
  loadingRow: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  emptySearch: { minHeight: 120, alignItems: "center", justifyContent: "center" },
  emptySearchText: { fontSize: 16, lineHeight: 24 },
  emptyState: { width: "100%", maxWidth: 600, alignSelf: "center", marginTop: 20, padding: 24, borderRadius: 28, gap: 14 },
  emptyTitle: { fontSize: 20, lineHeight: 26, fontWeight: "700" },
  emptyText: { fontSize: 16, lineHeight: 24 },
  conversationCard: { width: "100%", alignSelf: "center", minHeight: 88, borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, padding: 14, flexDirection: "row", alignItems: "center", gap: 14 },
  conversationCopy: { flex: 1, minWidth: 0, gap: 5 },
  conversationTitleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  conversationTitle: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 23, fontWeight: "700" },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  preview: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20 },
  timestamp: { fontSize: 12, lineHeight: 17, fontVariant: ["tabular-nums"] },
  rowGap: { height: 2 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
});
