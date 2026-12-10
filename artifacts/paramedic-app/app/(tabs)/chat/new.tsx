import { router, Stack, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ChatError, ChatPageHeader, useChatEnvironment } from "@/components/chat/ChatPrimitives";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import type { ChatContact } from "@/models";
import ApiService from "@/services/ApiService";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";

export default function NewChatScreen() {
  const { lang, theme, dark, tr } = useChatEnvironment();
  const padding = useTabListPadding();
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nativeHeader = useNativeTabHeaderOptions(tr("newConversation"));

  const load = useCallback(async () => {
    setLoading(true); setFailed(false);
    try { setContacts(await ApiService.getChatContacts()); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const visibleContacts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase(lang);
    return [...contacts].sort((a, b) => a.name.localeCompare(b.name, lang)).filter((contact) => !normalized || contact.name.toLocaleLowerCase(lang).includes(normalized));
  }, [contacts, lang, query]);

  const open = async (contact: ChatContact) => {
    if (!contact.hasEncryptionKey || openingId) return;
    setOpeningId(contact.id); setError(null);
    try {
      const conversation = await ApiService.createDirectChat(contact.id);
      router.replace(`/chat/${encodeURIComponent(conversation.id)}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : tr("error")); }
    finally { setOpeningId(null); }
  };

  const screenOptions = Platform.OS === "web" ? { headerShown: false } : {
    ...nativeHeader,
    headerLeft: () => <HeaderIconButton icon="chevron-back" onPress={() => router.back()} accessibilityLabel={tr("conversationList")} />,
  };

  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <Stack.Screen options={screenOptions} />
    <FlatList
      data={visibleContacts}
      keyExtractor={(item) => item.id}
      contentContainerStyle={[styles.list, padding]}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={[styles.content, styles.header]}>
        <ChatPageHeader title={tr("newConversation")} subtitle={<Text style={{ color: theme.textSecondary }}>{tr("privateChatIntro")}</Text>} onBack={() => router.back()} theme={theme} lang={lang} dark={dark} />
        {contacts.length > 0 ? <View style={[styles.search, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder }]}>
          <TextInput value={query} onChangeText={setQuery} placeholder={tr("searchContacts")} placeholderTextColor={theme.textTertiary} accessibilityLabel={tr("searchContacts")} style={[styles.input, { color: theme.text }]} />
        </View> : null}
        {loading ? <View style={styles.loading}><ActivityIndicator accessibilityLabel={tr("loading")} color={theme.action} /></View> : null}
        {failed ? <ChatError message={tr("error")} theme={theme} onRetry={() => void load()} retryLabel={tr("retryLoad")} /> : null}
        {error ? <ChatError message={error} theme={theme} /> : null}
        {!loading && !failed && visibleContacts.length === 0 ? <Text style={[styles.empty, { color: theme.textSecondary }]}>{tr("noContacts")}</Text> : null}
      </View>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}${item.hasEncryptionKey ? "" : `, ${tr("contactNeedsKey")}`}`} accessibilityState={{ disabled: !item.hasEncryptionKey || openingId !== null, busy: openingId === item.id }} disabled={!item.hasEncryptionKey || openingId !== null} onPress={() => void open(item)} style={({ pressed }) => [styles.content, styles.row, { backgroundColor: pressed ? theme.backgroundSecondary : theme.card, borderColor: theme.cardBorder, opacity: item.hasEncryptionKey ? 1 : 0.56 }]}>
        <View style={[styles.avatar, { backgroundColor: theme.tintLight }]}><Text style={[styles.avatarText, { color: theme.action }]}>{item.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</Text></View>
        <View style={styles.copy}><Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{item.name}</Text>{!item.hasEncryptionKey ? <Text style={[styles.hint, { color: theme.textSecondary }]}>{tr("contactNeedsKey")}</Text> : null}</View>
        {openingId === item.id ? <ActivityIndicator color={theme.action} /> : <Text style={[styles.actionText, { color: item.hasEncryptionKey ? theme.action : theme.textTertiary }]}>{item.hasEncryptionKey ? tr("messageContact") : tr("keyNeeded")}</Text>}
      </Pressable>}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
    />
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { flexGrow: 1, gap: 8, alignItems: "stretch" },
  content: { width: "100%", maxWidth: 760, alignSelf: "center" },
  header: { gap: 14, marginBottom: 6 },
  search: { minHeight: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, justifyContent: "center" },
  input: { minHeight: 48, fontSize: 16 },
  loading: { minHeight: 46, justifyContent: "center", alignItems: "center" },
  empty: { padding: 20, textAlign: "center", fontSize: 15 },
  row: { minHeight: 76, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 14, fontWeight: "700" },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 16, fontWeight: "700" },
  hint: { fontSize: 12 },
  actionText: { fontSize: 13, fontWeight: "700" },
});
