import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { useListPadding } from "@/hooks/useScreenInsets";
import { useScrollKopf } from "@/hooks/useScrollKopf";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ScreenHeader } from "@/components/ScreenHeader";
import { GlassSurface } from "@/components/GlassSurface";
import { GLASS } from "@/constants/glass";
import { GlassLoader } from "@/components/GlassLoader";
import { DatePickerField } from "@/components/DatePickerField";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import { zeitAnzeige, zeitZiffern, zeitZuHHMM } from "@/utils/zeit";
import {
  getTheme,
  type ThemeColors,
  istDunklesThema,
  withAlpha,
} from "@/constants/theme";
import type {
  AppLanguage,
  NewsItem,
  NewsReplyItem,
  NewsReportItem,
  NewsStatus,
} from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";

type Filter = "all" | NewsStatus;

function fmtMeetingWhen(item: NewsItem, lang: AppLanguage): string {
  if (!item.meetingAt) return "";
  const start = new Date(item.meetingAt);
  const dateStr = start.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
  const startTime = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
  if (item.meetingEndAt) {
    const end = new Date(item.meetingEndAt);
    const endTime = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
    return t("news.meetingRange", lang)
      .replace("{date}", dateStr)
      .replace("{start}", startTime)
      .replace("{end}", endTime);
  }
  return t("news.meetingAt", lang)
    .replace("{date}", dateStr)
    .replace("{time}", startTime);
}

function categoryConfig(
  cat: NewsItem["category"],
  tint: string,
  lang: AppLanguage,
) {
  return {
    announcement: {
      label: t("news.catAnnouncement", lang),
      icon: "megaphone-outline" as const,
      sf: "megaphone" as const,
      color: "#3B82F6",
    },
    training: {
      label: t("news.catTraining", lang),
      icon: "fitness-outline" as const,
      sf: "figure.run" as const,
      color: "#8B5CF6",
    },
    update: {
      label: t("news.catUpdate", lang),
      icon: "refresh-outline" as const,
      sf: "arrow.clockwise" as const,
      color: tint,
    },
    alert: {
      label: t("news.catAlert", lang),
      icon: "alert-circle-outline" as const,
      sf: "exclamationmark.circle" as const,
      color: "#EF4444",
    },
  }[cat];
}

function StatusChip({
  status,
  lang,
}: {
  status: NewsStatus;
  lang: AppLanguage;
}) {
  const cfg = {
    pending: { label: t("news.statusPending", lang), color: "#F97316" },
    approved: { label: t("news.statusApproved", lang), color: "#22C55E" },
    rejected: { label: t("news.statusRejected", lang), color: "#EF4444" },
  }[status];
  return (
    <View
      style={[styles.chip, { backgroundColor: withAlpha(cfg.color, 0.14) }]}
    >
      <Text style={[styles.chipText, { color: cfg.color }]}>{cfg.label}</Text>
    </View>
  );
}

interface NewsCardProps {
  item: NewsItem;
  canModerate: boolean;
  isOwner: boolean;
  userId: string | undefined;
  onMarkRead: (id: string) => void;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (item: NewsItem) => void;
  onSignup: (id: string) => void;
  onUnsign: (id: string) => void;
  onToggleNotify: (id: string, enabled: boolean) => void;
  onReport: (id: string) => void;
  onReportReply: (replyId: string) => void;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
}

// Antworten auf einen Beitrag (Guideline 1.2: moderierte Nutzer-zu-Nutzer-
// Kommunikation). Lädt den Verlauf beim ersten Aufklappen und hält den
// Composer inline; Melden und Entfernen laufen über die Karte nach oben.
function ReplySection({
  item,
  userId,
  canModerate,
  onReportReply,
  theme,
  lang,
  dunkel,
}: {
  item: NewsItem;
  userId: string | undefined;
  canModerate: boolean;
  onReportReply: (replyId: string) => void;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
}) {
  const [replies, setReplies] = useState<NewsReplyItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (loaded || loading) return;
    let active = true;
    setLoading(true);
    ApiService.getNewsReplies(item.id)
      .then((data) => {
        if (!active) return;
        setReplies(data);
        setLoaded(true);
      })
      .catch((err) => {
        console.error("Failed to load replies:", err);
        setLoaded(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [item.id, loaded, loading]);

  async function handleSend() {
    const content = draft.trim();
    if (!content || sending || item.status !== "approved") return;
    setSending(true);
    try {
      const created = await ApiService.createNewsReply(item.id, content);
      setReplies((liste) => [...liste, created]);
      setDraft("");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setSending(false);
    }
  }

  async function handleRemove(reply: NewsReplyItem) {
    const ok = await confirmAction({
      title: t("news.replyRemoveConfirm", lang),
      message: t("news.replyRemoveConfirmDesc", lang),
      confirmLabel: t("common.delete", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!ok) return;
    setDeletingId(reply.id);
    try {
      await ApiService.deleteNewsReply(reply.id);
      setReplies((liste) => liste.filter((r) => r.id !== reply.id));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <View style={[styles.replySection, { borderTopColor: theme.cardBorder }]}>
      {replies.length === 0 ? (
        <Text style={[styles.replyEmpty, { color: theme.textTertiary }]}>
          {t("news.replyEmpty", lang)}
        </Text>
      ) : (
        replies.map((reply) => {
          const canDelete = reply.isMine || canModerate;
          const canReport = item.authorId !== reply.authorId && !reply.isMine;
          return (
            <View key={reply.id} style={styles.replyRow}>
              <Text style={styles.replyMeta}>
                <Text style={[styles.replyAuthor, { color: theme.text }]}>
                  {reply.authorName ?? ""}{" "}
                </Text>
                <Text style={[styles.replyTime, { color: theme.textTertiary }]}>
                  {new Date(reply.createdAt).toLocaleTimeString(
                    lang === "de" ? "de-DE" : "en-GB",
                    { hour: "2-digit", minute: "2-digit" },
                  )}
                </Text>
              </Text>
              <Text style={[styles.replyText, { color: theme.text }]}>
                {reply.content}
              </Text>
              <View style={styles.replyActions}>
                {canReport && reply.status === "visible" && (
                  <Pressable
                    onPress={() => onReportReply(reply.id)}
                    hitSlop={8}
                  >
                    <Text
                      style={[
                        styles.replyAction,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {t("news.replyReportBtn", lang)}
                    </Text>
                  </Pressable>
                )}
                {canDelete && (
                  <Pressable
                    onPress={() => handleRemove(reply)}
                    disabled={deletingId === reply.id}
                    hitSlop={8}
                  >
                    <Text style={[styles.replyAction, { color: theme.danger }]}>
                      {t("news.replyRemove", lang)}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })
      )}
      {item.status === "approved" && (
        <View style={styles.replyComposer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t("news.replyPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            multiline
            maxLength={1000}
            style={[
              styles.replyInput,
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
              styles.replySendBtn,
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
                size={16}
                color={!draft.trim() || sending ? theme.textTertiary : "#fff"}
              />
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
}

function NewsCard({
  item,
  canModerate,
  isOwner,
  userId,
  onMarkRead,
  onApprove,
  onReject,
  onDelete,
  onEdit,
  onSignup,
  onUnsign,
  onToggleNotify,
  onReport,
  onReportReply,
  theme,
  lang,
  dunkel,
}: NewsCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [showReplies, setShowReplies] = useState(false);
  const cat = categoryConfig(item.category, theme.tint, lang);
  const canDelete = isOwner || canModerate;
  const canReport = item.status === "approved" && item.authorId !== userId;
  const isMeeting = !!item.meetingAt;
  const meetingEnds = item.meetingEndAt
    ? new Date(item.meetingEndAt)
    : item.meetingAt
      ? new Date(item.meetingAt)
      : null;
  const meetingEnded =
    isMeeting && !!meetingEnds && meetingEnds.getTime() < Date.now();
  const participants = item.meetingSignups ?? [];

  async function handleDelete() {
    const confirmed = await confirmAction({
      title: t("news.deleteConfirm", lang),
      message: t("news.deleteDesc", lang),
      confirmLabel: t("common.delete", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (confirmed) onDelete(item.id);
  }

  return (
    <Pressable
      onPress={() => setExpanded(!expanded)}
      style={({ pressed }) => [
        styles.cardWrap,
        { opacity: pressed ? 0.96 : 1 },
      ]}
    >
      <GlassSurface
        variant="card"
        theme={theme}
        dunkel={dunkel}
        style={styles.card}
      >
        <View style={styles.cardRow}>
          <View
            style={[
              styles.catBadge,
              { backgroundColor: withAlpha(cat.color, 0.14) },
            ]}
          >
            <AppIcon
              weight="semibold"
              sf={cat.sf}
              ion={cat.icon}
              size={12}
              color={cat.color}
            />
            <Text style={[styles.catText, { color: cat.color }]}>
              {cat.label}
            </Text>
          </View>
          <StatusChip status={item.status} lang={lang} />
          {!item.isRead && item.status === "approved" && (
            <View style={[styles.unreadDot, { backgroundColor: theme.tint }]} />
          )}
          {canDelete && (
            <Pressable
              onPress={handleDelete}
              hitSlop={8}
              style={styles.deleteIconBtn}
            >
              <AppIcon
                weight="bold"
                sf="trash"
                ion="trash-outline"
                size={15}
                color={theme.textTertiary}
              />
            </Pressable>
          )}
        </View>

        <Text style={[styles.title, { color: theme.text }]}>
          {localized(item, "title", lang, item.title)}
        </Text>
        <Text style={[styles.summary, { color: theme.textSecondary }]}>
          {localized(item, "summary", lang, item.summary)}
        </Text>

        {isMeeting && (
          <GlassSurface
            variant="chip"
            theme={theme}
            dunkel={dunkel}
            tint={"#8B5CF622"}
            rand
            style={styles.meetingBox}
          >
            <View style={styles.meetingRow}>
              <AppIcon
                weight="medium"
                sf="calendar"
                ion="calendar"
                size={15}
                color="#8B5CF6"
              />
              <Text style={[styles.meetingText, { color: theme.text }]}>
                {fmtMeetingWhen(item, lang)}
              </Text>
            </View>
            {item.meetingLocation ? (
              <View style={styles.meetingRow}>
                <AppIcon
                  weight="medium"
                  sf="location"
                  ion="location-outline"
                  size={15}
                  color="#8B5CF6"
                />
                <Text
                  style={[styles.meetingText, { color: theme.textSecondary }]}
                >
                  {item.meetingLocation}
                </Text>
              </View>
            ) : null}
            {item.status === "approved" && !meetingEnded && (
              <View style={styles.meetingActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    item.signedUp ? onUnsign(item.id) : onSignup(item.id)
                  }
                  style={[
                    styles.meetingSignBtn,
                    {
                      backgroundColor: item.signedUp
                        ? theme.backgroundTertiary
                        : "#8B5CF6",
                      borderColor: "#8B5CF6",
                    },
                  ]}
                >
                  <AppIcon
                    weight="bold"
                    sf={
                      item.signedUp
                        ? "checkmark.circle.fill"
                        : "person.badge.plus"
                    }
                    ion={item.signedUp ? "checkmark-circle" : "person-add"}
                    size={14}
                    color={item.signedUp ? theme.text : "#fff"}
                  />
                  <Text
                    style={[
                      styles.meetingSignText,
                      { color: item.signedUp ? theme.text : "#fff" },
                    ]}
                  >
                    {item.signedUp
                      ? t("news.meetingSignOut", lang)
                      : t("news.meetingSignUp", lang)}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowParticipants(!showParticipants)}
                  hitSlop={8}
                  style={styles.meetingCountBtn}
                >
                  <Text
                    style={[
                      styles.meetingCountText,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {t("news.meetingParticipants", lang).replace(
                      "{n}",
                      String(participants.length),
                    )}
                  </Text>
                  <AppIcon
                    weight="medium"
                    sf={showParticipants ? "chevron.up" : "chevron.down"}
                    ion={showParticipants ? "chevron-up" : "chevron-down"}
                    size={13}
                    color={theme.textTertiary}
                  />
                </Pressable>
              </View>
            )}
            {isOwner && item.status === "approved" && (
              <Pressable
                onPress={() =>
                  onToggleNotify(item.id, !item.meetingNotifyOnSignup)
                }
                hitSlop={8}
                style={styles.meetingNotifyRow}
              >
                <AppIcon
                  weight="medium"
                  sf={item.meetingNotifyOnSignup ? "bell.fill" : "bell.slash"}
                  ion={
                    item.meetingNotifyOnSignup
                      ? "notifications"
                      : "notifications-off-outline"
                  }
                  size={13}
                  color={theme.textTertiary}
                />
                <Text
                  style={[
                    styles.meetingNotifyText,
                    { color: theme.textTertiary },
                  ]}
                >
                  {item.meetingNotifyOnSignup
                    ? t("news.meetingNotifyOn", lang)
                    : t("news.meetingNotifyOff", lang)}
                </Text>
              </Pressable>
            )}
            {showParticipants && (
              <View style={styles.participantList}>
                {participants.length === 0 ? (
                  <Text
                    style={[
                      styles.participantText,
                      { color: theme.textTertiary },
                    ]}
                  >
                    {t("news.noParticipants", lang)}
                  </Text>
                ) : (
                  participants.map((p) => (
                    <Text
                      key={p.userId}
                      style={[
                        styles.participantText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {p.userId === userId
                        ? `${p.name} ${t("news.meetingYou", lang)}`
                        : p.name}
                    </Text>
                  ))
                )}
              </View>
            )}
            {meetingEnded && (
              <View style={styles.meetingEndedRow}>
                <AppIcon
                  weight="medium"
                  sf="clock"
                  ion="time-outline"
                  size={13}
                  color={theme.textTertiary}
                />
                <Text
                  style={[
                    styles.meetingEndedText,
                    { color: theme.textTertiary },
                  ]}
                >
                  {t("news.meetingEnded", lang)}
                </Text>
              </View>
            )}
          </GlassSurface>
        )}

        {expanded && (
          <Text
            style={[
              styles.content,
              { color: theme.text, borderTopColor: theme.cardBorder },
            ]}
          >
            {localized(item, "content", lang, item.content)}
          </Text>
        )}

        {item.rejectionReason && (
          <View
            style={[
              styles.rejectionBox,
              { backgroundColor: withAlpha("#EF4444", 0.1) },
            ]}
          >
            <AppIcon
              sf="exclamationmark.circle.fill"
              ion="alert-circle"
              size={13}
              color="#EF4444"
            />
            <Text style={styles.rejectionText}>
              {canModerate
                ? `${t("news.statusRejected", lang)}: ${item.rejectionReason}`
                : `${t("news.rejectedAuthorPrefix", lang)}: ${item.rejectionReason} – ${t("news.rejectedAuthorHint", lang)}`}
            </Text>
          </View>
        )}

        <View style={styles.cardFooter}>
          <Text style={[styles.author, { color: theme.textTertiary }]}>
            {item.author} ·{" "}
            {new Date(item.publishedAt).toLocaleDateString(
              lang === "de" ? "de-DE" : "en-GB",
            )}
          </Text>
          <View style={styles.footerActions}>
            {item.status === "approved" && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setShowReplies(!showReplies);
                }}
                style={({ pressed }) => [
                  styles.smallBtnWrap,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <GlassSurface
                  variant="segment"
                  theme={theme}
                  dunkel={dunkel}
                  rand
                  style={[
                    styles.smallBtn,
                    showReplies && styles.smallBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.smallBtnText,
                      { color: showReplies ? theme.tint : theme.textTertiary },
                    ]}
                  >
                    {t("news.repliesShow", lang)}
                  </Text>
                </GlassSurface>
              </Pressable>
            )}
            {canReport && (
              <Pressable
                onPress={() => onReport(item.id)}
                style={({ pressed }) => [
                  styles.smallBtnWrap,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <GlassSurface
                  variant="segment"
                  theme={theme}
                  dunkel={dunkel}
                  rand
                  style={styles.smallBtn}
                >
                  <Text
                    style={[styles.smallBtnText, { color: theme.textTertiary }]}
                  >
                    {t("news.report", lang)}
                  </Text>
                </GlassSurface>
              </Pressable>
            )}
            {item.status === "approved" && !item.isRead && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onMarkRead(item.id);
                }}
                style={({ pressed }) => [
                  styles.smallBtnWrap,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <GlassSurface
                  variant="segment"
                  theme={theme}
                  dunkel={dunkel}
                  rand
                  style={styles.smallBtn}
                >
                  <Text style={[styles.smallBtnText, { color: theme.tint }]}>
                    {t("news.markRead", lang)}
                  </Text>
                </GlassSurface>
              </Pressable>
            )}
            {canModerate && item.status === "pending" && (
              <>
                <Pressable
                  onPress={() => onReject(item.id)}
                  style={({ pressed }) => [
                    styles.smallBtnWrap,
                    { opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <GlassSurface
                    variant="segment"
                    theme={theme}
                    dunkel={dunkel}
                    rand
                    style={styles.smallBtn}
                  >
                    <Text
                      style={[styles.smallBtnText, { color: theme.danger }]}
                    >
                      {t("news.reject", lang)}
                    </Text>
                  </GlassSurface>
                </Pressable>
                <Pressable
                  onPress={() => onApprove(item.id)}
                  style={[
                    styles.smallBtnFilled,
                    { backgroundColor: theme.tint },
                  ]}
                >
                  <Text style={[styles.smallBtnText, { color: "#fff" }]}>
                    {t("news.approve", lang)}
                  </Text>
                </Pressable>
              </>
            )}
            {isOwner && item.status === "rejected" && (
              <Pressable
                onPress={() => onEdit(item)}
                style={({ pressed }) => [
                  styles.smallBtnWrap,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <GlassSurface
                  variant="segment"
                  theme={theme}
                  dunkel={dunkel}
                  rand
                  style={styles.smallBtn}
                >
                  <Text style={[styles.smallBtnText, { color: "#8B5CF6" }]}>
                    {t("common.edit", lang)}
                  </Text>
                </GlassSurface>
              </Pressable>
            )}
          </View>
        </View>
        {showReplies && (
          <ReplySection
            item={item}
            userId={userId}
            canModerate={canModerate}
            onReportReply={onReportReply}
            theme={theme}
            lang={lang}
            dunkel={dunkel}
          />
        )}
      </GlassSurface>
    </Pressable>
  );
}

export default function NewsScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const user = useAppStore((s) => s.user);
  const {
    news,
    newsLoading,
    setNews,
    setNewsLoading,
    updateNewsItem,
    addNewsItem,
    removeNewsItem,
  } = useAppStore();

  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [newContent, setNewContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editItem, setEditItem] = useState<NewsItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [rejectNewsId, setRejectNewsId] = useState<string | null>(null);
  const [rejectNewsReason, setRejectNewsReason] = useState("");
  // Melden (Guideline 1.2) + Report-Queue fuer Mods
  const [reportTarget, setReportTarget] = useState<{
    kind: "news" | "reply";
    id: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const [newsReports, setNewsReports] = useState<NewsReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  // Meeting (create)
  const [isMeeting, setIsMeeting] = useState(false);
  const [meetingDate, setMeetingDate] = useState<Date>(new Date());
  const [meetingStartTime, setMeetingStartTime] = useState("1500");
  const [meetingEndTime, setMeetingEndTime] = useState("");
  const [meetingLocation, setMeetingLocation] = useState("");
  const [meetingNotify, setMeetingNotify] = useState(false);
  // Meeting (edit)
  const [editIsMeeting, setEditIsMeeting] = useState(false);
  const [editMeetingDate, setEditMeetingDate] = useState<Date>(new Date());
  const [editMeetingStartTime, setEditMeetingStartTime] = useState("1500");
  const [editMeetingEndTime, setEditMeetingEndTime] = useState("");
  const [editMeetingLocation, setEditMeetingLocation] = useState("");
  const [editMeetingNotify, setEditMeetingNotify] = useState(false);

  const canModerate = has("news.moderate");
  const canReportView = has("news.report_view");

  // Vortext einer Meldung in der Queue: je nach Inhaltsart Beitrags-, Antwort-
  // oder Chatinhalt.
  function meldeVorschau(item: NewsReportItem): string {
    if (item.targetType === "reply")
      return item.replyContent ?? t("news.reportsNoNews", lang);
    if (item.targetType === "chat_message")
      return item.chatContent ?? t("news.reportsNoNews", lang);
    return item.newsTitle ?? t("news.reportsNoNews", lang);
  }

  function dateWithTime(d: Date, ziffern: string): Date {
    const [h, m] = (zeitZuHHMM(ziffern) ?? "00:00").split(":").map(Number);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h ?? 0, m ?? 0);
  }

  function buildMeetingPayload() {
    if (!isMeeting) return {};
    const start = dateWithTime(meetingDate, meetingStartTime);
    const end = meetingEndTime
      ? dateWithTime(meetingDate, meetingEndTime)
      : null;
    return {
      meetingAt: start.toISOString(),
      meetingEndAt:
        end && end.getTime() > start.getTime() ? end.toISOString() : undefined,
      meetingLocation: meetingLocation.trim() || undefined,
      meetingNotifyOnSignup: meetingNotify,
    };
  }

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setNewsLoading(true);
    try {
      const data = await ApiService.getNews();
      setNews(data);
    } catch (err) {
      console.error("Failed to load news:", err);
    } finally {
      setNewsLoading(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleMarkRead(id: string) {
    try {
      await ApiService.markNewsRead(id);
      updateNewsItem(id, { isRead: true });
    } catch {
      // Gelesen-Markierung ist Best-Effort: der naechste Reload holt den Zustand.
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await ApiService.markAllNewsRead();
      news.forEach((n) => updateNewsItem(n.id, { isRead: true }));
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleApprove(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await ApiService.approveNews(id);
      updateNewsItem(id, { status: "approved" });
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    }
  }

  function handleReject(id: string) {
    setRejectNewsId(id);
    setRejectNewsReason("");
  }

  function handleReport(id: string) {
    setReportTarget({ kind: "news", id });
    setReportReason("");
  }

  function handleReportReply(id: string) {
    setReportTarget({ kind: "reply", id });
    setReportReason("");
  }

  async function handleReportSubmit() {
    if (!reportTarget || !reportReason.trim() || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      if (reportTarget.kind === "news") {
        await ApiService.reportNews(reportTarget.id, reportReason.trim());
      } else {
        await ApiService.reportNewsReply(reportTarget.id, reportReason.trim());
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify(t("news.reportSuccess", lang));
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("news.report", lang),
      );
    } finally {
      setReportSubmitting(false);
      setReportTarget(null);
      setReportReason("");
    }
  }

  async function openReports() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowReports(true);
    setReportsLoading(true);
    try {
      setNewsReports(await ApiService.getNewsReports());
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setReportsLoading(false);
    }
  }

  // Entfernen-Aktion haengt an der Inhaltsart: einen News-Beitrag lehnt
  // das Mod ab (news_rejected), eine Antwort oder Chat-Nachricht wird als
  // Inhalt entfernt (content_removed).
  async function resolveReport(
    reportId: string,
    action: "none" | "news_rejected" | "content_removed",
  ) {
    const eintrag = newsReports.find((r) => r.id === reportId);
    if (action !== "none") {
      const ok = await confirmAction({
        title: t("news.reportsResolveRemove", lang),
        message:
          eintrag?.newsTitle ??
          eintrag?.replyContent ??
          eintrag?.chatContent ??
          t("news.reportsNoNews", lang),
        confirmLabel: t("news.reportsResolveRemove", lang),
        cancelLabel: t("common.cancel", lang),
        destructive: true,
      });
      if (!ok) return;
    }
    setResolvingId(reportId);
    try {
      await ApiService.resolveNewsReport(reportId, action);
      setNewsReports((liste) =>
        liste.map((r) =>
          r.id === reportId
            ? { ...r, status: "resolved" as const, resolvedAction: action }
            : r,
        ),
      );
      if (action === "news_rejected" && eintrag?.targetType === "news") {
        updateNewsItem(eintrag.targetId, {
          status: "rejected",
          rejectionReason: eintrag.reason,
        });
      }
      notify(
        action === "none"
          ? t("news.reportsResolveKeepDone", lang)
          : t("news.reportsResolveRemoveDone", lang),
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setResolvingId(null);
    }
  }

  async function handleRejectSubmit() {
    if (!rejectNewsId || !rejectNewsReason.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await ApiService.rejectNews(rejectNewsId, rejectNewsReason.trim());
      updateNewsItem(rejectNewsId, {
        status: "rejected",
        rejectionReason: rejectNewsReason.trim(),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Nachricht konnte nicht abgelehnt werden.";
      notify(t("common.error", lang), message);
    } finally {
      setRejectNewsId(null);
      setRejectNewsReason("");
    }
  }

  async function handleDelete(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await ApiService.deleteNews(id);
      removeNewsItem(id);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    }
  }

  function handleEdit(item: NewsItem) {
    setEditItem(item);
    setEditTitle(item.title);
    setEditSummary(item.summary);
    setEditContent(item.content);
    setEditIsMeeting(!!item.meetingAt);
    if (item.meetingAt) {
      setEditMeetingDate(new Date(item.meetingAt));
      setEditMeetingStartTime(fmtTimeOnly(item.meetingAt));
      setEditMeetingEndTime(
        item.meetingEndAt ? fmtTimeOnly(item.meetingEndAt) : "",
      );
      setEditMeetingLocation(item.meetingLocation ?? "");
    }
    setEditMeetingNotify(!!item.meetingNotifyOnSignup);
  }

  // Liefert den Ziffernstrom fuer die Zeitfelder, nicht "HH:MM" — der State
  // haelt nur Ziffern, formatiert wird erst in der Anzeige.
  function fmtTimeOnly(iso: string): string {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  }

  async function handleEditSubmit() {
    if (!editItem || !editTitle.trim() || !editContent.trim()) return;
    if (editIsMeeting && (editStartZeitFehler || editEndeZeitFehler)) {
      notify(t("common.error", lang), t("news.meetingInvalidTime", lang));
      return;
    }
    setEditSubmitting(true);
    const meeting = editIsMeeting
      ? {
          meetingAt: dateWithTime(
            editMeetingDate,
            editMeetingStartTime,
          ).toISOString(),
          meetingEndAt: editMeetingEndTime
            ? dateWithTime(editMeetingDate, editMeetingEndTime).toISOString()
            : null,
          meetingLocation: editMeetingLocation.trim() || null,
          meetingNotifyOnSignup: editMeetingNotify,
        }
      : {
          meetingAt: null as string | null,
          meetingEndAt: null as string | null,
          meetingLocation: null as string | null,
        };
    try {
      const updated = await ApiService.editNews(editItem.id, {
        title: editTitle,
        summary: editSummary || editContent.substring(0, 80) + "...",
        content: editContent,
        ...meeting,
      });
      updateNewsItem(editItem.id, updated);
      setEditItem(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleCreate() {
    if (!newTitle.trim() || !newContent.trim()) return;
    if (isMeeting && (startZeitFehler || endeZeitFehler)) {
      notify(t("common.error", lang), t("news.meetingInvalidTime", lang));
      return;
    }
    setSubmitting(true);
    try {
      const item = await ApiService.createNews({
        title: newTitle,
        summary: newSummary || newContent.substring(0, 80) + "...",
        content: newContent,
        category: "announcement",
        author: user
          ? `${user.firstName} ${user.lastName}`
          : t("common.unknown", lang),
        authorId: user?.id ?? "",
        ...buildMeetingPayload(),
      });
      addNewsItem(item);
      setNewTitle("");
      setNewSummary("");
      setNewContent("");
      setIsMeeting(false);
      setMeetingLocation("");
      setMeetingStartTime("1500");
      setMeetingEndTime("");
      setMeetingNotify(false);
      setShowCreate(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("common.error", lang),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignup(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const updated = await ApiService.signupNews(id);
      updateNewsItem(id, {
        meetingSignups: updated.meetingSignups,
        signedUp: true,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : "Anmeldung fehlgeschlagen",
      );
    }
  }

  async function handleUnsign(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const updated = await ApiService.unsignNews(id);
      updateNewsItem(id, {
        meetingSignups: updated.meetingSignups,
        signedUp: false,
      });
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : "Abmeldung fehlgeschlagen",
      );
    }
  }

  async function handleToggleNotify(id: string, enabled: boolean) {
    try {
      const updated = await ApiService.setMeetingNotify(id, enabled);
      updateNewsItem(id, {
        meetingNotifyOnSignup: updated.meetingNotifyOnSignup,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error
          ? err.message
          : "Einstellung konnte nicht gespeichert werden",
      );
    }
  }

  // Der aktive Chip muss beim Oeffnen vollstaendig sichtbar sein. Ohne das
  // kann die Reihe in einer angescrollten Position stehen und die erste Pille
  // ist links angeschnitten.
  useEffect(() => {
    const x = Math.max(0, aktiverChipX.current - 8);
    filterScrollRef.current?.scrollTo({ x, animated: false });
  }, [filter]);

  const filtered = news.filter((n) => {
    if (filter === "all") {
      return n.status === "approved" || n.authorId === user?.id || canModerate;
    }
    if (filter === "pending")
      return n.status === "pending" && (n.authorId === user?.id || canModerate);
    if (filter === "rejected")
      return (
        n.status === "rejected" && (n.authorId === user?.id || canModerate)
      );
    return n.status === filter;
  });

  const unread = news.filter(
    (n) => n.status === "approved" && !n.isRead,
  ).length;
  // Ungueltig ist nur, was auch getippt wurde: ein leeres Feld ist waehrend der
  // Eingabe in Ordnung und wird erst beim Absenden zum Fehler.
  const startZeitFehler = isMeeting && zeitZuHHMM(meetingStartTime) === null;
  const endeZeitFehler =
    isMeeting &&
    meetingEndTime.length > 0 &&
    zeitZuHHMM(meetingEndTime) === null;
  const editStartZeitFehler =
    editIsMeeting && zeitZuHHMM(editMeetingStartTime) === null;
  const editEndeZeitFehler =
    editIsMeeting &&
    editMeetingEndTime.length > 0 &&
    zeitZuHHMM(editMeetingEndTime) === null;

  const filterScrollRef = useRef<ScrollView>(null);
  const aktiverChipX = useRef(0);

  const listPadding = useListPadding();
  const { scrollHandler, kopfStil } = useScrollKopf();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        data={filtered}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{
          ...listPadding,
          gap: 0,
          flexGrow: 1,
        }}
        contentInsetAdjustmentBehavior="never"
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        ListHeaderComponent={
          <View>
            {unread > 0 && (
              <View style={styles.unreadRow}>
                <Text style={[styles.unreadHint, { color: theme.tint }]}>
                  {unread} {t("news.unread", lang)}
                </Text>
                <Pressable
                  onPress={handleMarkAllRead}
                  disabled={markingAll}
                  style={({ pressed }) => [
                    styles.markAllWrap,
                    { opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 },
                  ]}
                >
                  <GlassSurface
                    variant="segment"
                    theme={theme}
                    dunkel={dunkel}
                    rand
                    style={styles.markAllBtn}
                  >
                    {markingAll ? (
                      <ActivityIndicator size="small" color={theme.tintDark} />
                    ) : (
                      <Text
                        style={[styles.markAllText, { color: theme.tintDark }]}
                      >
                        {t("news.markAllRead", lang)}
                      </Text>
                    )}
                  </GlassSurface>
                </Pressable>
              </View>
            )}

            {/* Die Reihe zieht sich ueber die volle Breite, damit die Chips beim
                Scrollen unter dem Seitenrand durchlaufen statt an einer Kante
                abzuschneiden; der Rand steckt im contentContainerStyle. Der
                aktive Chip wird beim Oeffnen ganz sichtbar gemacht — sonst kann
                die Reihe angescrollt stehen und die erste Pille ist halbiert. */}
            <ScrollView
              ref={filterScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[
                styles.filterScroll,
                {
                  marginLeft: -listPadding.paddingLeft,
                  marginRight: -listPadding.paddingRight,
                },
              ]}
              contentContainerStyle={{
                paddingLeft: listPadding.paddingLeft,
                paddingRight: listPadding.paddingRight,
              }}
            >
              {(["all", "approved", "pending", "rejected"] as const).map(
                (f) => {
                  const label =
                    f === "all"
                      ? t("news.allArticles", lang)
                      : f === "approved"
                        ? t("news.filterApproved", lang)
                        : f === "pending"
                          ? t("news.filterPending", lang)
                          : t("news.filterRejected", lang);
                  return (
                    <Pressable
                      key={f}
                      testID={`news-filter-${f}`}
                      onPress={() => setFilter(f)}
                      onLayout={(e) => {
                        if (f === filter)
                          aktiverChipX.current = e.nativeEvent.layout.x;
                      }}
                      style={styles.filterPillWrap}
                    >
                      {/* Der aktive Chip bleibt deckend in der Akzentfarbe — Glas
                        auf Glas nimmt ihm die Auszeichnung als aktiver Filter. */}
                      <GlassSurface
                        variant="chip"
                        theme={theme}
                        dunkel={dunkel}
                        deckend={filter === f}
                        fallbackColor={
                          filter === f ? theme.tint : theme.backgroundTertiary
                        }
                        style={styles.filterPill}
                        rand
                      >
                        <Text
                          style={[
                            styles.filterPillText,
                            {
                              color:
                                filter === f ? "#fff" : theme.textSecondary,
                            },
                          ]}
                        >
                          {label}
                        </Text>
                      </GlassSurface>
                    </Pressable>
                  );
                },
              )}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          !newsLoading ? (
            <View style={styles.empty}>
              <AppIcon
                weight="semibold"
                sf="newspaper"
                ion="newspaper-outline"
                size={52}
                color={theme.textTertiary}
              />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {t("news.noNews", lang)}
              </Text>
            </View>
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}>
              <GlassLoader
                size={140}
                color={theme.tint}
                dark={istDunklesThema(theme.background)}
              />
            </View>
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.tint}
            progressViewOffset={listPadding.paddingTop}
          />
        }
        renderItem={({ item }) => (
          <NewsCard
            item={item}
            canModerate={canModerate}
            isOwner={item.authorId === user?.id}
            userId={user?.id}
            onMarkRead={handleMarkRead}
            onApprove={handleApprove}
            onReject={handleReject}
            onDelete={handleDelete}
            onEdit={handleEdit}
            onSignup={handleSignup}
            onUnsign={handleUnsign}
            onToggleNotify={handleToggleNotify}
            onReport={handleReport}
            onReportReply={handleReportReply}
            theme={theme}
            lang={lang}
            dunkel={dunkel}
          />
        )}
        showsVerticalScrollIndicator={false}
      />
      <ScreenHeader
        title={t("news.title", lang)}
        stil={kopfStil}
        theme={theme}
        lang={lang}
        dunkel={dunkel}
        actions={
          <>
            {canReportView && (
              <Pressable
                testID="news-reports"
                onPress={openReports}
                accessibilityRole="button"
                accessibilityLabel={t("news.reportsTitle", lang)}
                hitSlop={8}
              >
                <View style={styles.iconBtn}>
                  <AppIcon
                    sf="flag"
                    ion="flag-outline"
                    size={20}
                    color={theme.tint}
                  />
                </View>
              </Pressable>
            )}
            <Pressable
              testID="news-add"
              onPress={() => setShowCreate(true)}
              accessibilityRole="button"
              accessibilityLabel={t("news.newArticle", lang)}
              hitSlop={8}
            >
              <View style={styles.iconBtn}>
                <AppIcon sf="plus" ion="add" size={20} color={theme.tint} />
              </View>
            </Pressable>
          </>
        }
      />
      {/* Create Modal */}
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
              {t("news.newArticle", lang)}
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
              placeholder={t("news.newsTitle", lang)}
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
            />
            <TextInput
              value={newSummary}
              onChangeText={setNewSummary}
              placeholder={t("news.summary", lang)}
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
            />
            <TextInput
              value={newContent}
              onChangeText={setNewContent}
              placeholder={t("news.content", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={6}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  height: 120,
                  textAlignVertical: "top",
                },
              ]}
            />
            <View
              style={[
                styles.meetingToggleRow,
                {
                  borderColor: isMeeting ? "#8B5CF6" : theme.inputBorder,
                  backgroundColor: isMeeting
                    ? withAlpha("#8B5CF6", 0.08)
                    : theme.inputBackground,
                },
              ]}
            >
              <AppIcon
                weight="semibold"
                sf="calendar"
                ion="calendar"
                size={18}
                color={isMeeting ? "#8B5CF6" : theme.textTertiary}
              />
              <Text
                style={[
                  styles.meetingToggleText,
                  { color: isMeeting ? "#8B5CF6" : theme.text },
                ]}
              >
                {t("news.meetingToggle", lang)}
              </Text>
              <Switch
                value={isMeeting}
                onValueChange={(wert) => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setIsMeeting(wert);
                }}
                trackColor={{ true: "#8B5CF6", false: theme.cardBorder }}
                thumbColor="#fff"
                accessibilityLabel={t("news.meetingToggle", lang)}
              />
            </View>

            {isMeeting && (
              <View style={styles.meetingForm}>
                <DatePickerField
                  value={meetingDate}
                  onChange={setMeetingDate}
                  label={t("news.meetingStart", lang)}
                />
                <View style={styles.timeRow}>
                  <View
                    style={[
                      styles.textInWrap,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.meetingTimeLabel,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {t("news.meetingStart", lang)}
                    </Text>
                    <TextInput
                      value={zeitAnzeige(meetingStartTime)}
                      onChangeText={(text) =>
                        setMeetingStartTime(zeitZiffern(text))
                      }
                      testID="meeting-start-time"
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                  <View
                    style={[
                      styles.textInWrap,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.meetingTimeLabel,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {t("news.meetingEnd", lang)}
                    </Text>
                    <TextInput
                      value={zeitAnzeige(meetingEndTime)}
                      onChangeText={(text) =>
                        setMeetingEndTime(zeitZiffern(text))
                      }
                      testID="meeting-end-time"
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                </View>
                {(startZeitFehler || endeZeitFehler) && (
                  <Text
                    testID="meeting-time-error"
                    style={[styles.zeitFehler, { color: theme.danger }]}
                  >
                    {t("news.meetingInvalidTime", lang)}
                  </Text>
                )}
                <TextInput
                  value={meetingLocation}
                  onChangeText={setMeetingLocation}
                  placeholder={t("news.meetingLocationPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[
                    styles.textIn,
                    {
                      backgroundColor: theme.inputBackground,
                      borderColor: theme.inputBorder,
                      color: theme.text,
                    },
                  ]}
                />
                <View style={styles.meetingNotifyToggle}>
                  <AppIcon
                    weight="semibold"
                    sf={meetingNotify ? "bell.fill" : "bell.slash"}
                    ion={
                      meetingNotify
                        ? "notifications"
                        : "notifications-off-outline"
                    }
                    size={18}
                    color={meetingNotify ? "#8B5CF6" : theme.textTertiary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.meetingToggleText,
                        { color: meetingNotify ? "#8B5CF6" : theme.text },
                      ]}
                    >
                      {t("news.meetingNotify", lang)}
                    </Text>
                    <Text style={[styles.hint, { color: theme.textTertiary }]}>
                      {t("news.meetingNotifyHint", lang)}
                    </Text>
                  </View>
                  <Switch
                    value={meetingNotify}
                    onValueChange={setMeetingNotify}
                    trackColor={{ true: "#8B5CF6", false: theme.cardBorder }}
                    thumbColor="#fff"
                    accessibilityLabel={t("news.meetingNotify", lang)}
                  />
                </View>
              </View>
            )}

            <Text style={[styles.hint, { color: theme.textTertiary }]}>
              {t("news.submitHint", lang)}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={handleCreate}
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: theme.tint }]}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {t("news.submit", lang)}
                </Text>
              )}
            </Pressable>
          </KeyboardAwareScrollView>
        </View>
      </Modal>{" "}
      {/* Report Modal (Melden) */}
      <Modal
        visible={!!reportTarget}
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
              {reportTarget?.kind === "reply"
                ? t("news.replyReportTitle", lang)
                : t("news.reportTitle", lang)}
            </Text>
            <Pressable onPress={() => setReportTarget(null)}>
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
              placeholder={
                reportTarget?.kind === "reply"
                  ? t("news.replyReportPlaceholder", lang)
                  : t("news.reportReasonPlaceholder", lang)
              }
              placeholderTextColor={theme.textTertiary}
              maxLength={500}
              multiline
              numberOfLines={4}
              style={[
                styles.textIn,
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
              disabled={!reportReason.trim() || reportSubmitting}
              style={[styles.submitBtn, { backgroundColor: theme.tint }]}
            >
              {reportSubmitting ? (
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
      {/* Report-Queue (Mods) */}
      <Modal
        visible={showReports}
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
              {t("news.reportsTitle", lang)}
            </Text>
            <Pressable onPress={() => setShowReports(false)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          {reportsLoading ? (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <GlassLoader
                size={120}
                color={theme.tint}
                dark={istDunklesThema(theme.background)}
              />
            </View>
          ) : (
            <FlatList
              data={newsReports}
              keyExtractor={(r) => r.id}
              contentContainerStyle={{ padding: 20, gap: 12 }}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text
                  style={[styles.reportsEmpty, { color: theme.textTertiary }]}
                >
                  {t("news.reportsEmpty", lang)}
                </Text>
              }
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.reportsRow,
                    { borderBottomColor: theme.cardBorder },
                  ]}
                >
                  <View style={styles.reportsHeadRow}>
                    <Text
                      style={[styles.reportsTitle, { color: theme.text }]}
                      numberOfLines={1}
                    >
                      {item.targetType === "reply"
                        ? t("news.replyReportBtn", lang)
                        : item.targetType === "chat_message"
                          ? t("chat.reportTitle", lang)
                          : ""}{" "}
                      {meldeVorschau(item)}
                    </Text>
                    <Text
                      style={[
                        styles.reportsState,
                        {
                          color:
                            item.status === "open"
                              ? "#F97316"
                              : theme.textTertiary,
                        },
                      ]}
                    >
                      {item.status === "open"
                        ? t("news.reportsOpen", lang)
                        : t("news.reportsResolved", lang)}
                    </Text>
                  </View>
                  <Text style={[styles.reportsReason, { color: theme.text }]}>
                    {item.reason}
                  </Text>
                  <Text
                    style={[styles.reportsMeta, { color: theme.textTertiary }]}
                  >
                    {item.reporter
                      ? t("news.reportsFrom", lang).replace(
                          "{name}",
                          item.reporter,
                        )
                      : ""}{" "}
                    ·{" "}
                    {new Date(item.createdAt).toLocaleDateString(
                      lang === "de" ? "de-DE" : "en-GB",
                    )}
                  </Text>
                  {item.status === "open" && (
                    <View style={styles.resolveRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={resolvingId === item.id}
                        onPress={() => resolveReport(item.id, "none")}
                        style={({ pressed }) => [
                          styles.resolveBtn,
                          {
                            backgroundColor: theme.backgroundTertiary,
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.resolveBtnText, { color: theme.text }]}
                        >
                          {t("news.reportsResolveKeep", lang)}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={resolvingId === item.id}
                        onPress={() =>
                          resolveReport(
                            item.id,
                            item.targetType === "news"
                              ? "news_rejected"
                              : "content_removed",
                          )
                        }
                        style={({ pressed }) => [
                          styles.resolveBtn,
                          {
                            backgroundColor: withAlpha("#EF4444", 0.14),
                            opacity: pressed ? 0.85 : 1,
                          },
                        ]}
                      >
                        {resolvingId === item.id ? (
                          <ActivityIndicator size="small" color="#EF4444" />
                        ) : (
                          <Text
                            style={[
                              styles.resolveBtnText,
                              { color: "#EF4444" },
                            ]}
                          >
                            {t("news.reportsResolveRemove", lang)}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  )}
                </View>
              )}
            />
          )}
        </View>
      </Modal>
      {/* Reject Modal */}
      <Modal
        visible={!!rejectNewsId}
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
              {t("news.rejectTitle", lang)}
            </Text>
            <Pressable onPress={() => setRejectNewsId(null)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            contentContainerStyle={{ padding: 20, gap: 14 }}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={rejectNewsReason}
              onChangeText={setRejectNewsReason}
              placeholder={t("news.rejectPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={4}
              style={[
                styles.textIn,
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
              onPress={handleRejectSubmit}
              disabled={!rejectNewsReason.trim()}
              style={[styles.submitBtn, { backgroundColor: theme.danger }]}
            >
              <Text style={styles.submitBtnText}>{t("news.reject", lang)}</Text>
            </Pressable>
          </KeyboardAwareScrollView>
        </View>
      </Modal>
      {/* Edit Modal */}
      <Modal
        visible={!!editItem}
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
              {t("news.editTitle", lang)}
            </Text>
            <Pressable onPress={() => setEditItem(null)}>
              <AppIcon sf="xmark" ion="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView
            contentContainerStyle={{ padding: 20, gap: 14 }}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={editTitle}
              onChangeText={setEditTitle}
              placeholder={t("news.newsTitle", lang)}
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
            />
            <TextInput
              value={editSummary}
              onChangeText={setEditSummary}
              placeholder={t("news.summary", lang)}
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                },
              ]}
            />
            <TextInput
              value={editContent}
              onChangeText={setEditContent}
              placeholder={t("news.content", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={6}
              style={[
                styles.textIn,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.text,
                  height: 120,
                  textAlignVertical: "top",
                },
              ]}
            />
            <View
              style={[
                styles.meetingToggleRow,
                {
                  borderColor: editIsMeeting ? "#8B5CF6" : theme.inputBorder,
                  backgroundColor: editIsMeeting
                    ? withAlpha("#8B5CF6", 0.08)
                    : theme.inputBackground,
                },
              ]}
            >
              <AppIcon
                weight="semibold"
                sf="calendar"
                ion="calendar"
                size={18}
                color={editIsMeeting ? "#8B5CF6" : theme.textTertiary}
              />
              <Text
                style={[
                  styles.meetingToggleText,
                  { color: editIsMeeting ? "#8B5CF6" : theme.text },
                ]}
              >
                {t("news.meetingToggle", lang)}
              </Text>
              <Switch
                value={editIsMeeting}
                onValueChange={(wert) => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setEditIsMeeting(wert);
                }}
                trackColor={{ true: "#8B5CF6", false: theme.cardBorder }}
                thumbColor="#fff"
                accessibilityLabel={t("news.meetingToggle", lang)}
              />
            </View>

            {editIsMeeting && (
              <View style={styles.meetingForm}>
                <DatePickerField
                  value={editMeetingDate}
                  onChange={setEditMeetingDate}
                  label={t("news.meetingStart", lang)}
                />
                <View style={styles.timeRow}>
                  <View
                    style={[
                      styles.textInWrap,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.meetingTimeLabel,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {t("news.meetingStart", lang)}
                    </Text>
                    <TextInput
                      value={zeitAnzeige(editMeetingStartTime)}
                      onChangeText={(text) =>
                        setEditMeetingStartTime(zeitZiffern(text))
                      }
                      testID="edit-meeting-start-time"
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                  <View
                    style={[
                      styles.textInWrap,
                      {
                        backgroundColor: theme.inputBackground,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.meetingTimeLabel,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {t("news.meetingEnd", lang)}
                    </Text>
                    <TextInput
                      value={zeitAnzeige(editMeetingEndTime)}
                      onChangeText={(text) =>
                        setEditMeetingEndTime(zeitZiffern(text))
                      }
                      testID="edit-meeting-end-time"
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                </View>
                {(editStartZeitFehler || editEndeZeitFehler) && (
                  <Text
                    testID="edit-meeting-time-error"
                    style={[styles.zeitFehler, { color: theme.danger }]}
                  >
                    {t("news.meetingInvalidTime", lang)}
                  </Text>
                )}
                <TextInput
                  value={editMeetingLocation}
                  onChangeText={setEditMeetingLocation}
                  placeholder={t("news.meetingLocationPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[
                    styles.textIn,
                    {
                      backgroundColor: theme.inputBackground,
                      borderColor: theme.inputBorder,
                      color: theme.text,
                    },
                  ]}
                />
                <View style={styles.meetingNotifyToggle}>
                  <AppIcon
                    weight="semibold"
                    sf={editMeetingNotify ? "bell.fill" : "bell.slash"}
                    ion={
                      editMeetingNotify
                        ? "notifications"
                        : "notifications-off-outline"
                    }
                    size={18}
                    color={editMeetingNotify ? "#8B5CF6" : theme.textTertiary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.meetingToggleText,
                        { color: editMeetingNotify ? "#8B5CF6" : theme.text },
                      ]}
                    >
                      {t("news.meetingNotify", lang)}
                    </Text>
                    <Text style={[styles.hint, { color: theme.textTertiary }]}>
                      {t("news.meetingNotifyHint", lang)}
                    </Text>
                  </View>
                  <Switch
                    value={editMeetingNotify}
                    onValueChange={setEditMeetingNotify}
                    trackColor={{ true: "#8B5CF6", false: theme.cardBorder }}
                    thumbColor="#fff"
                    accessibilityLabel={t("news.meetingNotify", lang)}
                  />
                </View>
              </View>
            )}

            <Text style={[styles.hint, { color: theme.textTertiary }]}>
              {t("news.editSubmitHint", lang)}
            </Text>
            <Pressable
              onPress={handleEditSubmit}
              disabled={editSubmitting}
              style={[styles.submitBtn, { backgroundColor: "#8B5CF6" }]}
            >
              {editSubmitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>
                  {t("news.resubmit", lang)}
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
  heading: { fontSize: 28, fontWeight: "700" },
  unreadHint: { fontSize: 13, fontWeight: "400" },
  unreadRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  headerBtns: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  markAllWrap: { borderRadius: 12, overflow: "hidden" },
  markAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  markAllText: { fontSize: 13, fontWeight: "500" },
  filterScroll: { marginBottom: 8 },
  filterPillWrap: { marginRight: 8 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: GLASS.chip.radius,
    overflow: "hidden",
  },
  filterPillText: { fontSize: 13, fontWeight: "500" },
  card: { padding: 14, gap: 8 },
  cardWrap: { marginBottom: 12 },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  catBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  catText: { fontSize: 11, fontWeight: "600" },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  chipText: { fontSize: 11, fontWeight: "600" },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  deleteIconBtn: { marginLeft: "auto" as any, padding: 4 },
  title: { fontSize: 16, fontWeight: "700" },
  summary: { fontSize: 13, fontWeight: "400", lineHeight: 18 },
  content: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
    paddingTop: 8,
    borderTopWidth: 1,
    marginTop: 4,
  },
  rejectionBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
    borderRadius: 8,
  },
  rejectionText: { fontSize: 12, fontWeight: "400", color: "#EF4444", flex: 1 },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  author: { fontSize: 11, fontWeight: "400" },
  footerActions: { flexDirection: "row", gap: 6 },
  smallBtnWrap: { borderRadius: 12, overflow: "hidden" },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 5, alignItems: "center" },
  smallBtnFilled: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: "center",
  },
  smallBtnText: { fontSize: 11, fontWeight: "600" },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: "600" },
  modal: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  textIn: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    fontSize: 15,
    fontWeight: "400",
  },
  hint: { fontSize: 12, fontWeight: "400" },
  submitBtn: { paddingVertical: 15, borderRadius: 12, alignItems: "center" },
  submitBtnText: { fontSize: 16, fontWeight: "600", color: "#fff" },
  meetingToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  meetingToggleText: { fontSize: 14, fontWeight: "600", flex: 1 },
  meetingForm: { gap: 12 },
  timeRow: { flexDirection: "row", gap: 10 },
  zeitFehler: { fontSize: 12, fontWeight: "400", marginTop: -4 },
  textInWrap: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  meetingTimeLabel: { fontSize: 11, fontWeight: "400", marginBottom: 2 },
  textInNoBorder: { fontSize: 15, fontWeight: "500", padding: 0 },
  meetingNotifyToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  meetingBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  meetingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meetingText: { fontSize: 13, fontWeight: "500", flex: 1 },
  meetingActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 2,
  },
  meetingSignBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  meetingSignText: { fontSize: 13, fontWeight: "700" },
  meetingCountBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 4,
  },
  meetingCountText: { fontSize: 12, fontWeight: "500" },
  meetingNotifyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 2,
  },
  meetingNotifyText: { fontSize: 11, fontWeight: "500" },
  participantList: {
    gap: 2,
    paddingTop: 2,
    borderTopWidth: 1,
    borderTopColor: "rgba(128,128,128,0.15)",
  },
  participantText: { fontSize: 12, fontWeight: "400", lineHeight: 17 },
  meetingEndedRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meetingEndedText: { fontSize: 11, fontWeight: "500" },
  reportsRow: { paddingVertical: 12, gap: 6, borderBottomWidth: 1 },
  reportsHeadRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  reportsTitle: { flex: 1, fontSize: 15, fontWeight: "600" },
  reportsState: { fontSize: 12, fontWeight: "600" },
  reportsReason: { fontSize: 13, lineHeight: 19 },
  reportsMeta: { fontSize: 12 },
  reportsEmpty: { fontSize: 14, textAlign: "center", paddingTop: 40 },
  resolveRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  resolveBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 10,
  },
  resolveBtnText: { fontSize: 14, fontWeight: "600" },
  smallBtnActive: { borderWidth: 1, borderColor: "rgba(128,128,128,0.25)" },
  replySection: {
    marginTop: 8,
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  replyEmpty: { fontSize: 12, fontStyle: "italic" },
  replyRow: { gap: 2 },
  replyMeta: { fontSize: 11 },
  replyAuthor: { fontWeight: "700" },
  replyTime: { fontWeight: "400" },
  replyText: { fontSize: 13, lineHeight: 18 },
  replyActions: { flexDirection: "row", gap: 14, marginTop: 2 },
  replyAction: { fontSize: 11, fontWeight: "600" },
  replyComposer: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  replyInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 13,
    maxHeight: 96,
  },
  replySendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
