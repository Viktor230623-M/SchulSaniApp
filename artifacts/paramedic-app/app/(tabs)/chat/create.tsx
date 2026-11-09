import { router, Stack, useFocusEffect, type Href } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ChatCandidateRow, ChatError, ChatPageHeader, ChatPrimaryAction, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import type { ChatMemberCandidate } from "@/models";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function ChatCreateScreen() {
  const { lang, theme, dark, canManage, tr } = useChatEnvironment();
  const userId = useAppStore((state) => state.user?.id);
  const padding = useTabListPadding();
  const [candidates, setCandidates] = useState<ChatMemberCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nativeHeaderBase = useNativeTabHeaderOptions(tr("createTitle"));

  useEffect(() => {
    if (!canManage) router.replace("/(tabs)/chat");
  }, [canManage]);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await ApiService.getChatCandidates();
      setCandidates(items.filter((item) => item.id !== userId));
    } catch {
      setError(tr("error"));
    } finally {
      setLoading(false);
    }
  }, [tr, userId]);

  useFocusEffect(useCallback(() => {
    if (canManage) void loadCandidates();
  }, [canManage, loadCandidates]));

  const toggleCandidate = (candidateId: string) => {
    setSelectedIds((current) => current.includes(candidateId)
      ? current.filter((id) => id !== candidateId)
      : [...current, candidateId]);
  };

  const create = async () => {
    const cleanTitle = title.trim();
    if (!canManage || !cleanTitle || saving) return;
    setSaving(true);
    setError(null);
    try {
      const group = await ApiService.createChatGroup(cleanTitle, selectedIds);
      router.replace(`/chat/${encodeURIComponent(group.id)}` as Href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("error"));
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => router.canGoBack() ? router.back() : router.replace("/(tabs)/chat");
  const headerOptions = Platform.OS === "web"
    ? { headerShown: false }
    : {
      ...nativeHeaderBase,
      headerBackVisible: false,
      headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={goBack} accessibilityLabel={tr("conversationList")} />,
    };

  if (!canManage) return <View style={[styles.container, { backgroundColor: theme.background }]} />;

  return (
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={padding.paddingTop}>
      <Stack.Screen options={headerOptions} />
      <FlatList
        data={candidates}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, padding]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<View style={styles.content}>
          <ChatPageHeader title={tr("createTitle")} onBack={goBack} theme={theme} lang={lang} dark={dark} />
          <ChatSurface theme={theme} style={styles.formSurface}>
            <Text style={[styles.label, { color: theme.text }]}>{tr("groupName")}</Text>
            <TextInput
              value={title}
              onChangeText={(value) => setTitle(value.replace(/\t/g, ""))}
              maxLength={80}
              accessibilityLabel={tr("groupName")}
              placeholder={tr("groupName")}
              placeholderTextColor={theme.textTertiary}
              returnKeyType="done"
              style={[styles.titleInput, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text }]}
            />
          </ChatSurface>
          <View style={styles.membersHeading}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{tr("members")}</Text>
            <Text style={[styles.selectionCount, { color: theme.textSecondary }]}>{selectedIds.length}</Text>
          </View>
          <Text style={[styles.explainer, { color: theme.textSecondary }]}>{tr("createMembersHint")}</Text>
          {error ? <ChatError message={error} theme={theme} onRetry={() => void loadCandidates()} retryLabel={tr("retryLoad")} /> : null}
          {loading ? <View style={styles.loading}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : null}
          {!loading && !error && candidates.length === 0 ? <ChatSurface theme={theme} style={styles.noCandidates}>
            <Text style={[styles.explainer, { color: theme.textSecondary }]}>{tr("noCandidates")}</Text>
          </ChatSurface> : null}
        </View>}
        renderItem={({ item }) => <ChatCandidateRow candidate={item} selected={selectedIds.includes(item.id)} retained={false} onPress={() => toggleCandidate(item.id)} theme={theme} tr={tr} />}
        ItemSeparatorComponent={() => <View style={styles.rowGap} />}
        ListFooterComponent={<View style={styles.footer}>
          <Pressable accessibilityRole="button" onPress={goBack} style={[styles.cancelButton, { backgroundColor: theme.backgroundSecondary }]}>
            <Text style={[styles.cancelText, { color: theme.textSecondary }]}>{tr("cancel")}</Text>
          </Pressable>
          <ChatPrimaryAction label={tr("create")} icon="arrow-forward" onPress={() => void create()} theme={theme} outlined disabled={!title.trim() || loading} loading={saving} />
        </View>}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { flexGrow: 1, alignItems: "center", gap: 10 },
  content: { width: "100%", maxWidth: 760, gap: 14, marginBottom: 4 },
  formSurface: { borderRadius: 26, gap: 10 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  titleInput: { minHeight: 52, borderWidth: StyleSheet.hairlineWidth, borderRadius: 19, paddingHorizontal: 16, fontSize: 16 },
  membersHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  selectionCount: { fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums"] },
  explainer: { fontSize: 14, lineHeight: 21 },
  loading: { minHeight: 72, alignItems: "center", justifyContent: "center" },
  noCandidates: { padding: 16, borderRadius: 22 },
  rowGap: { height: 8 },
  footer: { width: "100%", maxWidth: 760, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10, paddingVertical: 12 },
  cancelButton: { minHeight: 48, justifyContent: "center", alignItems: "center", borderRadius: 24, paddingHorizontal: 18 },
  cancelText: { fontSize: 15, fontWeight: "600" },
});
