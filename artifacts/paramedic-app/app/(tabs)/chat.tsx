import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { useListPadding } from "@/hooks/useScreenInsets";
import { useScrollKopf } from "@/hooks/useScrollKopf";
import { ScreenHeader } from "@/components/ScreenHeader";
import { GlassSurface } from "@/components/GlassSurface";
import { GLASS } from "@/constants/glass";
import { GlassLoader } from "@/components/GlassLoader";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import {
  getTheme,
  type ThemeColors,
  istDunklesThema,
  withAlpha,
} from "@/constants/theme";
import type {
  AppLanguage,
  ChatGroupItem,
  ChatMessageItem,
  User,
} from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

function GroupRow({
  group,
  canManage,
  onOpen,
  onJoin,
  onLeave,
  theme,
  lang,
  dunkel,
}: {
  group: ChatGroupItem;
  canManage: boolean;
  onOpen: (id: string) => void;
  onJoin: (id: string) => void;
  onLeave: (id: string) => void;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
}) {
  return (
    <Pressable
      onPress={() => onOpen(group.id)}
      style={({ pressed }) => [styles.rowWrap, { opacity: pressed ? 0.96 : 1 }]}
    >
      <GlassSurface
        variant="card"
        theme={theme}
        dunkel={dunkel}
        style={styles.groupRow}
      >
        <View style={styles.groupHead}>
          <AppIcon
            weight="semibold"
            sf="bubble.left.and.bubble.right"
            ion="chatbubbles"
            size={18}
            color={theme.tint}
          />
          <Text
            style={[styles.groupTitle, { color: theme.text }]}
            numberOfLines={1}
          >
            {group.title}
          </Text>
          {group.isMember ? (
            <View
              style={[
                styles.memberBadge,
                { backgroundColor: withAlpha("#22C55E", 0.14) },
              ]}
            >
              <Text style={[styles.memberBadgeText, { color: "#22C55E" }]}>
                {t("chat.joined", lang)}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.groupMeta, { color: theme.textTertiary }]}>
          {t("chat.memberCount", lang).replace(
            "{n}",
            String(group.memberCount),
          )}
        </Text>
        <View style={styles.groupActions}>
          {group.isMember ? (
            group.members.length > 1 && !canManage ? (
              <Pressable onPress={() => onLeave(group.id)} hitSlop={8}>
                <Text
                  style={[styles.groupAction, { color: theme.textTertiary }]}
                >
                  {t("chat.leave", lang)}
                </Text>
              </Pressable>
            ) : null
          ) : (
            <Pressable onPress={() => onJoin(group.id)} hitSlop={8}>
              <Text style={[styles.groupAction, { color: theme.tint }]}>
                {t("chat.join", lang)}
              </Text>
            </Pressable>
          )}
        </View>
      </GlassSurface>
    </Pressable>
  );
}

function MessageRow({
  message,
  canModerate,
  onReport,
  onDelete,
  theme,
  lang,
  dunkel,
}: {
  message: ChatMessageItem;
  canModerate: boolean;
  onReport: (id: string) => void;
  onDelete: (msg: ChatMessageItem) => void;
  theme: ThemeColors;
  lang: "de" | "en";
  dunkel: boolean;
}) {
  const mine = message.isMine;
  return (
    <View style={[styles.msgRow, mine && styles.msgRowMine]}>
      <GlassSurface
        variant="card"
        theme={theme}
        dunkel={dunkel}
        rand
        style={[styles.msgBubble, mine && styles.msgBubbleMine]}
      >
        <Text
          style={[
            styles.msgAuthor,
            { color: mine ? "#fff" : theme.textTertiary },
          ]}
        >
          {mine ? "" : (message.authorName ?? "")}
        </Text>
        <Text style={[styles.msgText, { color: mine ? "#fff" : theme.text }]}>
          {message.content}
        </Text>
        <View style={styles.msgFoot}>
          <Text
            style={[
              styles.msgTime,
              { color: mine ? "rgba(255,255,255,0.7)" : theme.textTertiary },
            ]}
          >
            {new Date(message.createdAt).toLocaleTimeString(
              lang === "de" ? "de-DE" : "en-GB",
              {
                hour: "2-digit",
                minute: "2-digit",
              },
            )}
          </Text>
          {(canModerate || mine) && (
            <Pressable onPress={() => onDelete(message)} hitSlop={8}>
              <Text
                style={[
                  styles.msgDel,
                  { color: mine ? "rgba(255,255,255,0.8)" : theme.danger },
                ]}
              >
                {t("chat.deleteMessage", lang)}
              </Text>
            </Pressable>
          )}
          {!mine && message.status === "visible" && (
            <Pressable onPress={() => onReport(message.id)} hitSlop={8}>
              <Text
                style={[
                  styles.msgReport,
                  { color: mine ? "#fff" : theme.textTertiary },
                ]}
              >
                {t("news.report", lang)}
              </Text>
            </Pressable>
          )}
        </View>
      </GlassSurface>
    </View>
  );
}

export default function ChatScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const user = useAppStore((s) => s.user);
  const canManage = has("roster.manage");
  const canModerate = has("news.moderate");
  const canReadUsers = has("users.read_all");

  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingMute, setTogglingMute] = useState(false);

  const openGroup = openId ? groups.find((g) => g.id === openId) : undefined;

  const listPadding = useListPadding();
  const { scrollHandler, kopfStil } = useScrollKopf();
  const scrollRef = useRef<ScrollView>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await ApiService.getChatGroups();
      setGroups(data);
    } catch (err) {
      console.error("Failed to load chat groups:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!openId) return;
    let active = true;
    setMsgsLoading(true);
    ApiService.getChatMessages(openId)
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
  }, [openId]);

  // Nach Ende des Composer auf den letzten Eintrag scrollen.
  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }, [messages.length]);

  async function onJoin(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const updated = await ApiService.joinChatGroup(id);
      setGroups((liste) =>
        liste.map((g) =>
          g.id === id
            ? updated
            : { ...g, isMember: true, memberCount: updated.memberCount },
        ),
      );
      notify(t("chat.joined", lang));
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.join", lang),
      );
    }
  }

  async function onLeave(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const updated = await ApiService.leaveChatGroup(id);
      setGroups((liste) =>
        liste.map((g) =>
          g.id === id
            ? { ...g, isMember: false, memberCount: updated.memberCount }
            : g,
        ),
      );
      setOpenId(null);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.leave", lang),
      );
    }
  }

  async function handleToggleMute() {
    if (!openId || togglingMute) return;
    const muted = !openGroup?.isMuted;
    setTogglingMute(true);
    const ok = await confirmAction({
      title: t("chat.muteTitle", lang),
      message: t("chat.muteHint", lang),
      confirmLabel: t(muted ? "chat.mute" : "chat.unmute", lang),
      cancelLabel: t("common.cancel", lang),
    });
    if (!ok) {
      setTogglingMute(false);
      return;
    }
    try {
      await ApiService.setChatGroupMuted(openId, muted);
      setGroups((liste) =>
        liste.map((g) => (g.id === openId ? { ...g, isMuted: muted } : g)),
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.mute", lang),
      );
    } finally {
      setTogglingMute(false);
    }
  }

  async function handleSend() {
    if (!openId || sending) return;
    const content = draft.trim();
    if (!content) return;
    setSending(true);
    try {
      const created = await ApiService.sendChatMessage(openId, content);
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

  async function openMembers() {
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

  const candidateUsers = allUsers.filter(
    (u) =>
      u.isApproved !== false &&
      !(openGroup?.members ?? []).some((m) => m.userId === u.id),
  );

  async function addMember(uid: string) {
    if (!openId) return;
    try {
      const updated = await ApiService.addChatGroupMember(openId, uid);
      setGroups((liste) =>
        liste.map((g) =>
          g.id === openId
            ? {
                ...g,
                members: updated.members,
                memberCount: updated.memberCount,
              }
            : g,
        ),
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

  async function removeMember(uid: string) {
    if (!openId) return;
    try {
      const updated = await ApiService.removeChatGroupMember(openId, uid);
      setGroups((liste) =>
        liste.map((g) =>
          g.id === openId
            ? {
                ...g,
                members: updated.members,
                memberCount: updated.memberCount,
              }
            : g,
        ),
      );
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.removeMember", lang),
      );
    }
  }

  async function handleDeleteGroup() {
    if (!openId) return;
    const ok = await confirmAction({
      title: t("chat.deleteGroupConfirm", lang),
      message: t("chat.deleteGroupConfirmDesc", lang),
      confirmLabel: t("chat.deleteGroup", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await ApiService.deleteChatGroup(openId);
      setGroups((liste) => liste.filter((g) => g.id !== openId));
      setOpenId(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.deleteGroup", lang),
      );
    } finally {
      setDeleting(false);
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

  async function handleCreate() {
    const title = newTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      const created = await ApiService.createChatGroup(title, []);
      setGroups((liste) => [...liste, { ...created, isMember: true }]);
      setNewTitle("");
      setShowCreate(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.navigate(`/chat/${created.id}` as Href);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.create", lang),
      );
    } finally {
      setCreating(false);
    }
  }

  // Gruppe im eigenen Vollbild-Screen oeffnen (ohne Tab-Leiste, Composer auf
  // der Safe-Area): der Inline-Detailmodus innerhalb des Tabs hat auf Web die
  // schwebende Tab-Leiste ueber dem Composer, dadurch ist Eingeben nicht
  // moeglich. Der Vollbild-Screen holt die Gruppe selbst ueber die ID.
  function handleOpenGroup(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Die generierten Routen-Typen kennen den dynamischen Chat-Pfad evtl.
    // noch nicht, daher der Cast -- derselbe wie im Root-Layout.
    router.navigate(`/chat/${id}` as Href);
  }

  async function handleReportSubmit() {
    if (!reportId || !reportReason.trim() || reporting) return;
    setReporting(true);
    try {
      await ApiService.reportChatMessage(reportId, reportReason.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify(t("chat.reportSuccess", lang));
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("chat.reportTitle", lang),
      );
    } finally {
      setReporting(false);
      setReportId(null);
      setReportReason("");
    }
  }

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, []);

  if (openGroup) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={openGroup.title}
          stil={kopfStil}
          theme={theme}
          lang={lang}
          dunkel={dunkel}
          onBack={() => setOpenId(null)}
          actions={
            <>
              {openGroup.isMember && (
                <Pressable
                  onPress={handleToggleMute}
                  accessibilityRole="button"
                  hitSlop={8}
                  accessibilityLabel={t(
                    openGroup.isMuted ? "chat.unmute" : "chat.mute",
                    lang,
                  )}
                >
                  <View style={styles.iconBtn}>
                    {togglingMute ? (
                      <ActivityIndicator size="small" color={theme.tint} />
                    ) : (
                      <AppIcon
                        weight="medium"
                        sf={openGroup.isMuted ? "bell.slash" : "bell"}
                        ion={
                          openGroup.isMuted
                            ? "notifications-off-outline"
                            : "notifications-outline"
                        }
                        size={19}
                        color={
                          openGroup.isMuted ? theme.textTertiary : theme.tint
                        }
                      />
                    )}
                  </View>
                </Pressable>
              )}
              <Pressable
                onPress={openMembers}
                accessibilityRole="button"
                hitSlop={8}
              >
                <View style={styles.iconBtn}>
                  <AppIcon
                    sf="person.2"
                    ion="people-outline"
                    size={20}
                    color={theme.tint}
                  />
                </View>
              </Pressable>
              {canManage && (
                <Pressable
                  onPress={handleDeleteGroup}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <View style={styles.iconBtn}>
                    {deleting ? (
                      <ActivityIndicator size="small" color={theme.danger} />
                    ) : (
                      <AppIcon
                        sf="trash"
                        ion="trash-outline"
                        size={20}
                        color={theme.danger}
                      />
                    )}
                  </View>
                </Pressable>
              )}
            </>
          }
        />
        {msgsLoading ? (
          <View style={styles.centerWrap}>
            <GlassLoader size={120} color={theme.tint} dark={dunkel} />
          </View>
        ) : (
          <KeyboardAwareScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{
              padding: 14,
              gap: 8,
              flexGrow: 1,
              ...listPadding,
            }}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
          >
            {!openGroup.isMember ? (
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
              messages.map((m) => (
                <MessageRow
                  key={m.id}
                  message={m}
                  canModerate={canModerate}
                  onReport={setReportId}
                  onDelete={handleDeleteMessage}
                  theme={theme}
                  lang={lang}
                  dunkel={dunkel}
                />
              ))
            )}
          </KeyboardAwareScrollView>
        )}
        {openGroup.isMember && (
          <View
            style={[
              styles.composer,
              {
                borderTopColor: theme.cardBorder,
                backgroundColor: theme.background,
              },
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
              style={[
                styles.sendBtn,
                {
                  backgroundColor:
                    !draft.trim() || sending
                      ? theme.backgroundTertiary
                      : theme.tint,
                },
              ]}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <AppIcon
                  weight="bold"
                  sf="arrow.up.circle.fill"
                  ion="arrow-up-circle"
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
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: theme.cardBorder },
              ]}
            >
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
              <KeyboardAwareScrollView
                contentContainerStyle={{ padding: 20, gap: 10 }}
              >
                {(openGroup.members ?? []).map((m) => (
                  <View key={m.userId} style={styles.memberRow}>
                    <Text style={[styles.memberName, { color: theme.text }]}>
                      {m.userName ?? m.userId}
                    </Text>
                    {canManage && m.userId !== user?.id && (
                      <Pressable
                        onPress={() => removeMember(m.userId)}
                        hitSlop={8}
                      >
                        <Text
                          style={[styles.memberRemove, { color: theme.danger }]}
                        >
                          {t("chat.removeMember", lang)}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                ))}
                {canManage && canReadUsers && candidateUsers.length === 0 ? (
                  <Text
                    style={[styles.membersEmpty, { color: theme.textTertiary }]}
                  >
                    {t("chat.addMemberEmpty", lang)}
                  </Text>
                ) : null}
                {canManage && canReadUsers
                  ? candidateUsers.map((u) => (
                      <Pressable
                        key={u.id}
                        onPress={() => addMember(u.id)}
                        style={({ pressed }) => [
                          styles.addMemberBtn,
                          {
                            borderColor: theme.cardBorder,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.addMemberText, { color: theme.tint }]}
                        >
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.id}
        contentContainerStyle={{ ...listPadding, gap: 0, flexGrow: 1 }}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.tint}
            progressViewOffset={listPadding.paddingTop}
          />
        }
        ListEmptyComponent={
          !loading ? (
            <View
              style={[styles.empty, { paddingTop: listPadding.paddingTop }]}
            >
              <AppIcon
                weight="semibold"
                sf="bubble.left.and.bubble.right"
                ion="chatbubbles-outline"
                size={52}
                color={theme.textTertiary}
              />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {t("chat.noGroups", lang)}
              </Text>
              <Text style={[styles.emptyDesc, { color: theme.textTertiary }]}>
                {t("chat.noGroupsDesc", lang)}
              </Text>
            </View>
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}>
              <GlassLoader size={140} color={theme.tint} dark={dunkel} />
            </View>
          )
        }
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            canManage={canManage}
            onOpen={handleOpenGroup}
            onJoin={onJoin}
            onLeave={onLeave}
            theme={theme}
            lang={lang}
            dunkel={dunkel}
          />
        )}
        showsVerticalScrollIndicator={false}
      />
      <ScreenHeader
        title={t("chat.title", lang)}
        stil={kopfStil}
        theme={theme}
        lang={lang}
        dunkel={dunkel}
        actions={
          canManage ? (
            <Pressable
              onPress={() => setShowCreate(true)}
              accessibilityRole="button"
              accessibilityLabel={t("chat.newGroup", lang)}
              hitSlop={8}
            >
              <View style={styles.iconBtn}>
                <AppIcon
                  sf="plus.bubble"
                  ion="chatbubble-ellipses-outline"
                  size={20}
                  color={theme.tint}
                />
              </View>
            </Pressable>
          ) : undefined
        }
      />

      {/* Neue Gruppe */}
      <Modal
        visible={showCreate}
        animationType="slide"
        presentationStyle="formSheet"
      >
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View
            style={[
              styles.modalHeader,
              { borderBottomColor: theme.cardBorder },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {t("chat.newGroup", lang)}
            </Text>
            <Pressable onPress={() => setShowCreate(false)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            contentContainerStyle={{ padding: 20, gap: 14 }}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder={t("chat.groupNamePlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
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
              onPress={handleCreate}
              disabled={!newTitle.trim() || creating}
              style={[styles.submitBtn, { backgroundColor: theme.tint }]}
            >
              {creating ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {t("chat.create", lang)}
                </Text>
              )}
            </Pressable>
          </KeyboardAwareScrollView>
        </View>
      </Modal>

      {/* Nachricht melden */}
      <Modal
        visible={!!reportId}
        animationType="slide"
        presentationStyle="formSheet"
      >
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View
            style={[
              styles.modalHeader,
              { borderBottomColor: theme.cardBorder },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {t("chat.reportTitle", lang)}
            </Text>
            <Pressable onPress={() => setReportId(null)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            contentContainerStyle={{ padding: 20, gap: 14 }}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={reportReason}
              onChangeText={setReportReason}
              placeholder={t("chat.reportPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              maxLength={500}
              multiline
              numberOfLines={4}
              style={[
                styles.composerInput,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  height: 120,
                  textAlignVertical: "top",
                },
              ]}
            />
            <Pressable
              onPress={handleReportSubmit}
              disabled={!reportReason.trim() || reporting}
              style={[styles.submitBtn, { backgroundColor: theme.tint }]}
            >
              {reporting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {t("news.reportSubmit", lang)}
                </Text>
              )}
            </Pressable>
          </KeyboardAwareScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  centerWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 40,
  },
  empty: { alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: "600" },
  emptyDesc: { fontSize: 13, textAlign: "center", paddingHorizontal: 30 },
  emptyText: { fontSize: 13, fontStyle: "italic" },
  rowWrap: { marginBottom: 12 },
  groupRow: { padding: 14, gap: 6 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  groupTitle: { flex: 1, fontSize: 15, fontWeight: "700" },
  memberBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  memberBadgeText: { fontSize: 11, fontWeight: "600" },
  groupMeta: { fontSize: 12 },
  groupActions: { marginTop: 2 },
  groupAction: { fontSize: 13, fontWeight: "700" },
  msgRow: { alignItems: "flex-start" },
  msgRowMine: { alignItems: "flex-end" },
  msgBubble: {
    maxWidth: "86%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    borderRadius: 16,
  },
  msgBubbleMine: { backgroundColor: "#3B82F6", borderTopRightRadius: 4 },
  msgAuthor: { fontSize: 10, fontWeight: "600" },
  msgText: { fontSize: 14, lineHeight: 19 },
  msgFoot: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    marginTop: 2,
  },
  msgTime: { fontSize: 10 },
  msgDel: { fontSize: 11, fontWeight: "600" },
  msgReport: { fontSize: 11, fontWeight: "600" },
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
    padding: 10,
    borderTopWidth: 1,
  },
  composerInput: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    fontSize: 14,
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
  submitBtn: { paddingVertical: 15, borderRadius: 12, alignItems: "center" },
  submitBtnText: { fontSize: 16, fontWeight: "600", color: "#fff" },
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
