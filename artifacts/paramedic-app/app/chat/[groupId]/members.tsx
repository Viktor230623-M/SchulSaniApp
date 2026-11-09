import { router, Stack, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ChatCandidateRow, ChatError, ChatPageHeader, ChatPrimaryAction, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useChatGroup } from "@/components/chat/useChatGroup";
import { useStackPagePadding } from "@/hooks/useScreenInsets";
import type { ChatMemberCandidate } from "@/models";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function ChatGroupMembersScreen() {
  const params = useLocalSearchParams<{ groupId: string }>();
  const groupId = String(params.groupId ?? "");
  const { lang, theme, dark, canManage, tr } = useChatEnvironment();
  const userId = useAppStore((state) => state.user?.id);
  const padding = useStackPagePadding();
  const { group, loading: groupLoading, failed: groupFailed, reload: reloadGroup } = useChatGroup(groupId);
  const [candidates, setCandidates] = useState<ChatMemberCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nativeHeaderBase = useNativeTabHeaderOptions(tr("members"), true);

  useEffect(() => {
    if (!canManage) router.replace(`/chat/${encodeURIComponent(groupId)}` as Href);
  }, [canManage, groupId]);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await ApiService.getChatCandidates();
      setCandidates(items.filter((item) => item.id !== userId));
      const groups = await ApiService.getChatGroups();
      const active = groups.find((item) => item.id === groupId);
      setSelectedIds(active?.members.map((member) => member.userId) ?? []);
    } catch {
      setError(tr("error"));
    } finally {
      setLoading(false);
    }
  }, [groupId, tr, userId]);

  useFocusEffect(useCallback(() => {
    if (canManage) void loadCandidates();
  }, [canManage, loadCandidates]));

  const retainedIds = useMemo(() => new Set(group?.members.map((member) => member.userId) ?? []), [group]);
  const originalIds = useMemo(() => group?.members.map((member) => member.userId) ?? [], [group]);
  const hasChanges = selectedIds.length !== originalIds.length || selectedIds.some((id) => !originalIds.includes(id));
  const toggleCandidate = (candidateId: string) => {
    setSelectedIds((current) => current.includes(candidateId)
      ? current.filter((id) => id !== candidateId)
      : [...current, candidateId]);
  };

  const backToDetails = () => router.canGoBack() ? router.back() : router.replace(`/chat/${encodeURIComponent(groupId)}/details` as Href);
  const nativeHeaderOptions = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeaderBase,
    headerBackVisible: false,
    headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={backToDetails} accessibilityLabel={tr("backToDetails")} />,
    headerRight: () => <HeaderIconButton icon="settings-outline" testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={tr("settings")} />,
  };

  const save = async () => {
    if (!canManage || !group || saving || !hasChanges) return;
    setSaving(true);
    setError(null);
    try {
      await ApiService.rotateChatGroupMembers(group.id, selectedIds);
      await reloadGroup();
      backToDetails();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setSaving(false);
    }
  };

  if (!canManage) return <View style={[styles.container, { backgroundColor: theme.background }]} />;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ ...nativeHeaderOptions, title: tr("members") }} />
      {groupLoading ? <View style={[styles.loading, { paddingTop: padding.paddingTop }]}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : !group ? <View style={[styles.content, padding]}>
        <ChatPageHeader title={tr("members")} onBack={backToDetails} theme={theme} lang={lang} dark={dark} />
        <ChatError message={groupFailed ? tr("error") : tr("groupNotFound")} theme={theme} onRetry={groupFailed ? () => void reloadGroup() : undefined} retryLabel={tr("retryLoad")} />
      </View> : (
        <FlatList
          data={candidates}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, padding]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={<View style={styles.content}>
            <ChatPageHeader title={tr("members")} subtitle={<Text style={[styles.subtitle, { color: theme.textSecondary }]}>{group.title}</Text>} onBack={backToDetails} theme={theme} lang={lang} dark={dark} />
            <ChatSurface theme={theme} style={styles.notice}>
              <Text style={[styles.noticeText, { color: theme.textSecondary }]}>{tr("membersHistoryNotice")}</Text>
            </ChatSurface>
            <View style={styles.sectionHeading}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{tr("membersSubtitle")}</Text>
              <Text style={[styles.count, { color: theme.textSecondary }]}>{selectedIds.length}</Text>
            </View>
            {error ? <ChatError message={error} theme={theme} onRetry={() => void loadCandidates()} retryLabel={tr("retryLoad")} /> : null}
            {loading ? <View style={styles.loadingInline}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : null}
            {!loading && !error && candidates.length === 0 ? <ChatSurface theme={theme} style={styles.empty}>
              <Text style={[styles.noticeText, { color: theme.textSecondary }]}>{tr("noCandidates")}</Text>
            </ChatSurface> : null}
          </View>}
          renderItem={({ item }) => <View style={styles.rowContainer}><ChatCandidateRow candidate={item} selected={selectedIds.includes(item.id)} retained={retainedIds.has(item.id)} onPress={() => toggleCandidate(item.id)} theme={theme} tr={tr} /></View>}
          ItemSeparatorComponent={() => <View style={styles.rowGap} />}
          ListFooterComponent={<View style={styles.footer}>
            <Pressable accessibilityRole="button" onPress={backToDetails} style={[styles.cancelButton, { backgroundColor: theme.backgroundSecondary }]}>
              <Text style={[styles.cancelText, { color: theme.textSecondary }]}>{tr("cancel")}</Text>
            </Pressable>
            <ChatPrimaryAction label={tr("save")} onPress={() => void save()} theme={theme} disabled={!hasChanges || loading || !!error} loading={saving} />
          </View>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingInline: { minHeight: 68, alignItems: "center", justifyContent: "center" },
  list: { flexGrow: 1, alignItems: "stretch", gap: 8 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 14, marginBottom: 4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  notice: { padding: 16, borderRadius: 22 },
  noticeText: { fontSize: 14, lineHeight: 21 },
  sectionHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: "700" },
  count: { fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums"] },
  empty: { padding: 16, borderRadius: 22 },
  rowContainer: { width: "100%", maxWidth: 760, alignSelf: "center" },
  rowGap: { height: 8 },
  footer: { width: "100%", maxWidth: 760, alignSelf: "center", flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 10, paddingVertical: 12 },
  cancelButton: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 24, paddingHorizontal: 18 },
  cancelText: { fontSize: 15, fontWeight: "600" },
});
