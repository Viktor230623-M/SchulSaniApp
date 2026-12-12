import { router, Stack, useFocusEffect, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ChatCandidateRow, ChatError, ChatPageHeader, ChatPrimaryAction, ChatSurface, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useScreenInsets, useStackPagePadding } from "@/hooks/useScreenInsets";
import type { ChatMemberCandidate } from "@/models";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function ChatCreateScreen() {
  const { lang, theme, dark, canManage, tr } = useChatEnvironment();
  const userId = useAppStore((state) => state.user?.id);
  const padding = useStackPagePadding();
  const screenInsets = useScreenInsets();
  const insets = useSafeAreaInsets();
  const [candidates, setCandidates] = useState<ChatMemberCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [candidateError, setCandidateError] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const nativeHeaderBase = useNativeTabHeaderOptions(tr("createTitle"));

  useEffect(() => {
    if (!canManage) router.replace("/(tabs)/chat");
  }, [canManage]);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setCandidateError(false);
    try {
      const items = await ApiService.getChatCandidates();
      setCandidates(items.filter((item) => item.id !== userId));
    } catch {
      setCandidateError(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const visibleCandidates = useMemo(() => {
    const search = query.trim().toLocaleLowerCase(lang);
    return search ? candidates.filter((candidate) => candidate.name.toLocaleLowerCase(lang).includes(search)) : candidates;
  }, [candidates, lang, query]);

  useFocusEffect(useCallback(() => {
    if (canManage) void loadCandidates();
  }, [canManage, loadCandidates]));

  const toggleCandidate = (candidateId: string) => {
    setCreateError(null);
    setSelectedIds((current) => current.includes(candidateId)
      ? current.filter((id) => id !== candidateId)
      : [...current, candidateId]);
  };

  const create = async () => {
    const cleanTitle = title.trim();
    if (!canManage || !cleanTitle || saving || loading || candidateError) return;
    setSaving(true);
    setCreateError(null);
    try {
      const group = await ApiService.createChatGroup(cleanTitle, selectedIds);
      router.replace(`/chat/${encodeURIComponent(group.id)}` as Href);
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : tr("createGroupError"));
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
    <KeyboardAvoidingView style={[styles.container, { backgroundColor: theme.background }]} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={insets.top + 52}>
      <Stack.Screen options={headerOptions} />
      <FlatList
        data={visibleCandidates}
        keyExtractor={(item) => item.id}
        style={styles.candidateList}
        contentContainerStyle={[styles.list, { paddingTop: Platform.OS === "web" ? screenInsets.top + 12 : padding.paddingTop, paddingBottom: 16, paddingLeft: padding.paddingLeft, paddingRight: padding.paddingRight }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<View style={styles.content}>
          <ChatPageHeader title={tr("createTitle")} onBack={goBack} theme={theme} lang={lang} dark={dark} />
          <ChatSurface theme={theme} style={styles.formSurface}>
            <Text style={[styles.label, { color: theme.text }]}>{tr("groupName")}</Text>
            <TextInput
              value={title}
              onChangeText={(value) => { setTitle(value.replace(/\t/g, "")); setCreateError(null); }}
              maxLength={80}
              accessibilityLabel={tr("groupName")}
              placeholder={tr("groupName")}
              placeholderTextColor={theme.textTertiary}
              returnKeyType="done"
              style={[styles.titleInput, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text }]}
            />
          </ChatSurface>
          <View style={styles.membersHeading}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{tr("selectMembers")}</Text>
            <Text style={[styles.selectionCount, { color: theme.textSecondary }]}>{tr("selectedMembers").replace("{count}", String(selectedIds.length))}</Text>
          </View>
          <Text style={[styles.explainer, { color: theme.textSecondary }]}>{tr("createMembersHint")}</Text>
          {candidates.length > 0 ? <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel={tr("searchMembers")}
            placeholder={tr("searchMembers")}
            placeholderTextColor={theme.textTertiary}
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={[styles.searchInput, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text }]}
          /> : null}
          {candidateError ? <ChatError message={tr("candidatesLoadError")} theme={theme} onRetry={() => void loadCandidates()} retryLabel={tr("retryLoad")} /> : null}
          {loading ? <View style={styles.loading}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : null}
          {!loading && !candidateError && candidates.length === 0 ? <ChatSurface theme={theme} style={styles.noCandidates}>
            <Text style={[styles.explainer, { color: theme.textSecondary }]}>{tr("noCandidates")}</Text>
          </ChatSurface> : null}
          {!loading && !candidateError && candidates.length > 0 && visibleCandidates.length === 0 ? <Text style={[styles.explainer, { color: theme.textSecondary }]}>{tr("noMatchingMembers")}</Text> : null}
        </View>}
        renderItem={({ item }) => <View style={styles.rowContainer}><ChatCandidateRow candidate={item} selected={selectedIds.includes(item.id)} retained={false} onPress={() => toggleCandidate(item.id)} theme={theme} tr={tr} /></View>}
        ItemSeparatorComponent={() => <View style={styles.rowGap} />}
      />
      <View style={[styles.footerBar, { backgroundColor: theme.background, paddingLeft: padding.paddingLeft, paddingRight: padding.paddingRight, paddingBottom: padding.paddingBottom }]}>
        <View style={styles.footer}>
          {createError ? <ChatError message={createError} theme={theme} onRetry={() => void create()} retryLabel={tr("retryCreate")} /> : null}
          <ChatPrimaryAction label={tr("create")} icon="people" onPress={() => void create()} theme={theme} outlined fullWidth disabled={!title.trim() || loading || candidateError} loading={saving} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  candidateList: { flex: 1, minHeight: 0 },
  list: { flexGrow: 1, alignItems: "stretch", gap: 10 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 14, marginBottom: 4 },
  formSurface: { borderRadius: 26, gap: 10 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  titleInput: { minHeight: 52, borderWidth: StyleSheet.hairlineWidth, borderRadius: 19, paddingHorizontal: 16, fontSize: 16 },
  searchInput: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, paddingHorizontal: 16, fontSize: 16 },
  membersHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  selectionCount: { fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums"] },
  explainer: { fontSize: 14, lineHeight: 21 },
  loading: { minHeight: 72, alignItems: "center", justifyContent: "center" },
  noCandidates: { padding: 16, borderRadius: 22 },
  rowContainer: { width: "100%", maxWidth: 760, alignSelf: "center" },
  rowGap: { height: 8 },
  footerBar: { paddingTop: 10 },
  footer: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 10 },
});
