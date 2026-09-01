import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "@/components/AppIcon";
import { GlassLoader } from "@/components/GlassLoader";
import { GlassSurface } from "@/components/GlassSurface";
import { t } from "@/constants/i18n";
import { SPACE, TYPE, WEIGHT } from "@/constants/tokens";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { AppLanguage, ChatGroupItem, ChatMessageItem, User } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

/**
 * Chat-Detail als eigener Stack-Screen: die Tab-Leiste verschwindet, der
 * Composer sitzt auf der Safe-Area. Aufbau nach iMessage/WhatsApp: Bubbles
 * mit einer engen Ecke zur Absenderseite, Absendername nur am Anfang einer
 * Folge, Zeit unter der letzten Nachricht einer Folge, Tageswechsel als
 * zentrierter Chip.
 */

const AUTEURSFARBEN = [
  "#3B82F6", "#8B5CF6", "#EC4899", "#F97316", "#14B8A6",
  "#EAB308", "#06B6D4", "#F43F5E", "#84CC16", "#A855F7",
];

function auteurFarbe(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AUTEURSFARBEN[hash % AUTEURSFARBEN.length]!;
}

function dagLabel(iso: string, lang: AppLanguage): string {
  const datum = new Date(iso);
  const heute = new Date();
  const gestern = new Date(heute);
  gestern.setDate(heute.getDate() - 1);
  const gleicherTag = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (gleicherTag(datum, heute)) return t("chat.today", lang);
  if (gleicherTag(datum, gestern)) return t("chat.yesterday", lang);
  return datum.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function uhrzeit(iso: string, lang: AppLanguage): string {
  return new Date(iso).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface ZeilenMeta {
  m: ChatMessageItem;
  zeigtAutor: boolean;
  zeigtZeit: boolean;
  tageswechsel: boolean;
  tagesLabel?: string;
}

/** Gruppierung: Autor am Serienanfang, Zeit am Serienende, Chip bei Tageswechsel. */
function mitMeta(nachrichten: ChatMessageItem[]): ZeilenMeta[] {
  return nachrichten.map((m, i) => {
    const vorher = nachrichten[i - 1];
    const danach = nachrichten[i + 1];
    const tageswechsel =
      !vorher || dagLabel(vorher.createdAt, "de") !== dagLabel(m.createdAt, "de");
    const gleicheSerie =
      vorher && !tageswechsel && vorher.authorId === m.authorId;
    const serienEnde =
      !danach || danach.authorId !== m.authorId ||
      dagLabel(danach.createdAt, "de") !== dagLabel(m.createdAt, "de");
    return {
      m,
      zeigtAutor: !m.isMine && !gleicheSerie,
      zeigtZeit: serienEnde,
      tageswechsel,
      tagesLabel: tageswechsel ? dagLabel(m.createdAt, "de") : undefined,
    };
  });
}

export default function ChatDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const dunkel = istDunklesThema(theme.background);
  const insets = useSafeAreaInsets();
  const user = useAppStore((s) => s.user);
  const canManage = has("roster.manage");
  const canModerate = has("news.moderate");
  const canReadUsers = has("users.read_all");

  const [group, setGroup] = useState<ChatGroupItem | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    let active = true;
    ApiService.getChatGroups()
      .then((groups) => {
        if (!active) return;
        const gefunden = groups.find((g) => g.id === id) ?? null;
        setGroup(gefunden);
        setNotFound(!gefunden);
      })
      .catch(() => {
        if (active) setNotFound(true);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setMsgsLoading(true);
    ApiService.getChatMessages(id)
      .then((data) => {
        if (active) setMessages(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setMsgsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }, [messages.length]);

  const zeilen = useMemo(() => mitMeta(messages), [messages]);

  async function handleSend() {
    if (!id || sending) return;
    const content = draft.trim();
    if (!content) return;
    setSending(true);
    try {
      const created = await ApiService.sendChatMessage(id, content);
      setMessages((liste) => [...liste, created]);
      setDraft("");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.send", lang),
      );
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteMessage(msg: ChatMessageItem) {
    const ok = await confirmAction({
      title: t("chat.deleteMessageConfirm", lang),
      message: t("chat.deleteMessageConfirmDesc", lang),
      confirmLabel: t("chat.deleteMessage", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!ok) return;
    try {
      await ApiService.deleteChatMessage(msg.id);
      setMessages((liste) => liste.filter((m) => m.id !== msg.id));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.deleteMessage", lang),
      );
    }
  }

  async function handleReport(msg: ChatMessageItem) {
    const ok = await confirmAction({
      title: t("chat.reportTitle", lang),
      message: msg.content,
      confirmLabel: t("news.reportSubmit", lang),
      cancelLabel: t("common.cancel", lang),
    });
    if (!ok) return;
    try {
      await ApiService.reportChatMessage(msg.id, t("chat.reportPlaceholder", lang));
      notify(t("chat.reportSuccess", lang));
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.reportTitle", lang),
      );
    }
  }

  function langDruck(msg: ChatMessageItem) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const optionen: {
      text: string;
      style?: "default" | "destructive" | "cancel";
      onPress?: () => void;
    }[] = [];
    if (msg.isMine || canModerate) {
      optionen.push({
        text: t("chat.deleteMessage", lang),
        style: "destructive",
        onPress: () => void handleDeleteMessage(msg),
      });
    }
    if (!msg.isMine && msg.status === "visible") {
      optionen.push({ text: t("news.report", lang), onPress: () => void handleReport(msg) });
    }
    optionen.push({ text: t("common.cancel", lang), style: "cancel" });
    Alert.alert(msg.authorName ?? "", msg.content, optionen);
  }

  async function oeffneMitglieder() {
    setShowMembers(true);
    setUsersLoading(true);
    try {
      setAllUsers(await ApiService.getAllUsers());
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.members", lang),
      );
    } finally {
      setUsersLoading(false);
    }
  }

  const kandidaten = allUsers.filter(
    (u) =>
      u.isApproved !== false &&
      !(group?.members ?? []).some((m) => m.userId === u.id),
  );

  async function mitgliedEntfernen(uid: string) {
    if (!id) return;
    try {
      const updated = await ApiService.removeChatGroupMember(id, uid);
      setGroup((g) =>
        g && g.id === id
          ? { ...g, members: updated.members, memberCount: updated.memberCount }
          : g,
      );
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.removeMember", lang),
      );
    }
  }

  async function mitgliedHinzufuegen(uid: string) {
    if (!id) return;
    try {
      const updated = await ApiService.addChatGroupMember(id, uid);
      setGroup((g) =>
        g && g.id === id
          ? { ...g, members: updated.members, memberCount: updated.memberCount }
          : g,
      );
      setAllUsers((liste) =>
        liste.map((u) => (u.id === uid ? { ...u, isApproved: true } : u)),
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.addMember", lang),
      );
    }
  }

  if (notFound) {
    return (
      <View style={[styles.container, styles.centerWrap, { backgroundColor: theme.background }]}>
        <Text style={[styles.emptyText, { color: theme.textTertiary }]}>
          {t("chat.noGroups", lang)}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Liquid-Glass-Kopf: Zurueck + Gruppenname in einer Pille, Aktionen rechts.
          paddingTop traegt Extra-Luft fuer Dynamic Island / Notch. */}
      <View style={[styles.kopfbereich, { paddingTop: insets.top + 10 }]}>
        <View style={styles.kopfzeile}>
          <GlassSurface variant="barGroup" theme={theme} dunkel={dunkel} rand style={styles.kopfPille}>
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel={t("common.back", lang)}
              hitSlop={8}
              style={styles.kopfKnopf}
            >
              <AppIcon weight="bold" sf="chevron.left" ion="chevron-back" size={20} color={theme.text} />
            </Pressable>
            <View style={styles.kopfTitelWrap}>
              <Text style={[styles.kopfTitel, { color: theme.text }]} numberOfLines={1}>
                {group?.title ?? ""}
              </Text>
              <Text style={[styles.kopfSub, { color: theme.textTertiary }]} numberOfLines={1}>
                {group
                  ? t("chat.memberCount", lang).replace("{n}", String(group.memberCount))
                  : ""}
              </Text>
            </View>
          </GlassSurface>
          {group?.isMember && (
            <GlassSurface variant="barGroup" theme={theme} dunkel={dunkel} rand style={styles.kopfPille}>
              <Pressable
                onPress={oeffneMitglieder}
                accessibilityRole="button"
                accessibilityLabel={t("chat.members", lang)}
                hitSlop={8}
                style={styles.kopfKnopf}
              >
                <AppIcon sf="person.2" ion="people-outline" size={19} color={theme.textSecondary} />
              </Pressable>
            </GlassSurface>
          )}
        </View>
      </View>

      {msgsLoading ? (
        <View style={styles.centerWrap}>
          <GlassLoader size={120} color={theme.tint} dark={dunkel} />
        </View>
      ) : (
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: SPACE.md,
            paddingTop: 8,
            paddingBottom: insets.bottom + 8,
            gap: 3,
            flexGrow: 1,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {group && !group.isMember ? (
            <Text style={[styles.notMember, { color: theme.textTertiary }]}>
              {t("chat.notMember", lang)}
            </Text>
          ) : messages.length === 0 ? (
            <View style={styles.centerWrap}>
              <Text style={[styles.emptyText, { color: theme.textTertiary }]}>
                {t("chat.noMessages", lang)}
              </Text>
            </View>
          ) : (
            zeilen.map((zeile) => (
              <React.Fragment key={zeile.m.id}>
                {zeile.tageswechsel && (
                  <View style={styles.tagesChipWrap}>
                    <GlassSurface variant="chip" theme={theme} dunkel={dunkel} rand style={styles.tagesChip}>
                      <Text style={[styles.tagesChipText, { color: theme.textTertiary }]}>
                        {zeile.tagesLabel}
                      </Text>
                    </GlassSurface>
                  </View>
                )}
                <NachrichtenBlase
                  message={zeile.m}
                  zeigtAutor={zeile.zeigtAutor}
                  zeigtZeit={zeile.zeigtZeit}
                  onLongPress={langDruck}
                  theme={theme}
                  lang={lang}
                  dunkel={dunkel}
                />
              </React.Fragment>
            ))
          )}
        </KeyboardAwareScrollView>
      )}

      {group?.isMember && (
        <View
          style={[
            styles.composer,
            { paddingBottom: Math.max(insets.bottom, 10) + 4, backgroundColor: theme.background },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t("chat.newMessage", lang)}
            placeholderTextColor={theme.textTertiary}
            multiline
            maxLength={2000}
            style={[
              styles.composerInput,
              {
                backgroundColor: theme.inputBackground,
                borderColor: theme.inputBorder,
                color: theme.text,
              },
            ]}
          />
          <Pressable
            onPress={handleSend}
            disabled={!draft.trim() || sending}
            accessibilityRole="button"
            accessibilityLabel={t("chat.send", lang)}
            style={[
              styles.sendBtn,
              {
                backgroundColor:
                  !draft.trim() || sending ? theme.backgroundTertiary : theme.tint,
              },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <AppIcon
                weight="bold"
                sf="arrow.up"
                ion="arrow-up"
                size={18}
                color={!draft.trim() || sending ? theme.textTertiary : "#fff"}
              />
            )}
          </Pressable>
        </View>
      )}

      {/* Mitglieder-Verwaltung */}
      <Modal
        visible={showMembers}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => setShowMembers(false)}
      >
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {t("chat.members", lang)}
            </Text>
            <Pressable onPress={() => setShowMembers(false)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          {usersLoading ? (
            <View style={styles.centerWrap}>
              <GlassLoader size={120} color={theme.tint} dark={dunkel} />
            </View>
          ) : (
            <KeyboardAwareScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
              {(group?.members ?? []).map((m) => (
                <View key={m.userId} style={styles.memberRow}>
                  <Text style={[styles.memberName, { color: theme.text }]}>
                    {m.userName ?? m.userId}
                  </Text>
                  {canManage && m.userId !== user?.id && (
                    <Pressable onPress={() => void mitgliedEntfernen(m.userId)} hitSlop={8}>
                      <Text style={[styles.memberRemove, { color: theme.danger }]}>
                        {t("chat.removeMember", lang)}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {canManage && canReadUsers && kandidaten.length === 0 ? (
                <Text style={[styles.membersEmpty, { color: theme.textTertiary }]}>
                  {t("chat.addMemberEmpty", lang)}
                </Text>
              ) : null}
              {canManage && canReadUsers
                ? kandidaten.map((u) => (
                    <Pressable
                      key={u.id}
                      onPress={() => void mitgliedHinzufuegen(u.id)}
                      style={({ pressed }) => [
                        styles.addMemberBtn,
                        { borderColor: theme.cardBorder, opacity: pressed ? 0.85 : 1 },
                      ]}
                    >
                      <Text style={[styles.addMemberText, { color: theme.tint }]}>
                        + {u.firstName} {u.lastName}
                      </Text>
                    </Pressable>
                  ))
                : null}
            </KeyboardAwareScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

function NachrichtenBlase({
  message,
  zeigtAutor,
  zeigtZeit,
  onLongPress,
  theme,
  lang,
  dunkel,
}: {
  message: ChatMessageItem;
  zeigtAutor: boolean;
  zeigtZeit: boolean;
  onLongPress: (m: ChatMessageItem) => void;
  theme: ReturnType<typeof getTheme>;
  lang: AppLanguage;
  dunkel: boolean;
}) {
  const mine = message.isMine;
  const autorName = message.authorName ?? "";
  return (
    <View style={[styles.msgRow, mine && styles.msgRowMine]}>
      <View style={{ maxWidth: "78%" }}>
        {zeigtAutor && (
          <Text style={[styles.msgAutor, { color: auteurFarbe(autorName) }]} numberOfLines={1}>
            {autorName}
          </Text>
        )}
        <Pressable
          onLongPress={() => onLongPress(message)}
          delayLongPress={350}
          accessibilityRole="text"
        >
          <GlassSurface
            variant="card"
            theme={theme}
            dunkel={dunkel}
            deckend={mine}
            fallbackColor={mine ? theme.tintDark : undefined}
            rand={!mine}
            style={[styles.msgBubble, mine && styles.msgBubbleMine]}
          >
            <Text style={[styles.msgText, { color: mine ? "#fff" : theme.text }]}>
              {message.content}
            </Text>
            {zeigtZeit && (
              <Text
                style={[
                  styles.msgZeit,
                  { color: mine ? "rgba(255,255,255,0.75)" : theme.textTertiary },
                ]}
              >
                {uhrzeit(message.createdAt, lang)}
              </Text>
            )}
          </GlassSurface>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 40,
  },
  emptyText: { fontSize: 13, fontStyle: "italic" },
  kopfbereich: {
    paddingHorizontal: SPACE.md,
    paddingBottom: 8,
  },
  kopfzeile: { flexDirection: "row", alignItems: "center", gap: 8 },
  kopfPille: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 2,
    flexShrink: 1,
  },
  kopfKnopf: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  kopfTitelWrap: { flex: 1, marginRight: 6 },
  kopfTitel: { fontSize: TYPE.headline.fontSize, fontWeight: TYPE.headline.fontWeight },
  kopfSub: { fontSize: 11, marginTop: -2 },
  tagesChipWrap: { alignItems: "center", marginVertical: 8 },
  tagesChip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  tagesChipText: { fontSize: 11, fontWeight: WEIGHT.medium },
  msgRow: { flexDirection: "row", alignItems: "flex-start" },
  msgRowMine: { justifyContent: "flex-end" },
  msgBubble: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    gap: 2,
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    alignSelf: "flex-start",
    marginTop: 3,
  },
  msgBubbleMine: {
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4,
  },
  msgAutor: { fontSize: 11, fontWeight: WEIGHT.semibold, marginBottom: 1 },
  msgText: { fontSize: 15, lineHeight: 20 },
  msgZeit: { fontSize: 10, alignSelf: "flex-end", marginTop: 1 },
  notMember: {
    fontSize: 13,
    fontStyle: "italic",
    alignSelf: "center",
    marginTop: 40,
  },
  composer: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-end",
    paddingHorizontal: SPACE.md,
    paddingTop: 8,
  },
  composerInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    fontSize: 15,
    maxHeight: 110,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  modal: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(128,128,128,0.15)",
  },
  memberName: { fontSize: 14, fontWeight: "500", flex: 1 },
  memberRemove: { fontSize: 13, fontWeight: "600" },
  membersEmpty: {
    fontSize: 13,
    fontStyle: "italic",
    paddingTop: 20,
    textAlign: "center",
  },
  addMemberBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  addMemberText: { fontSize: 14, fontWeight: "600" },
});
