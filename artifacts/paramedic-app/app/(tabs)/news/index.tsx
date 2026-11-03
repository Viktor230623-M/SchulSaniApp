import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  type GestureResponderEvent,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { useListPadding, useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { FilterButton } from "@/components/FilterButton";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { GlassSurface } from "@/components/GlassSurface";
import { GLASS } from "@/constants/glass";
import { GlassLoader } from "@/components/GlassLoader";
import { DatePickerField } from "@/components/DatePickerField";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { zeitAnzeige, zeitZiffern, zeitZuHHMM } from "@/utils/zeit";
import { getTheme, type ThemeColors, istDunklesThema, withAlpha } from "@/constants/theme";
import type { AppLanguage, NewsItem, NewsStatus } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";

type Filter = "all" | NewsStatus;
type NewsErrorKey =
  | "news.markReadError"
  | "news.markAllReadError"
  | "news.approveError"
  | "news.deleteError"
  | "news.meetingSignupError"
  | "news.meetingSignoutError"
  | "news.meetingNotifyError";

function fmtMeetingWhen(item: NewsItem, lang: AppLanguage): string {
  if (!item.meetingAt) return "";
  const start = new Date(item.meetingAt);
  const dateStr = start.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    weekday: "short", day: "2-digit", month: "2-digit",
  });
  const startTime = `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`;
  if (item.meetingEndAt) {
    const end = new Date(item.meetingEndAt);
    const endTime = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
    return t("news.meetingRange", lang).replace("{date}", dateStr).replace("{start}", startTime).replace("{end}", endTime);
  }
  return t("news.meetingAt", lang).replace("{date}", dateStr).replace("{time}", startTime);
}

function categoryConfig(cat: NewsItem["category"], tint: string, lang: AppLanguage) {
  return {
    announcement: { label: t("news.catAnnouncement", lang), icon: "megaphone-outline" as const, color: "#3B82F6" },
    training: { label: t("news.catTraining", lang), icon: "fitness-outline" as const, color: "#8B5CF6" },
    update: { label: t("news.catUpdate", lang), icon: "refresh-outline" as const, color: tint },
    alert: { label: t("news.catAlert", lang), icon: "alert-circle-outline" as const, color: "#EF4444" },
  }[cat];
}

function StatusChip({ status, lang, textColor }: { status: NewsStatus; lang: AppLanguage; textColor: string }) {
  const cfg = {
    pending: { label: t("news.statusPending", lang), color: "#F97316" },
    approved: { label: t("news.statusApproved", lang), color: "#22C55E" },
    rejected: { label: t("news.statusRejected", lang), color: "#EF4444" },
  }[status];
  return (
    <View style={[styles.chip, { backgroundColor: withAlpha(cfg.color, 0.14) }]}>
      <Text style={[styles.chipText, { color: textColor }]}>{cfg.label}</Text>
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
  theme: ThemeColors;
  lang: AppLanguage;
}

function NewsCard({
  item, canModerate, isOwner, userId,
  onMarkRead, onApprove, onReject, onDelete, onEdit,
  onSignup, onUnsign, onToggleNotify,
  theme, lang,
}: NewsCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const cat = categoryConfig(item.category, theme.action, lang);
  const purpleText = istDunklesThema(theme.background) ? "#C4B5FD" : "#6D28D9";
  const purpleAction = "#6D28D9";
  const canDelete = isOwner || canModerate;
  const isMeeting = !!item.meetingAt;
  const meetingEnds = item.meetingEndAt ? new Date(item.meetingEndAt) : item.meetingAt ? new Date(item.meetingAt) : null;
  const meetingEnded = isMeeting && !!meetingEnds && meetingEnds.getTime() < Date.now();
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

  const title = localized(item, "title", lang, item.title);
  const summary = localized(item, "summary", lang, item.summary);
  const unread = item.status === "approved" && !item.isRead;
  const statusLabel = t(item.status === "approved" ? "news.statusApproved" : item.status === "pending" ? "news.statusPending" : "news.statusRejected", lang);
  const toggleExpanded = () => setExpanded((current) => !current);
  const handleCardAction = (event: GestureResponderEvent, action: () => void) => {
    event.stopPropagation();
    action();
  };

  return (
    <Pressable
      accessible={false}
      onPress={toggleExpanded}
      style={[
        styles.card,
        appleCardStyle(theme),
        { borderColor: unread ? theme.action : theme.cardBorder },
      ]}
    >
      <View style={styles.cardHeader}>
        <Pressable
          onPress={(event) => handleCardAction(event, toggleExpanded)}
          accessibilityRole="button"
          accessibilityLabel={[
            title,
            summary,
            cat.label,
            statusLabel,
            item.status === "approved" ? t(unread ? "news.unreadStatus" : "news.readStatus", lang) : null,
          ].filter(Boolean).join(". ")}
          accessibilityHint={t(expanded ? "news.collapseHint" : "news.expandHint", lang)}
          accessibilityState={{ expanded }}
          style={({ pressed }) => [styles.cardMain, { opacity: pressed ? 0.84 : 1 }]}
        >
          <View style={styles.cardRow}>
            <View style={[styles.catBadge, { backgroundColor: withAlpha(cat.color, 0.14) }]}>
              <Ionicons name={cat.icon} size={12} color={cat.color} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.catText, { color: theme.text }]}>{cat.label}</Text>
            </View>
            <StatusChip status={item.status} lang={lang} textColor={theme.text} />
            {unread && (
              <View
                style={styles.unreadMarker}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Ionicons name="mail-unread-outline" size={13} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              </View>
            )}
          </View>
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
          <Text style={[styles.summary, { color: theme.textSecondary }]}>{summary}</Text>
        </Pressable>
        {canDelete && (
          <Pressable
            onPress={(event) => handleCardAction(event, handleDelete)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("news.deleteArticle", lang)}
            style={[styles.deleteIconBtn, { borderColor: theme.cardBorder }]}
          >
            <Ionicons name="trash-outline" size={15} color={theme.textSecondary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          </Pressable>
        )}
      </View>

      {isMeeting && (
        <View style={[styles.meetingBox, { backgroundColor: withAlpha("#8B5CF6", 0.08), borderColor: "#8B5CF6" + "33" }]}>
          <View style={styles.meetingRow}>
            <Ionicons name="calendar" size={15} color="#8B5CF6" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Text style={[styles.meetingText, { color: theme.text }]}>{fmtMeetingWhen(item, lang)}</Text>
          </View>
          {item.meetingLocation ? (
            <View style={styles.meetingRow}>
              <Ionicons name="location-outline" size={15} color="#8B5CF6" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.meetingText, { color: theme.textSecondary }]}>{item.meetingLocation}</Text>
            </View>
          ) : null}
          {item.status === "approved" && !meetingEnded && (
            <View style={styles.meetingActions}>
              <Pressable
                accessibilityRole="button"
                onPress={(event) => handleCardAction(event, () => (item.signedUp ? onUnsign(item.id) : onSignup(item.id)))}
                style={[
                  styles.meetingSignBtn,
                  { backgroundColor: item.signedUp ? theme.backgroundTertiary : purpleAction, borderColor: purpleAction },
                ]}
              >
                <Ionicons name={item.signedUp ? "checkmark-circle" : "person-add"} size={14} color={item.signedUp ? theme.text : "#FFFFFF"} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.meetingSignText, { color: item.signedUp ? theme.text : "#FFFFFF" }]}>
                  {item.signedUp ? t("news.meetingSignOut", lang) : t("news.meetingSignUp", lang)}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showParticipants }}
                onPress={(event) => handleCardAction(event, () => setShowParticipants(!showParticipants))}
                hitSlop={8}
                style={styles.meetingCountBtn}
              >
                <Text style={[styles.meetingCountText, { color: theme.textSecondary }]}>
                  {t("news.meetingParticipants", lang).replace("{n}", String(participants.length))}
                </Text>
                <Ionicons name={showParticipants ? "chevron-up" : "chevron-down"} size={13} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              </Pressable>
            </View>
          )}
          {isOwner && item.status === "approved" && (
            <Pressable
              onPress={(event) => handleCardAction(event, () => onToggleNotify(item.id, !item.meetingNotifyOnSignup))}
              accessibilityRole="button"
              accessibilityLabel={t("news.meetingNotify", lang)}
              accessibilityHint={t(item.meetingNotifyOnSignup ? "news.meetingNotifyOff" : "news.meetingNotifyOn", lang)}
              accessibilityState={{ selected: item.meetingNotifyOnSignup }}
              hitSlop={8}
              style={styles.meetingNotifyRow}
            >
              <Ionicons name={item.meetingNotifyOnSignup ? "notifications" : "notifications-off-outline"} size={13} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.meetingNotifyText, { color: theme.textTertiary }]}>
                {item.meetingNotifyOnSignup ? t("news.meetingNotifyOn", lang) : t("news.meetingNotifyOff", lang)}
              </Text>
            </Pressable>
          )}
          {showParticipants && (
            <View style={styles.participantList}>
              {participants.length === 0 ? (
                <Text style={[styles.participantText, { color: theme.textTertiary }]}>{t("news.noParticipants", lang)}</Text>
              ) : (
                participants.map((p) => (
                  <Text key={p.userId} style={[styles.participantText, { color: theme.textSecondary }]}>
                    {p.userId === userId ? `${p.name} ${t("news.meetingYou", lang)}` : p.name}
                  </Text>
                ))
              )}
            </View>
          )}
          {meetingEnded && (
            <View style={styles.meetingEndedRow}>
              <Ionicons name="time-outline" size={13} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.meetingEndedText, { color: theme.textTertiary }]}>{t("news.meetingEnded", lang)}</Text>
            </View>
          )}
        </View>
      )}

      {expanded && (
        <Text style={[styles.content, { color: theme.text, borderTopColor: theme.cardBorder }]}>
          {localized(item, "content", lang, item.content)}
        </Text>
      )}

      {item.rejectionReason && (
        <View style={[styles.rejectionBox, { backgroundColor: withAlpha("#EF4444", 0.1) }]}>
          <Ionicons name="alert-circle" size={13} color="#EF4444" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={styles.rejectionText}>
            {canModerate
              ? `${t("news.statusRejected", lang)}: ${item.rejectionReason}`
              : `${t("news.rejectedAuthorPrefix", lang)}: ${item.rejectionReason} – ${t("news.rejectedAuthorHint", lang)}`}
          </Text>
        </View>
      )}

      <View style={styles.cardFooter}>
        <Text style={[styles.author, { color: theme.textSecondary }]}>
          {item.author} · {new Date(item.publishedAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB")}
        </Text>
        <View style={styles.footerActions}>
          {item.status === "approved" && !item.isRead && (
            <Pressable
              onPress={(event) => handleCardAction(event, () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onMarkRead(item.id); })}
              accessibilityRole="button"
              accessibilityLabel={t("news.markRead", lang)}
              style={[styles.smallBtn, { borderColor: theme.action }]}
            >
              <Text style={[styles.smallBtnText, { color: theme.action }]}>{t("news.markRead", lang)}</Text>
            </Pressable>
          )}
          {canModerate && item.status === "pending" && (
            <>
              <Pressable
                onPress={(event) => handleCardAction(event, () => onReject(item.id))}
                accessibilityRole="button"
                accessibilityLabel={t("news.reject", lang)}
                style={[styles.smallBtn, { borderColor: theme.danger }]}
              >
                <Text style={[styles.smallBtnText, { color: theme.danger }]}>{t("news.reject", lang)}</Text>
              </Pressable>
              <Pressable
                onPress={(event) => handleCardAction(event, () => onApprove(item.id))}
                accessibilityRole="button"
                accessibilityLabel={t("news.approve", lang)}
                style={[styles.smallBtn, { borderColor: theme.action, backgroundColor: theme.actionFill }]}
              >
                <Text style={[styles.smallBtnText, { color: theme.onAction }]}>{t("news.approve", lang)}</Text>
              </Pressable>
            </>
          )}
          {isOwner && item.status === "rejected" && (
            <Pressable
              onPress={(event) => handleCardAction(event, () => onEdit(item))}
              accessibilityRole="button"
              accessibilityLabel={t("common.edit", lang)}
              style={[styles.smallBtn, { borderColor: purpleText }]}
            >
              <Text style={[styles.smallBtnText, { color: purpleText }]}>{t("common.edit", lang)}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export default function NewsScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const newsContentMinHeight = windowWidth >= 760 ? 160 : 120;
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const purpleText = dunkel ? "#C4B5FD" : "#6D28D9";
  const purpleAction = "#6D28D9";
  const user = useAppStore((s) => s.user);
  const { news, newsLoading, setNews, setNewsLoading, updateNewsItem, addNewsItem, removeNewsItem } = useAppStore();

  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<NewsErrorKey | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [newContent, setNewContent] = useState("");
  const [focusedCreateField, setFocusedCreateField] = useState<"title" | "summary" | "content" | null>(null);
  const [focusedCreateMeetingField, setFocusedCreateMeetingField] = useState<"startTime" | "endTime" | "location" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState(false);
  const [editItem, setEditItem] = useState<NewsItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editContent, setEditContent] = useState("");
  const [focusedEditField, setFocusedEditField] = useState<"title" | "summary" | "content" | "startTime" | "endTime" | "location" | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState(false);
  const [rejectNewsId, setRejectNewsId] = useState<string | null>(null);
  const [rejectNewsReason, setRejectNewsReason] = useState("");
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [rejectError, setRejectError] = useState(false);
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

  function showActionError(errorKey: NewsErrorKey) {
    setActionError(errorKey);
    void notify(t("common.error", lang), t(errorKey, lang));
  }

  function dateWithTime(d: Date, ziffern: string): Date {
    const [h, m] = (zeitZuHHMM(ziffern) ?? "00:00").split(":").map(Number);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h ?? 0, m ?? 0);
  }

  function buildMeetingPayload() {
    if (!isMeeting) return {};
    const start = dateWithTime(meetingDate, meetingStartTime);
    const end = meetingEndTime ? dateWithTime(meetingDate, meetingEndTime) : null;
    return {
      meetingAt: start.toISOString(),
      meetingEndAt: end && end.getTime() > start.getTime() ? end.toISOString() : undefined,
      meetingLocation: meetingLocation.trim() || undefined,
      meetingNotifyOnSignup: meetingNotify,
    };
  }

  useEffect(() => { load(); }, []);

  async function load() {
    setNewsLoading(true);
    setLoadError(false);
    try {
      const data = await ApiService.getNews();
      setNews(data);
    } catch {
      setLoadError(true);
    } finally {
      setNewsLoading(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleMarkRead(id: string) {
    setActionError(null);
    try {
      await ApiService.markNewsRead(id);
      updateNewsItem(id, { isRead: true });
    } catch {
      showActionError("news.markReadError");
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setActionError(null);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await ApiService.markAllNewsRead();
      news.forEach((n) => updateNewsItem(n.id, { isRead: true }));
    } catch {
      showActionError("news.markAllReadError");
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleApprove(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActionError(null);
    try {
      await ApiService.approveNews(id);
      updateNewsItem(id, { status: "approved" });
    } catch {
      showActionError("news.approveError");
    }
  }

  function handleReject(id: string) {
    setRejectNewsId(id);
    setRejectNewsReason("");
    setRejectError(false);
  }

  async function handleRejectSubmit() {
    if (!rejectNewsId || !rejectNewsReason.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRejectSubmitting(true);
    try {
      await ApiService.rejectNews(rejectNewsId, rejectNewsReason.trim());
      updateNewsItem(rejectNewsId, { status: "rejected", rejectionReason: rejectNewsReason.trim() });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setRejectNewsId(null);
      setRejectNewsReason("");
    } catch {
      setRejectError(true);
    } finally {
      setRejectSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActionError(null);
    try {
      await ApiService.deleteNews(id);
      removeNewsItem(id);
    } catch {
      showActionError("news.deleteError");
    }
  }

  function handleEdit(item: NewsItem) {
    setEditError(false);
    setEditItem(item);
    setEditTitle(item.title);
    setEditSummary(item.summary);
    setEditContent(item.content);
    setEditIsMeeting(!!item.meetingAt);
    if (item.meetingAt) {
      setEditMeetingDate(new Date(item.meetingAt));
      setEditMeetingStartTime(fmtTimeOnly(item.meetingAt));
      setEditMeetingEndTime(item.meetingEndAt ? fmtTimeOnly(item.meetingEndAt) : "");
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
    setEditError(false);
    const meeting = editIsMeeting
      ? {
          meetingAt: dateWithTime(editMeetingDate, editMeetingStartTime).toISOString(),
          meetingEndAt: editMeetingEndTime ? dateWithTime(editMeetingDate, editMeetingEndTime).toISOString() : null,
          meetingLocation: editMeetingLocation.trim() || null,
          meetingNotifyOnSignup: editMeetingNotify,
        }
      : { meetingAt: null as string | null, meetingEndAt: null as string | null, meetingLocation: null as string | null };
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
    } catch {
      setEditError(true);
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
    setCreateError(false);
    try {
      const item = await ApiService.createNews({
        title: newTitle,
        summary: newSummary || newContent.substring(0, 80) + "...",
        content: newContent,
        category: "announcement",
        author: user ? `${user.firstName} ${user.lastName}` : t("common.unknown", lang),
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
    } catch {
      setCreateError(true);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignup(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActionError(null);
    try {
      const updated = await ApiService.signupNews(id);
      updateNewsItem(id, { meetingSignups: updated.meetingSignups, signedUp: true });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      showActionError("news.meetingSignupError");
    }
  }

  async function handleUnsign(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActionError(null);
    try {
      const updated = await ApiService.unsignNews(id);
      updateNewsItem(id, { meetingSignups: updated.meetingSignups, signedUp: false });
    } catch {
      showActionError("news.meetingSignoutError");
    }
  }

  async function handleToggleNotify(id: string, enabled: boolean) {
    setActionError(null);
    try {
      const updated = await ApiService.setMeetingNotify(id, enabled);
      updateNewsItem(id, { meetingNotifyOnSignup: updated.meetingNotifyOnSignup });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      showActionError("news.meetingNotifyError");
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
    if (filter === "pending") return n.status === "pending" && (n.authorId === user?.id || canModerate);
    if (filter === "rejected") return n.status === "rejected" && (n.authorId === user?.id || canModerate);
    return n.status === filter;
  });

  const unread = news.filter((n) => n.status === "approved" && !n.isRead).length;
  // Ungueltig ist nur, was auch getippt wurde: ein leeres Feld ist waehrend der
  // Eingabe in Ordnung und wird erst beim Absenden zum Fehler.
  const startZeitFehler = isMeeting && zeitZuHHMM(meetingStartTime) === null;
  const endeZeitFehler = isMeeting && meetingEndTime.length > 0 && zeitZuHHMM(meetingEndTime) === null;
  const createFormValid = Boolean(newTitle.trim() && newContent.trim()) && !(isMeeting && (startZeitFehler || endeZeitFehler));
  const createSubmitDisabled = submitting || !createFormValid;
  const editStartZeitFehler = editIsMeeting && zeitZuHHMM(editMeetingStartTime) === null;
  const editEndeZeitFehler =
    editIsMeeting && editMeetingEndTime.length > 0 && zeitZuHHMM(editMeetingEndTime) === null;

  const filterScrollRef = useRef<ScrollView>(null);
  const aktiverChipX = useRef(0);

  const listPadding = useListPadding();
  const contentPadding = useTabListPadding();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        data={filtered}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 10,
          flexGrow: 1,
          alignItems: "stretch",
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={styles.contentColumn}>
            {loadError && (
              <View accessibilityRole="alert" style={[styles.errorNotice, { backgroundColor: withAlpha(theme.danger, 0.1), borderColor: withAlpha(theme.danger, 0.5) }]}>
                <Text style={[styles.errorNoticeText, { color: theme.text }]}>{t("news.loadError", lang)}</Text>
                <Text style={[styles.errorNoticeText, { color: theme.textSecondary }]}>{t("news.loadErrorDesc", lang)}</Text>
                <Pressable
                  onPress={load}
                  disabled={newsLoading}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  accessibilityState={{ disabled: newsLoading, busy: newsLoading }}
                  style={[styles.retryButton, { borderColor: theme.action }]}
                >
                  <Text style={[styles.retryText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            )}
            {actionError && (
              <Text accessibilityRole="alert" style={[styles.actionError, { color: theme.dangerText }]}>
                {t(actionError, lang)}
              </Text>
            )}
            <TabScreenHeader
              title={t("news.title", lang)}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              subtitle={
                unread > 0 ? (
                  <Text style={[styles.unreadHint, { color: theme.action }]}>
                    {unread} {t("news.unread", lang)}
                  </Text>
                ) : null
              }
              actions={
                <>
                  <HeaderIconButton
                    icon="notifications-outline"
                    testID="news-notifications-web"
                    onPress={() => router.push("/(tabs)/news/notifications")}
                    accessibilityLabel={t("tabs.notifications", lang)}
                  />
                  {unread > 0 && (
                    <Pressable
                      onPress={handleMarkAllRead}
                      disabled={markingAll}
                      accessibilityRole="button"
                      accessibilityLabel={t("news.markAllRead", lang)}
                      accessibilityState={{ disabled: markingAll, busy: markingAll }}
                      style={({ pressed }) => [styles.markAllBtn, { backgroundColor: theme.card, borderColor: theme.action, opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 }]}
                    >
                      {markingAll
                        ? <ActivityIndicator size="small" color={theme.action} />
                        : <Text style={[styles.markAllText, { color: theme.action }]}>{t("news.markAllRead", lang)}</Text>
                      }
                    </Pressable>
                  )}
                  <HeaderIconButton
                    icon="add"
                    tone="accent"
                    testID="news-add"
                    onPress={() => setShowCreate(true)}
                    accessibilityLabel={t("news.newArticle", lang)}
                  />
                  <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
                </>
              }
            />

            {Platform.OS !== "web" && (
              <View
                style={[
                  styles.contentActions,
                  windowWidth < 760 && styles.compactContentActions,
                  windowWidth < 760 && { borderTopColor: theme.cardBorder },
                ]}
              >
                {unread > 0 && (
                  <Pressable
                    onPress={handleMarkAllRead}
                    disabled={markingAll}
                    accessibilityRole="button"
                    accessibilityLabel={t("news.markAllRead", lang)}
                    accessibilityState={{ disabled: markingAll, busy: markingAll }}
                    style={({ pressed }) => [styles.markAllBtn, { backgroundColor: theme.card, borderColor: theme.action, opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 }]}
                  >
                    {markingAll ? <ActivityIndicator size="small" color={theme.action} /> : (
                      <View style={styles.markAllContent}>
                        <Ionicons name="checkmark-done" size={16} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                        <Text style={[styles.markAllText, { color: theme.action }]}>{t("news.markAllRead", lang)}</Text>
                      </View>
                    )}
                  </Pressable>
                )}
                <HeaderIconButton testID="news-notifications" onPress={() => router.push("/(tabs)/news/notifications")} accessibilityLabel={t("tabs.notifications", lang)} icon="notifications-outline" />
                <HeaderIconButton testID="news-add" onPress={() => setShowCreate(true)} accessibilityLabel={t("news.newArticle", lang)} icon="add" tone="accent" />
                <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
              </View>
            )}

            {Platform.OS !== "web" && unread > 0 && (
              <Text style={[styles.unreadHint, { color: theme.action, marginBottom: 8 }]}>
                {unread} {t("news.unread", lang)}
              </Text>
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
              style={[styles.filterScroll, { marginLeft: -listPadding.paddingLeft, marginRight: -listPadding.paddingRight }]}
              contentContainerStyle={{ paddingLeft: listPadding.paddingLeft, paddingRight: listPadding.paddingRight, gap: 8 }}
            >
              {(["all", "approved", "pending", "rejected"] as const).map((f) => {
                const label = f === "all" ? t("news.allArticles", lang) : f === "approved" ? t("news.filterApproved", lang) : f === "pending" ? t("news.filterPending", lang) : t("news.filterRejected", lang);
                return (
                  <FilterButton
                    key={f}
                    testID={`news-filter-${f}`}
                    label={label}
                    accessibilityLabel={filter === f ? `${label}, ${t("news.filterSelected", lang)}` : label}
                    selected={filter === f}
                    accessibilityRole="button"
                    onPress={() => setFilter(f)}
                    theme={theme}
                    onLayout={(e) => {
                      if (f === filter) aktiverChipX.current = e.nativeEvent.layout.x;
                    }}
                  />
                );
              })}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          !newsLoading && !loadError ? (
            <View style={styles.empty}>
              <Ionicons name="newspaper-outline" size={52} color={theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("news.noNews", lang)}</Text>
            </View>
          ) : newsLoading ? (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} /></View>
          ) : null
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.action} />}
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
            theme={theme}
            lang={lang}
          />
        )}
        showsVerticalScrollIndicator
      />

      {/* Create Modal */}
      <Modal
        visible={showCreate}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => { if (!submitting) setShowCreate(false); }}
      >
        <KeyboardAvoidingView
          accessibilityViewIsModal
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modal, { backgroundColor: theme.background }]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <View accessible accessibilityRole="header" accessibilityLabel={t("news.newArticle", lang)}>
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{t("news.newArticle", lang)}</Text>
            </View>
            <Pressable onPress={() => setShowCreate(false)} disabled={submitting} accessibilityRole="button" accessibilityLabel={t("common.close", lang)} accessibilityState={{ disabled: submitting }} hitSlop={10}>
              <Ionicons name="close" size={24} color={theme.text} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
            <View style={styles.formScrollHint}>
              <Ionicons name="arrow-down" size={14} color={theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.hint, { color: theme.textSecondary }]}>{t("news.formScrollHint", lang)}</Text>
            </View>
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.newsTitle", lang)}</Text>
              <TextInput
                value={newTitle}
                onChangeText={setNewTitle}
                onFocus={() => setFocusedCreateField("title")}
                onBlur={() => setFocusedCreateField(null)}
                accessibilityLabel={t("news.newsTitle", lang)}
                style={[styles.textIn, styles.textInLabeled, { backgroundColor: theme.inputBackground, borderColor: focusedCreateField === "title" ? purpleText : theme.inputBorder, borderWidth: focusedCreateField === "title" ? 2 : 1, color: theme.text }]}
              />
            </View>
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.summary", lang)}</Text>
              <TextInput
                value={newSummary}
                onChangeText={setNewSummary}
                onFocus={() => setFocusedCreateField("summary")}
                onBlur={() => setFocusedCreateField(null)}
                accessibilityLabel={t("news.summary", lang)}
                style={[styles.textIn, styles.textInLabeled, { backgroundColor: theme.inputBackground, borderColor: focusedCreateField === "summary" ? purpleText : theme.inputBorder, borderWidth: focusedCreateField === "summary" ? 2 : 1, color: theme.text }]}
              />
            </View>
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.content", lang)}</Text>
              <TextInput
                value={newContent}
                onChangeText={setNewContent}
                onFocus={() => setFocusedCreateField("content")}
                onBlur={() => setFocusedCreateField(null)}
                accessibilityLabel={t("news.content", lang)}
                multiline
                numberOfLines={6}
                style={[styles.textIn, { backgroundColor: theme.inputBackground, borderColor: focusedCreateField === "content" ? purpleText : theme.inputBorder, borderWidth: focusedCreateField === "content" ? 2 : 1, color: theme.text, minHeight: newsContentMinHeight, textAlignVertical: "top" }]}
              />
            </View>
            <View style={[styles.meetingToggleRow, { borderColor: isMeeting ? purpleText : theme.inputBorder, backgroundColor: isMeeting ? withAlpha(purpleText, 0.08) : theme.inputBackground }]}>
              <Ionicons name="calendar" size={18} color={isMeeting ? purpleText : theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.meetingToggleText, { color: isMeeting ? purpleText : theme.text }]}>
                {t("news.meetingToggle", lang)}
              </Text>
              <Switch
                value={isMeeting}
                onValueChange={(wert) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setIsMeeting(wert); }}
                trackColor={{ true: purpleAction, false: theme.cardBorder }}
                thumbColor="#fff"
                accessibilityLabel={t("news.meetingToggle", lang)}
              />
            </View>

            {isMeeting && (
              <View style={styles.meetingForm}>
                <DatePickerField value={meetingDate} onChange={setMeetingDate} label={t("news.meetingStart", lang)} />
                <View style={styles.timeRow}>
                  <View style={[styles.textInWrap, { backgroundColor: theme.inputBackground, borderColor: focusedCreateMeetingField === "startTime" ? purpleText : theme.inputBorder, borderWidth: focusedCreateMeetingField === "startTime" ? 2 : 1 }]}>
                    <Text style={[styles.meetingTimeLabel, { color: theme.textTertiary }]}>{t("news.meetingStart", lang)}</Text>
                    <TextInput
                      value={zeitAnzeige(meetingStartTime)}
                      onChangeText={(text) => setMeetingStartTime(zeitZiffern(text))}
                      onFocus={() => setFocusedCreateMeetingField("startTime")}
                      onBlur={() => setFocusedCreateMeetingField(null)}
                      testID="meeting-start-time"
                      accessibilityLabel={t("news.meetingStartTime", lang)}
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.textInWrap, { backgroundColor: theme.inputBackground, borderColor: focusedCreateMeetingField === "endTime" ? purpleText : theme.inputBorder, borderWidth: focusedCreateMeetingField === "endTime" ? 2 : 1 }]}>
                    <Text style={[styles.meetingTimeLabel, { color: theme.textTertiary }]}>{t("news.meetingEnd", lang)}</Text>
                    <TextInput
                      value={zeitAnzeige(meetingEndTime)}
                      onChangeText={(text) => setMeetingEndTime(zeitZiffern(text))}
                      onFocus={() => setFocusedCreateMeetingField("endTime")}
                      onBlur={() => setFocusedCreateMeetingField(null)}
                      testID="meeting-end-time"
                      accessibilityLabel={t("news.meetingEndTime", lang)}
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
                  <Text testID="meeting-time-error" accessibilityRole="alert" style={[styles.zeitFehler, { color: theme.danger }]}>
                    {t("news.meetingInvalidTime", lang)}
                  </Text>
                )}
                <TextInput
                  value={meetingLocation}
                  onChangeText={setMeetingLocation}
                  onFocus={() => setFocusedCreateMeetingField("location")}
                  onBlur={() => setFocusedCreateMeetingField(null)}
                  accessibilityLabel={t("news.meetingLocation", lang)}
                  placeholder={t("news.meetingLocationPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.textIn, { backgroundColor: theme.inputBackground, borderColor: focusedCreateMeetingField === "location" ? purpleText : theme.inputBorder, borderWidth: focusedCreateMeetingField === "location" ? 2 : 1, color: theme.text }]}
                />
                <View style={styles.meetingNotifyToggle}>
                  <Ionicons name={meetingNotify ? "notifications" : "notifications-off-outline"} size={18} color={meetingNotify ? purpleText : theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.meetingToggleText, { color: meetingNotify ? purpleText : theme.text }]}>{t("news.meetingNotify", lang)}</Text>
                    <Text style={[styles.hint, { color: theme.textTertiary }]}>{t("news.meetingNotifyHint", lang)}</Text>
                  </View>
                  <Switch
                    value={meetingNotify}
                    onValueChange={setMeetingNotify}
                    trackColor={{ true: purpleAction, false: theme.cardBorder }}
                    thumbColor="#fff"
                    accessibilityLabel={t("news.meetingNotify", lang)}
                  />
                </View>
              </View>
            )}

          </ScrollView>
          <View style={[styles.formFooter, { borderTopColor: theme.cardBorder, backgroundColor: theme.background }]}>
            <Text style={[styles.hint, { color: theme.textTertiary }]}>{t("news.submitHint", lang)}</Text>
            {createError && <Text accessibilityRole="alert" style={[styles.actionError, { color: theme.dangerText }]}>{t("news.createError", lang)}</Text>}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: createSubmitDisabled, busy: submitting }}
              onPress={handleCreate}
              disabled={createSubmitDisabled}
              style={[
                styles.submitBtn,
                createSubmitDisabled && styles.submitBtnDisabled,
                {
                  backgroundColor: createSubmitDisabled ? theme.inputBackground : theme.actionFill,
                  borderColor: theme.inputBorder,
                },
              ]}
            >
              {submitting ? <ActivityIndicator color={theme.textSecondary} /> : <Text style={[styles.submitBtnText, createSubmitDisabled && { color: theme.textSecondary }]}>{t("news.submit", lang)}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject Modal */}
      <Modal
        visible={!!rejectNewsId}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => { if (!rejectSubmitting) setRejectNewsId(null); }}
      >
        <KeyboardAvoidingView
          accessibilityViewIsModal
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modal, { backgroundColor: theme.background }]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <View accessible accessibilityRole="header" accessibilityLabel={t("news.rejectTitle", lang)}>
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{t("news.rejectTitle", lang)}</Text>
            </View>
            <Pressable onPress={() => setRejectNewsId(null)} disabled={rejectSubmitting} accessibilityRole="button" accessibilityLabel={t("common.close", lang)} accessibilityState={{ disabled: rejectSubmitting }} hitSlop={10}>
              <Ionicons name="close" size={24} color={theme.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
            {rejectError && <Text accessibilityRole="alert" style={[styles.actionError, { color: theme.dangerText }]}>{t("news.rejectError", lang)}</Text>}
            <Text accessible={false} style={[styles.formLabel, { color: theme.text }]}>{t("news.rejectReason", lang)}</Text>
            <TextInput
              value={rejectNewsReason}
              onChangeText={setRejectNewsReason}
              accessibilityLabel={t("news.rejectReason", lang)}
              placeholder={t("news.rejectPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={4}
              style={[styles.textIn, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text, height: 120, textAlignVertical: "top" }]}
            />
            <Pressable
              onPress={handleRejectSubmit}
              disabled={!rejectNewsReason.trim() || rejectSubmitting}
              accessibilityRole="button"
              accessibilityLabel={t("news.reject", lang)}
              accessibilityState={{ disabled: !rejectNewsReason.trim() || rejectSubmitting, busy: rejectSubmitting }}
              style={[styles.submitBtn, { backgroundColor: theme.danger }]}
            >
              {rejectSubmitting ? <ActivityIndicator color={theme.onAction} /> : <Text style={styles.submitBtnText}>{t("news.reject", lang)}</Text>}
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Modal */}
      <Modal
        visible={!!editItem}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => { if (!editSubmitting) setEditItem(null); }}
      >
        <KeyboardAvoidingView
          accessibilityViewIsModal
          testID="edit-meeting-form"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modal, { backgroundColor: theme.background }]}
        >
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>{t("news.editTitle", lang)}</Text>
            <Pressable onPress={() => setEditItem(null)} disabled={editSubmitting} accessibilityRole="button" accessibilityLabel={t("common.close", lang)} accessibilityState={{ disabled: editSubmitting }} hitSlop={10}>
              <Ionicons name="close" size={24} color={theme.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.newsTitle", lang)}</Text>
              <TextInput
                value={editTitle}
                onChangeText={setEditTitle}
                onFocus={() => setFocusedEditField("title")}
                onBlur={() => setFocusedEditField(null)}
                accessibilityLabel={t("news.newsTitle", lang)}
                style={[styles.textIn, styles.textInLabeled, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "title" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "title" ? 2 : 1, color: theme.text }]}
              />
            </View>
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.summary", lang)}</Text>
              <TextInput
                value={editSummary}
                onChangeText={setEditSummary}
                onFocus={() => setFocusedEditField("summary")}
                onBlur={() => setFocusedEditField(null)}
                accessibilityLabel={t("news.summary", lang)}
                style={[styles.textIn, styles.textInLabeled, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "summary" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "summary" ? 2 : 1, color: theme.text }]}
              />
            </View>
            <View style={styles.formField}>
              <Text style={[styles.formLabel, { color: theme.text }]}>{t("news.content", lang)}</Text>
              <TextInput
                value={editContent}
                onChangeText={setEditContent}
                onFocus={() => setFocusedEditField("content")}
                onBlur={() => setFocusedEditField(null)}
                accessibilityLabel={t("news.content", lang)}
                multiline
                numberOfLines={6}
                style={[styles.textIn, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "content" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "content" ? 2 : 1, color: theme.text, height: 120, textAlignVertical: "top" }]}
              />
            </View>
            <View style={[styles.meetingToggleRow, { borderColor: editIsMeeting ? purpleText : theme.inputBorder, backgroundColor: editIsMeeting ? withAlpha(purpleText, 0.08) : theme.inputBackground }]}>
              <Ionicons name="calendar" size={18} color={editIsMeeting ? purpleText : theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.meetingToggleText, { color: editIsMeeting ? purpleText : theme.text }]}>
                {t("news.meetingToggle", lang)}
              </Text>
              <Switch
                value={editIsMeeting}
                onValueChange={(wert) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditIsMeeting(wert); }}
                trackColor={{ true: purpleAction, false: theme.cardBorder }}
                thumbColor="#fff"
                accessibilityLabel={t("news.meetingToggle", lang)}
              />
            </View>

            {editIsMeeting && (
              <View style={styles.meetingForm}>
                <DatePickerField value={editMeetingDate} onChange={setEditMeetingDate} label={t("news.meetingStart", lang)} />
                <View style={styles.timeRow}>
                  <View style={[styles.textInWrap, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "startTime" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "startTime" ? 2 : 1 }]}>
                    <Text style={[styles.meetingTimeLabel, { color: theme.textTertiary }]}>{t("news.meetingStart", lang)}</Text>
                    <TextInput
                      value={zeitAnzeige(editMeetingStartTime)}
                      onChangeText={(text) => setEditMeetingStartTime(zeitZiffern(text))}
                      onFocus={() => setFocusedEditField("startTime")}
                      onBlur={() => setFocusedEditField(null)}
                      testID="edit-meeting-start-time"
                      accessibilityLabel={t("news.meetingStartTime", lang)}
                      placeholder="HH:MM"
                      placeholderTextColor={theme.textTertiary}
                      style={[styles.textInNoBorder, { color: theme.text }]}
                      autoCapitalize="none"
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                  <View style={[styles.textInWrap, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "endTime" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "endTime" ? 2 : 1 }]}>
                    <Text style={[styles.meetingTimeLabel, { color: theme.textTertiary }]}>{t("news.meetingEnd", lang)}</Text>
                    <TextInput
                      value={zeitAnzeige(editMeetingEndTime)}
                      onChangeText={(text) => setEditMeetingEndTime(zeitZiffern(text))}
                      onFocus={() => setFocusedEditField("endTime")}
                      onBlur={() => setFocusedEditField(null)}
                      testID="edit-meeting-end-time"
                      accessibilityLabel={t("news.meetingEndTime", lang)}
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
                  <Text testID="edit-meeting-time-error" accessibilityRole="alert" style={[styles.zeitFehler, { color: theme.danger }]}>
                    {t("news.meetingInvalidTime", lang)}
                  </Text>
                )}
                <TextInput
                  value={editMeetingLocation}
                  onChangeText={setEditMeetingLocation}
                  onFocus={() => setFocusedEditField("location")}
                  onBlur={() => setFocusedEditField(null)}
                  testID="edit-meeting-location"
                  accessibilityLabel={t("news.meetingLocation", lang)}
                  placeholder={t("news.meetingLocationPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.textIn, { backgroundColor: theme.inputBackground, borderColor: focusedEditField === "location" ? purpleText : theme.inputBorder, borderWidth: focusedEditField === "location" ? 2 : 1, color: theme.text }]}
                />
                <View style={styles.meetingNotifyToggle}>
                  <Ionicons name={editMeetingNotify ? "notifications" : "notifications-off-outline"} size={18} color={editMeetingNotify ? purpleText : theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.meetingToggleText, { color: editMeetingNotify ? purpleText : theme.text }]}>{t("news.meetingNotify", lang)}</Text>
                    <Text style={[styles.hint, { color: theme.textTertiary }]}>{t("news.meetingNotifyHint", lang)}</Text>
                  </View>
                  <Switch
                    value={editMeetingNotify}
                    onValueChange={setEditMeetingNotify}
                    trackColor={{ true: purpleAction, false: theme.cardBorder }}
                    thumbColor="#fff"
                    accessibilityLabel={t("news.meetingNotify", lang)}
                  />
                </View>
              </View>
            )}

          </ScrollView>
          <View testID="edit-form-footer" style={[styles.formFooter, { borderTopColor: theme.cardBorder, backgroundColor: theme.background }]}>
            <Text style={[styles.hint, { color: theme.textTertiary }]}>{t("news.editSubmitHint", lang)}</Text>
            {editError && <Text accessibilityRole="alert" style={[styles.actionError, { color: theme.dangerText }]}>{t("news.editError", lang)}</Text>}
            <Pressable
              testID="edit-submit"
              accessibilityRole="button"
              accessibilityState={{ disabled: editSubmitting, busy: editSubmitting }}
              onPress={handleEditSubmit}
              disabled={editSubmitting}
              style={[styles.submitBtn, { backgroundColor: purpleAction }]}
            >
              {editSubmitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitBtnText}>{t("news.resubmit", lang)}</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  unreadHint: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  contentActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  compactContentActions: { marginTop: 12, marginBottom: 4, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  markAllBtn: { minHeight: 44, maxWidth: "100%", flexShrink: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, borderWidth: 1 },
  markAllContent: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  markAllText: { fontSize: 13, fontFamily: "Inter_500Medium", flexShrink: 1, textAlign: "center" },
  filterScroll: { marginBottom: 8 },
  contentColumn: { width: "100%", maxWidth: 760, alignSelf: "center" },
  card: { width: "100%", maxWidth: 760, alignSelf: "center", padding: 14, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cardMain: { flex: 1, minWidth: 0, gap: 8 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  catBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  catText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  chipText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  unreadMarker: { minWidth: 24, minHeight: 24, alignItems: "center", justifyContent: "center" },
  deleteIconBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1 },
  title: { fontSize: 16, fontFamily: "Inter_700Bold" },
  summary: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  content: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 22, paddingTop: 8, borderTopWidth: 2, marginTop: 4 },
  rejectionBox: { flexDirection: "row", alignItems: "center", gap: 6, padding: 8, borderRadius: 8 },
  rejectionText: { fontSize: 12, fontFamily: "Inter_400Regular", color: "#EF4444", flex: 1 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  author: { fontSize: 12, fontFamily: "Inter_400Regular" },
  footerActions: { flexDirection: "row", gap: 6 },
  smallBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  smallBtnText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  errorNotice: { width: "100%", gap: 8, padding: 14, borderWidth: 1, borderRadius: 12, marginBottom: 8 },
  errorNoticeText: { fontSize: 14, lineHeight: 20, fontFamily: "Inter_400Regular" },
  retryButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 14, borderWidth: 1, borderRadius: 10 },
  retryText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  actionError: { fontSize: 14, lineHeight: 20, fontFamily: "Inter_500Medium", paddingVertical: 6 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  modal: { flex: 1 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  textIn: { padding: 14, borderRadius: 12, borderWidth: 1, fontSize: 15, fontFamily: "Inter_400Regular" },
  textInLabeled: { minHeight: 48 },
  formField: { gap: 6 },
  formScrollHint: { flexDirection: "row", alignItems: "center", gap: 6 },
  formLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  formFooter: { gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, borderTopWidth: 1 },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular" },
  submitBtn: { paddingVertical: 15, borderRadius: 12, alignItems: "center" },
  submitBtnDisabled: { borderWidth: 1 },
  submitBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: "#fff" },
  meetingToggleRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    padding: 14, borderRadius: 12, borderWidth: 1,
  },
  meetingToggleText: { fontSize: 14, fontFamily: "Inter_600SemiBold", flex: 1 },
  meetingForm: { gap: 12 },
  timeRow: { flexDirection: "row", gap: 10 },
  zeitFehler: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: -4 },
  textInWrap: { flex: 1, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, borderRadius: 12, borderWidth: 1 },
  meetingTimeLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginBottom: 2 },
  textInNoBorder: { fontSize: 15, fontFamily: "Inter_500Medium", padding: 0 },
  meetingNotifyToggle: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingVertical: 4,
  },
  meetingBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  meetingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  meetingText: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  meetingActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 2 },
  meetingSignBtn: {
    minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
  },
  meetingSignText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  meetingCountBtn: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 8 },
  meetingCountText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  meetingNotifyRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  meetingNotifyText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  participantList: { gap: 2, paddingTop: 2, borderTopWidth: 1, borderTopColor: "rgba(128,128,128,0.15)" },
  participantText: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  meetingEndedRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meetingEndedText: { fontSize: 11, fontFamily: "Inter_500Medium" },
});
