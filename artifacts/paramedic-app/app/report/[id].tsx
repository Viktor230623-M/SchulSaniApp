import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DEFAULT_REPORT_VITALS,
  SECTION_KEYS,
  emptyReportContent,
  isVitalKey,
  normalizeReportContent,
  validateForCompletion,
  type AddendumKind,
  type ReportContentV2,
  type ReportIssue,
  type SectionKey,
  type VitalKey,
} from "@workspace/domain";
import { useTopPad } from "@/hooks/useTopPad";
import { GlassLoader } from "@/components/GlassLoader";
import ReportForm from "@/components/report/ReportForm";
import { FocusableReportInput } from "@/components/report/parts";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { IncidentReport } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { clearIncidentDraft, loadIncidentDraft, saveIncidentDraft } from "@/services/incidentDraftStore";
import { toBase64 } from "@/services/crypto/encoding";
import { renderReportPdf, type DecryptedReport } from "@/services/reportPdfClient";
import { has, useAppStore } from "@/store/useAppStore";

/** Lokaler Entwurf im V2-Format; aeltere lokale Entwuerfe sind flache V1-Felder. */
interface LocalDraftV2 {
  schemaVersion: 2;
  content: ReportContentV2;
  clientDraftId?: string;
  firstAid?: boolean;
}

function isLocalDraftV2(p: unknown): p is LocalDraftV2 {
  return typeof p === "object" && p !== null && (p as { schemaVersion?: unknown }).schemaVersion === 2
    && typeof (p as { content?: unknown }).content === "object";
}

export default function ReportScreen() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const usePersistentActions = windowWidth >= 600;
  const { id, missionId: paramMissionId, location: paramLocation, alarmAt } = useLocalSearchParams<{
    id: string;
    missionId?: string;
    location?: string;
    alarmAt?: string;
  }>();

  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const user = useAppStore((s) => s.user);
  const tr = (k: string) => t(`report.v2.${k}`, lang);
  const isNew = id === "new";
  const isLeadership = has("reports.read_all");
  const canWrite = has("reports.write") || isLeadership;
  const me = user ? { userId: user.id, name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "?" } : undefined;

  const [report, setReport] = useState<IncidentReport | null>(null);
  const [content, setContent] = useState<ReportContentV2>(() => {
    const c = emptyReportContent();
    c.incident.location = paramLocation || undefined;
    c.incident.occurredAt = alarmAt || new Date().toISOString();
    if (me) c.responders = [me];
    return c;
  });
  const [firstAid, setFirstAid] = useState<boolean | undefined>(undefined);
  const [vitalKeys, setVitalKeys] = useState<readonly VitalKey[]>(DEFAULT_REPORT_VITALS);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "complete" | "archive" | "discard">(null);
  const [clientDraftId, setClientDraftId] = useState(() => (isNew ? Crypto.randomUUID() : ""));
  const [localDraftStatus, setLocalDraftStatus] = useState<"restored" | "restoreError" | "restoreConflict" | "saveError" | "saved" | null>(null);
  const [localDraftRetrying, setLocalDraftRetrying] = useState(false);
  const [addendumOpen, setAddendumOpen] = useState(false);
  const [addendumKind, setAddendumKind] = useState<AddendumKind>("addendum");
  const [addendumSection, setAddendumSection] = useState<SectionKey | undefined>(undefined);
  const [addendumText, setAddendumText] = useState("");
  const [discardReason, setDiscardReason] = useState("");
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [focusSection, setFocusSection] = useState<SectionKey | null>(null);
  const [focusIssue, setFocusIssue] = useState<ReportIssue | null>(null);
  const [focusRequestId, setFocusRequestId] = useState(0);
  const [stickyActionsHeight, setStickyActionsHeight] = useState(72);
  const hydrated = useRef(false);
  const localDraftStateKnown = useRef(false);
  const localDraftRestoreConflict = useRef(false);
  const userEditedReport = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);
  const sectionY = useRef<Partial<Record<SectionKey, number>>>({});

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let messageKey: string | undefined;
    if (localDraftStatus === "restoreError") messageKey = "draftRestoreFailed";
    else if (localDraftStatus === "restoreConflict") messageKey = "draftRestoreConflict";
    else if (localDraftStatus === "saveError") messageKey = "draftSaveFailed";
    if (!messageKey) return;
    AccessibilityInfo.announceForAccessibility(t(`report.${messageKey}`, lang));
  }, [lang, localDraftStatus]);

  const missionId = paramMissionId ?? report?.missionId ?? null;
  const linkedMissionTitle = useAppStore((s) => (missionId ? s.missions.find((m) => m.id === missionId)?.title : undefined));
  const isLocked = report?.status === "submitted";
  const isAuthor = report ? report.authorId === user?.id : true;
  const canEdit = !isLocked && canWrite && (isNew || isAuthor || isLeadership);
  const isProtected = !!report?.documentationRequired;
  const needsFirstAidAnswer = canEdit && !missionId && !isProtected;
  const check = useMemo(() => validateForCompletion(content), [content]);

  const [team, setTeam] = useState<{ userId: string; name: string }[]>([]);
  useEffect(() => {
    if (!canWrite) return;
    // Ohne Liste bleiben "Mich hinzufuegen" und freie Namen; kein Fehlerhinweis noetig.
    ApiService.getResponderCandidates().then(setTeam).catch(() => {});
  }, [canWrite]);

  useEffect(() => {
    ApiService.getReportVitals()
      .then((v) => setVitalKeys(v.filter(isVitalKey)))
      .catch(() => {});
  }, []);

  function applyLocalDraft(payload: unknown) {
    if (isLocalDraftV2(payload)) {
      setContent(payload.content);
      if (payload.firstAid !== undefined) setFirstAid(payload.firstAid);
      if (payload.clientDraftId) setClientDraftId(payload.clientDraftId);
    } else {
      setContent(normalizeReportContent(payload));
      const old = (payload as { clientDraftId?: unknown }).clientDraftId;
      if (typeof old === "string" && old) setClientDraftId(old);
    }
    localDraftStateKnown.current = true;
    setLocalDraftStatus("restored");
  }

  async function restoreLocalDraft(key: string) {
    if (!user?.id) {
      localDraftStateKnown.current = true;
      return;
    }
    const draft = await loadIncidentDraft(user.id, key);
    localDraftStateKnown.current = true;
    if (!draft) {
      setLocalDraftStatus(null);
      return;
    }
    if (userEditedReport.current) {
      localDraftRestoreConflict.current = true;
      setLocalDraftStatus("restoreConflict");
      return;
    }
    applyLocalDraft(draft.payload);
  }

  function markReportEdited() {
    userEditedReport.current = true;
    if (localDraftStatus === "restoreError") {
      localDraftRestoreConflict.current = true;
      setLocalDraftStatus("restoreConflict");
    }
    else if (localDraftStatus === "restored" || localDraftStatus === "saved") setLocalDraftStatus(null);
  }

  async function retryLocalDraftRestore() {
    if (!user?.id || localDraftRetrying || userEditedReport.current) return;
    setLocalDraftRetrying(true);
    try {
      await restoreLocalDraft(isNew ? "new" : id);
      if (localDraftStateKnown.current && !localDraftRestoreConflict.current) hydrated.current = true;
    } catch {
      if (userEditedReport.current) localDraftRestoreConflict.current = true;
      setLocalDraftStatus(userEditedReport.current ? "restoreConflict" : "restoreError");
    } finally {
      setLocalDraftRetrying(false);
    }
  }

  async function retryLocalDraftSave() {
    if (!user?.id || localDraftRetrying || !localDraftStateKnown.current) return;
    setLocalDraftRetrying(true);
    try {
      const payload: LocalDraftV2 = { schemaVersion: 2, content, clientDraftId: clientDraftId || undefined, firstAid };
      await saveIncidentDraft(user.id, isNew ? "new" : id, payload as never);
      setLocalDraftStatus("saved");
    } catch {
      setLocalDraftStatus("saveError");
    } finally {
      setLocalDraftRetrying(false);
    }
  }

  async function loadReport() {
    hydrated.current = false;
    localDraftStateKnown.current = false;
    localDraftRestoreConflict.current = false;
    userEditedReport.current = false;
    setLoadError(false);
    setLoading(true);
    setLocalDraftStatus(null);
    try {
      const r = await ApiService.getIncidentReport(id);
      setReport(r);
      setContent(r.content ?? emptyReportContent());
      if (r.status === "submitted") {
        if (user?.id) await clearIncidentDraft(user.id, id).catch(() => {});
        hydrated.current = true;
      } else {
        try {
          await restoreLocalDraft(id);
          if (localDraftStateKnown.current) hydrated.current = true;
        } catch {
          // A device draft failure must not hide a report that loaded from the server.
          // Keep autosave paused so this fallback content cannot overwrite that draft.
          if (userEditedReport.current) localDraftRestoreConflict.current = true;
          setLocalDraftStatus(userEditedReport.current ? "restoreConflict" : "restoreError");
        }
      }
    } catch {
      // Decryption and transport errors can contain implementation details.
      // Keep the report closed until a complete load succeeds.
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  function retryLoadReport() {
    hydrated.current = false;
    setReport(null);
    setLoadError(false);
    setLoading(true);
    void loadReport();
  }

  useEffect(() => {
    hydrated.current = false;
    localDraftStateKnown.current = false;
    localDraftRestoreConflict.current = false;
    userEditedReport.current = false;
    if (isNew) {
      restoreLocalDraft("new")
        .catch(() => {
          if (userEditedReport.current) localDraftRestoreConflict.current = true;
          setLocalDraftStatus(userEditedReport.current ? "restoreConflict" : "restoreError");
        })
        .finally(() => {
          if (localDraftStateKnown.current && !localDraftRestoreConflict.current) hydrated.current = true;
        });
      return;
    }
    void loadReport();
  }, [id, user?.id]);

  // Jede Eingabe landet nach kurzer Pause verschluesselt auf dem Geraet, damit
  // ein Absturz oder Funkloch nichts kostet.
  useEffect(() => {
    if (!hydrated.current || !canEdit || !user?.id) return;
    const timer = setTimeout(() => {
      const payload: LocalDraftV2 = { schemaVersion: 2, content, clientDraftId: clientDraftId || undefined, firstAid };
      saveIncidentDraft(user.id, isNew ? "new" : id, payload as never)
        .then(() => setLocalDraftStatus("saved"))
        .catch(() => setLocalDraftStatus("saveError"));
    }, 250);
    return () => clearTimeout(timer);
  }, [content, firstAid, canEdit, user?.id]);

  function handleReportContentChange(nextContent: ReportContentV2) {
    markReportEdited();
    setContent(nextContent);
  }

  function handleFirstAidChange(value: boolean) {
    markReportEdited();
    setFirstAid(value);
  }

  function issueLabel(issue: ReportIssue) {
    return tr(`issues.${issue.code}`);
  }

  function jumpTo(issue: ReportIssue) {
    setFocusSection(issue.section);
    setFocusIssue(issue);
    setFocusRequestId((requestId) => requestId + 1);
    const y = sectionY.current[issue.section];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, formY.current + y - 12), animated: true });
  }

  async function persist(): Promise<IncidentReport | null> {
    if (localDraftRestoreConflict.current) {
      const replaceConfirmed = await confirmAction({
        title: tr("draftReplaceConfirmTitle"),
        message: tr("draftReplaceConfirmMessage"),
        confirmLabel: tr("draftReplaceConfirm"),
        cancelLabel: t("common.cancel", lang),
        destructive: true,
      });
      if (!replaceConfirmed) return null;
      if (!user?.id) return null;
      try {
        const payload: LocalDraftV2 = { schemaVersion: 2, content, clientDraftId: clientDraftId || undefined, firstAid };
        await saveIncidentDraft(user.id, isNew ? "new" : id, payload as never);
        localDraftStateKnown.current = true;
        localDraftRestoreConflict.current = false;
        hydrated.current = true;
        setLocalDraftStatus("saved");
      } catch {
        setLocalDraftStatus("restoreConflict");
        await notify(t("common.error", lang), tr("draftConflictSaveBlocked"));
        return null;
      }
    }
    const documentationRequired = !!missionId || firstAid === true || isProtected;
    const saved = await ApiService.saveIncidentReportV2(isNew ? null : id, {
      content,
      missionId,
      clientDraftId: isNew ? clientDraftId : undefined,
      updatedAt: report?.updatedAt ?? undefined,
      documentationRequired: !missionId && documentationRequired ? true : undefined,
    });
    if (user?.id) await clearIncidentDraft(user.id, isNew ? "new" : id).catch(() => {});
    setReport(saved);
    setLocalDraftStatus(null);
    return saved;
  }

  async function handleSave() {
    if (needsFirstAidAnswer && firstAid === undefined) {
      notify(tr("firstAidQuestion"));
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setBusy("save");
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const saved = await persist();
      if (!saved) return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (isNew) router.replace(`/report/${saved.id}`);
      await notify(t("report.draftSaved", lang));
    } catch {
      notify(t("common.error", lang), tr("saveFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function handleComplete() {
    if (check.errors.length > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      await notify(tr("cannotComplete"), check.errors.map((e) => `• ${issueLabel(e)}`).join("\n"));
      jumpTo(check.errors[0]!);
      return;
    }
    const warnings = check.warnings.map((w) => `• ${issueLabel(w)}`).join("\n");
    const confirmed = await confirmAction({
      title: warnings ? tr("completeWithWarnings") : tr("completeConfirm"),
      message: warnings ? `${warnings}\n\n${tr("completeConfirmDesc")}` : tr("completeConfirmDesc"),
      confirmLabel: tr("complete"),
      cancelLabel: t("common.cancel", lang),
    });
    if (!confirmed) return;
    setBusy("complete");
    try {
      const saved = await persist();
      if (!saved) return;
      const done = await ApiService.submitIncidentReport(saved.id);
      setReport(done);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await notify(tr("completedSuccess"));
      if (isNew) router.replace(`/report/${saved.id}`);
      else await loadReport();
    } catch {
      notify(t("common.error", lang), tr("completeFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function handleArchive(archive: boolean) {
    if (!report) return;
    setBusy("archive");
    try {
      setReport(await ApiService.archiveIncidentReport(report.id, archive));
    } catch {
      notify(t("common.error", lang), tr("archiveFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function handleDiscard() {
    if (isNew) {
      if (user?.id) await clearIncidentDraft(user.id, "new").catch(() => {});
      router.back();
      return;
    }
    if (!report) return;
    if (isProtected && discardReason.trim().length < 3) {
      notify(tr("discardReason"));
      return;
    }
    const confirmed = await confirmAction({
      title: tr("discard"),
      message: tr("discardConfirm"),
      confirmLabel: tr("discard"),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!confirmed) return;
    setBusy("discard");
    try {
      await ApiService.discardIncidentReport(report.id, isProtected ? discardReason.trim() : undefined);
      if (user?.id) await clearIncidentDraft(user.id, report.id).catch(() => {});
      router.back();
    } catch {
      notify(t("common.error", lang), tr("discardFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function handleAddendum() {
    if (!report || !addendumText.trim()) return;
    try {
      const r = await ApiService.addReportAddendum(report.id, addendumText.trim(), {
        kind: addendumKind,
        section: addendumKind === "correction" ? addendumSection : undefined,
      });
      setReport(r);
      setAddendumText("");
      setAddendumOpen(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      notify(t("common.error", lang), tr("addendumFailed"));
    }
  }

  async function handleSharePdf() {
    try {
      // Das PDF entsteht nur auf dem Geraet aus dem entschluesselten Inhalt.
      const current = report ?? (await ApiService.getIncidentReport(id));
      const bytes = await renderReportPdf(current as DecryptedReport, lang);
      const filename = `Einsatzbericht-${current.id.slice(0, 8)}.pdf`;
      if (Platform.OS === "web") {
        const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }
      // cacheDirectory ist app-privat; das PDF verlaesst das Geraet nur ueber das Teilen-Menue.
      const dest = new File(Paths.cache, filename);
      dest.write(toBase64(bytes), { encoding: "base64" });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(dest.uri, { mimeType: "application/pdf" });
    } catch {
      notify(t("common.error", lang), tr("pdfFailed"));
    }
  }

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, alignItems: "center", justifyContent: "center" }]}>
        <GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} />
      </View>
    );
  }

  if (loadError && !isNew) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: topPad, paddingBottom: insets.bottom, paddingHorizontal: 20, justifyContent: "center" }]}>
        <View style={[styles.loadErrorCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View style={[styles.loadErrorIcon, { backgroundColor: `${theme.danger}18` }]}>
            <Ionicons
              name="alert-circle-outline"
              size={32}
              color={theme.dangerText}
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            />
          </View>
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={t("report.loadReportFailed", lang)}
          >
            <Text style={[styles.loadErrorTitle, { color: theme.text }]} accessible={false}>
              {t("report.loadReportFailed", lang)}
            </Text>
          </View>
          <Text style={[styles.loadErrorDescription, { color: theme.textSecondary }]} accessibilityRole="alert">
            {t("report.loadReportFailedDesc", lang)}
          </Text>
          <Pressable
            onPress={retryLoadReport}
            accessibilityRole="button"
            accessibilityLabel={t("common.retry", lang)}
            style={[styles.loadErrorPrimaryButton, { backgroundColor: theme.actionFill }]}
          >
            <Ionicons name="refresh" size={18} color={theme.onAction} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Text style={[styles.loadErrorPrimaryText, { color: theme.onAction }]}>{t("common.retry", lang)}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back", lang)}
            style={styles.loadErrorBackButton}
          >
            <Text style={[styles.loadErrorBackText, { color: theme.action }]}>{t("common.back", lang)}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const title = report?.missionTitle ?? linkedMissionTitle ?? content.title ?? (missionId ? undefined : t("report.walkinTitle", lang));
  const progress = tr("progress").replace("{done}", String(check.requiredDone)).replace("{total}", String(check.requiredTotal));
  const compactIssueGrid = windowWidth >= 820;
  const compactIntro = windowHeight < 960;
  const visibleMissingCount = checklistExpanded ? check.errors.length : Math.min(compactIntro ? 2 : compactIssueGrid ? 4 : 3, check.errors.length);
  const statusLabel = isLocked ? (report?.archivedAt ? tr("archived") : tr("completed")) : t("report.draft", lang);
  const statusColor = report?.archivedAt ? theme.textSecondary : isLocked ? theme.action : theme.textSecondary;
  const canDiscard = !isLocked && !!report && (isProtected ? isLeadership : isAuthor && canWrite);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ width: "100%", maxWidth: 1040, alignSelf: "center", paddingTop: topPad + (compactIntro ? 8 : 16), paddingBottom: usePersistentActions && canEdit ? stickyActionsHeight + 12 : insets.bottom + 120, paddingHorizontal: 16, gap: compactIntro ? 8 : 12 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator
      >
        <View style={styles.headerRow}>
          <Pressable
            testID="report-form-back-btn"
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back", lang)}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={28} color={theme.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          </Pressable>
          <View accessibilityRole="header" accessible accessibilityLabel={title ?? tr("noTitle")} style={styles.headerTitle}>
            <Text style={[styles.headerTitleText, { color: theme.text }]} accessible={false}>
              {title ?? tr("noTitle")}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: `${statusColor}20` }]}>
            <Text style={[styles.badgeText, { color: statusColor }]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={[styles.note, styles.safetyNote, compactIntro && styles.safetyNoteCompact, { backgroundColor: theme.backgroundTertiary, borderColor: theme.warning }]}>
          <Ionicons
            name="medical"
            size={16}
            color={theme.warning}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
          <Text style={[styles.noteText, { color: theme.text }]}>{t("report.disclaimer", lang)}</Text>
        </View>

        {(localDraftStatus || ((isProtected || !!missionId) && !isLocked)) && (
          <View style={[styles.statusStack, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            {localDraftStatus && (
              <View style={[styles.statusLine, ["restoreError", "restoreConflict", "saveError"].includes(localDraftStatus) && { backgroundColor: theme.danger + "14" }]}>
                <Ionicons name={["restoreError", "restoreConflict", "saveError"].includes(localDraftStatus) ? "alert-circle-outline" : "cloud-done-outline"} size={16}
                  color={["restoreError", "restoreConflict", "saveError"].includes(localDraftStatus) ? theme.danger : theme.action} accessible={false}
                  accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text
                    accessibilityRole={["restoreError", "restoreConflict", "saveError"].includes(localDraftStatus) ? "alert" : undefined}
                    accessibilityLiveRegion="polite"
                    style={[styles.noteText, { color: ["restoreError", "restoreConflict", "saveError"].includes(localDraftStatus) ? theme.dangerText : theme.textSecondary }]}
                  >
                    {t(`report.${{
                      restored: "draftRestored",
                      restoreError: "draftRestoreFailed",
                      restoreConflict: "draftRestoreConflict",
                      saveError: "draftSaveFailed",
                      saved: "draftSavedLocally",
                    }[localDraftStatus]}`, lang)}
                  </Text>
                  {(localDraftStatus === "restoreError" || localDraftStatus === "saveError") && (
                    <Pressable
                      onPress={localDraftStatus === "restoreError" ? retryLocalDraftRestore : retryLocalDraftSave}
                      disabled={localDraftRetrying}
                      accessibilityRole="button"
                      accessibilityLabel={t("common.retry", lang)}
                      accessibilityState={{ disabled: localDraftRetrying, busy: localDraftRetrying }}
                      style={styles.expandIssues}
                    >
                      {localDraftRetrying
                        ? <ActivityIndicator color={theme.action} />
                        : <Text style={[styles.expandIssuesText, { color: theme.action }]}>{t("common.retry", lang)}</Text>}
                    </Pressable>
                  )}
                </View>
              </View>
            )}
            {(isProtected || !!missionId) && !isLocked && (
              <View style={styles.statusLine}>
                <Ionicons name="shield-checkmark-outline" size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>{tr("protectedHint")}</Text>
              </View>
            )}
          </View>
        )}

        {needsFirstAidAnswer && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: firstAid === undefined ? theme.action : theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("firstAidQuestion")}</Text>
            <View style={{ gap: 8 }}>
              {([true, false] as const).map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => handleFirstAidChange(v)}
                  disabled={busy !== null}
                  accessibilityRole="radio"
                  accessibilityLabel={`${tr("firstAidQuestion")}: ${tr(v ? "firstAidYes" : "firstAidNo")}`}
                  accessibilityState={{ selected: firstAid === v, disabled: busy !== null }}
                  style={[styles.option, { borderColor: firstAid === v ? theme.action : theme.cardBorder, backgroundColor: firstAid === v ? theme.tint + "18" : theme.background }]}
                >
                  <Ionicons name={firstAid === v ? "radio-button-on" : "radio-button-off"} size={18} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  <Text style={{ color: theme.text, fontFamily: "Inter_500Medium", flex: 1 }}>{tr(v ? "firstAidYes" : "firstAidNo")}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {canEdit && (
            <View style={[styles.card, styles.progressCard, compactIntro && styles.progressCardCompact, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]} accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: check.requiredTotal, now: check.requiredDone }}>
              {progress}
            </Text>
            <View style={[styles.bar, { backgroundColor: theme.cardBorder }]}>
              <View style={[styles.barFill, { backgroundColor: theme.actionFill, width: `${(check.requiredDone / check.requiredTotal) * 100}%` }]} />
            </View>
            {check.errors.length > 0 && (
              <View style={{ gap: 2 }}>
                <Text style={[styles.listTitle, { color: theme.textSecondary }]}>{tr("missingTitle")} · {check.errors.length}</Text>
                <View style={compactIssueGrid ? styles.issueGrid : styles.issueList}>
                  {check.errors.slice(0, visibleMissingCount).map((e) => (
                    <Pressable
                      key={e.code}
                      onPress={() => jumpTo(e)}
                      accessibilityRole="button"
                      accessibilityLabel={issueLabel(e)}
                      accessibilityHint={lang === "de" ? "Zum fehlenden Feld springen" : "Jump to the missing field"}
                      style={[styles.issue, compactIssueGrid && styles.issueGridItem, compactIssueGrid && { backgroundColor: theme.background, borderColor: theme.cardBorder }]}
                    >
                      <Ionicons name="ellipse-outline" size={16} color={theme.danger} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                      <Text style={{ color: theme.text, flex: 1 }}>{issueLabel(e)}</Text>
                      <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                    </Pressable>
                  ))}
                </View>
                {check.errors.length > (checklistExpanded ? 1 : visibleMissingCount) && (
                  <Pressable
                    onPress={() => setChecklistExpanded((expanded) => !expanded)}
                    accessibilityRole="button"
                    accessibilityLabel={checklistExpanded
                      ? (lang === "de" ? "Weniger anzeigen" : "Show fewer")
                      : tr("showMoreMissingAccessibility")
                        .replace("{count}", String(check.errors.length - visibleMissingCount))
                        .replace("{total}", String(check.errors.length))}
                    accessibilityState={{ expanded: checklistExpanded }}
                    style={styles.expandIssues}
                  >
                    <Text style={[styles.expandIssuesText, { color: theme.action }]}>
                      {checklistExpanded ? (lang === "de" ? "Weniger anzeigen" : "Show fewer") : (lang === "de" ? `Alle anzeigen (${check.errors.length - visibleMissingCount})` : `Show all (${check.errors.length - visibleMissingCount})`)}
                    </Text>
                    <Ionicons name={checklistExpanded ? "chevron-up" : "chevron-down"} size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  </Pressable>
                )}
              </View>
            )}
            {check.warnings.length > 0 && (
              <View style={{ gap: 2 }}>
                <Text style={[styles.listTitle, { color: theme.textSecondary }]}>{tr("warningsTitle")}</Text>
                {(warningsExpanded ? check.warnings : check.warnings.slice(0, 1)).map((w) => (
                  <Pressable key={w.code} onPress={() => jumpTo(w)} accessibilityRole="button"
                    accessibilityLabel={issueLabel(w)} accessibilityHint={lang === "de" ? "Zum Abschnitt springen" : "Jump to the section"}
                    style={styles.issue}>
                    <Ionicons name="alert-circle-outline" size={16} color={theme.warning} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                    <Text style={{ color: theme.text, flex: 1 }}>{issueLabel(w)}</Text>
                  </Pressable>
                ))}
                {check.warnings.length > 1 && (
                  <Pressable
                    onPress={() => setWarningsExpanded((expanded) => !expanded)}
                    accessibilityRole="button"
                    accessibilityLabel={lang === "de"
                      ? `${warningsExpanded ? "Weniger" : "Alle Hinweise anzeigen"}, ${check.warnings.length}`
                      : `${warningsExpanded ? "Show fewer" : "Show all warnings"}, ${check.warnings.length}`}
                    accessibilityState={{ expanded: warningsExpanded }}
                    style={styles.expandIssues}
                  >
                    <Text style={[styles.expandIssuesText, { color: theme.action }]}>
                      {warningsExpanded ? tr("less") : `${tr("more")} (${check.warnings.length - 1})`}
                    </Text>
                    <Ionicons name={warningsExpanded ? "chevron-up" : "chevron-down"} size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  </Pressable>
                )}
              </View>
            )}
          </View>
        )}
        {check.infos.length > 0 && (
          <View style={[styles.note, { borderColor: theme.cardBorder, backgroundColor: theme.card }]}>
            <Ionicons name="information-circle-outline" size={16} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>{check.infos.map(issueLabel).join("\n")}</Text>
          </View>
        )}

        {isLocked && report && (
          <View style={styles.actionRow}>
            <Pressable onPress={handleSharePdf} accessibilityRole="button" accessibilityLabel={t("report.sharePdf", lang)} style={[styles.actionBtn, { backgroundColor: theme.actionFill }]}>
              <Ionicons name="share-outline" size={16} color={theme.onAction} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.actionBtnText, { color: theme.onAction }]}>{t("report.sharePdf", lang)}</Text>
            </Pressable>
            <Pressable onPress={() => setAddendumOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={tr("addAddendum")}
              style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder, borderWidth: 1 }]}>
              <Ionicons name="add-circle-outline" size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.actionBtnText, { color: theme.action }]}>{tr("addAddendum")}</Text>
            </Pressable>
            {isLeadership && (
              <Pressable onPress={() => handleArchive(!report.archivedAt)} disabled={busy !== null} accessibilityRole="button"
                accessibilityLabel={tr(report.archivedAt ? "unarchive" : "archive")}
                style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder, borderWidth: 1 }]}>
                <Ionicons name={report.archivedAt ? "archive" : "archive-outline"} size={16} color={theme.textSecondary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.actionBtnText, { color: theme.textSecondary }]}>{tr(report.archivedAt ? "unarchive" : "archive")}</Text>
              </Pressable>
            )}
          </View>
        )}

        {addendumOpen && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <View style={styles.actionRow}>
              {(["addendum", "correction"] as const).map((k) => (
                <Pressable key={k} onPress={() => setAddendumKind(k)} accessibilityRole="radio" accessibilityState={{ selected: addendumKind === k }}
                  style={[styles.option, { flex: 1, borderColor: addendumKind === k ? theme.action : theme.cardBorder }]}>
                  <Text style={{ color: theme.text, fontFamily: "Inter_500Medium" }}>{tr(k)}</Text>
                </Pressable>
              ))}
            </View>
            {addendumKind === "correction" && (
              <View style={{ gap: 6 }}>
                <Text style={[styles.listTitle, { color: theme.textSecondary }]}>{tr("correctionSection")}</Text>
                <View style={[styles.actionRow, { flexWrap: "wrap" }]}>
                  {SECTION_KEYS.map((k) => (
                    <Pressable key={k} onPress={() => setAddendumSection(k)} accessibilityRole="radio" accessibilityState={{ selected: addendumSection === k }}
                      style={[styles.smallChip, { borderColor: addendumSection === k ? theme.action : theme.cardBorder, backgroundColor: addendumSection === k ? theme.tint + "18" : "transparent" }]}>
                      <Text style={{ color: theme.text, fontSize: 13 }}>{tr(`sections.${k}`)}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            <FocusableReportInput
              value={addendumText}
              onChangeText={setAddendumText}
              multiline
              placeholder={t("report.addendumPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              accessibilityLabel={tr(addendumKind)}
              style={[styles.input, { backgroundColor: theme.background, color: theme.text, borderColor: theme.cardBorder }]}
            />
            <Pressable
              onPress={handleAddendum}
              disabled={!addendumText.trim() || (addendumKind === "correction" && !addendumSection)}
              accessibilityRole="button"
              style={[styles.primaryBtn, { backgroundColor: !addendumText.trim() || (addendumKind === "correction" && !addendumSection) ? theme.backgroundTertiary : theme.actionFill }]}
            >
              <Text style={[styles.primaryBtnText, { color: !addendumText.trim() || (addendumKind === "correction" && !addendumSection) ? theme.text : theme.onAction }]}>{tr(addendumKind)}</Text>
            </Pressable>
          </View>
        )}

        {report?.addenda && report.addenda.length > 0 && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.action }]}>{t("report.addendumTitle", lang)}</Text>
            {report.addenda.map((a, i) => (
              <View key={i} style={[styles.addendum, { borderTopColor: theme.cardBorder }]}>
                <Text style={{ color: theme.textTertiary, fontSize: 12 }}>
                  {tr(a.kind === "correction" ? "correction" : "addendum")}
                  {a.section ? ` · ${tr(`sections.${a.section}`)}` : ""} · {a.authorName} ·{" "}
                  {new Date(a.createdAt).toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "short", timeStyle: "short" })}
                </Text>
                <Text style={{ color: theme.text, fontSize: 15 }} selectable>{a.text}</Text>
              </View>
            ))}
          </View>
        )}

        <View
          onLayout={(e) => { formY.current = e.nativeEvent.layout.y; }}
          style={!canEdit ? { width: "100%", maxWidth: 960, alignSelf: "center" } : undefined}
        >
          <ReportForm
            content={content}
            onChange={handleReportContentChange}
            editable={canEdit && busy === null}
            lang={lang}
            vitalKeys={vitalKeys}
            me={me}
            team={team}
            withTitle={!missionId && canEdit}
            focusSection={focusSection}
            focusIssue={focusIssue}
            focusRequestId={focusRequestId}
            onSectionLayout={(s, y) => { sectionY.current[s] = y; }}
          />
        </View>

        {canEdit && (
          <View style={{ gap: 10 }}>
            {!usePersistentActions && <View style={styles.actionRow}>
              <Pressable onPress={handleSave} disabled={busy !== null} accessibilityRole="button"
                style={[styles.secondaryBtn, { borderColor: theme.action }]}>
                {busy === "save" ? <ActivityIndicator color={theme.action} /> : <Text style={[styles.secondaryBtnText, { color: theme.action }]}>{t("report.saveDraft", lang)}</Text>}
              </Pressable>
              <Pressable onPress={handleComplete} disabled={busy !== null} accessibilityRole="button"
                style={[styles.primaryBtn, { flex: 1, backgroundColor: check.errors.length > 0 ? theme.backgroundTertiary : theme.actionFill }]}
              >
                {busy === "complete" ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.primaryBtnText, { color: check.errors.length > 0 ? theme.text : theme.onAction }]}>{tr("complete")}</Text>}
              </Pressable>
            </View>}
            {(isNew || canDiscard) && (
              <View style={{ gap: 6 }}>
                {isProtected && (
                  <FocusableReportInput
                    value={discardReason}
                    onChangeText={setDiscardReason}
                    placeholder={tr("discardReasonPlaceholder")}
                    placeholderTextColor={theme.textTertiary}
                    accessibilityLabel={tr("discardReason")}
                    style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.cardBorder }]}
                  />
                )}
                <Pressable onPress={handleDiscard} disabled={busy !== null} accessibilityRole="button" accessibilityLabel={tr("discard")} style={styles.discardBtn}>
                  <Ionicons name="trash-outline" size={16} color={theme.danger} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  <Text style={{ color: theme.dangerText, fontFamily: "Inter_500Medium" }}>{tr("discard")}</Text>
                </Pressable>
              </View>
            )}
            {!isNew && isProtected && !isLeadership && (
              <Text style={[styles.noteText, { color: theme.textTertiary }]}>{tr("discardProtectedHint")}</Text>
            )}
          </View>
        )}
      </ScrollView>
      {usePersistentActions && canEdit && (
        <View onLayout={(event) => setStickyActionsHeight(event.nativeEvent.layout.height)} style={[styles.stickyActions, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: theme.card, borderTopColor: theme.cardBorder }]}>
          <View style={[styles.actionRow, styles.stickyActionRow]}>
            <Pressable onPress={handleSave} disabled={busy !== null} accessibilityRole="button"
              style={[styles.secondaryBtn, { borderColor: theme.action, backgroundColor: theme.card }]}>
              {busy === "save" ? <ActivityIndicator color={theme.action} /> : <Text style={[styles.secondaryBtnText, { color: theme.action }]}>{t("report.saveDraft", lang)}</Text>}
            </Pressable>
            <Pressable onPress={handleComplete} disabled={busy !== null} accessibilityRole="button"
              style={[styles.primaryBtn, { flex: 1, backgroundColor: check.errors.length > 0 ? theme.backgroundTertiary : theme.actionFill }]}
            >
              {busy === "complete" ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.primaryBtnText, { color: check.errors.length > 0 ? theme.text : theme.onAction }]}>{tr("complete")}</Text>}
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadErrorCard: { width: "100%", maxWidth: 480, alignSelf: "center", alignItems: "center", padding: 24, borderRadius: 20, borderWidth: 1, gap: 14 },
  loadErrorIcon: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  loadErrorTitle: { fontSize: 22, lineHeight: 28, textAlign: "center", fontFamily: "Inter_700Bold" },
  loadErrorDescription: { fontSize: 16, lineHeight: 23, textAlign: "center", fontFamily: "Inter_400Regular", maxWidth: 360 },
  loadErrorPrimaryButton: { width: "100%", minHeight: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, marginTop: 4 },
  loadErrorPrimaryText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  loadErrorBackButton: { minHeight: 44, minWidth: 100, alignItems: "center", justifyContent: "center" },
  loadErrorBackText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: { minWidth: 44, minHeight: 44, justifyContent: "center", marginLeft: -8 },
  headerTitle: { flex: 1, minWidth: 0 },
  headerTitleText: { fontSize: 16, lineHeight: 20, fontFamily: "Inter_600SemiBold" },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 12, borderWidth: 1 },
  safetyNote: { paddingVertical: 10, paddingHorizontal: 12 },
  safetyNoteCompact: { paddingVertical: 8, paddingHorizontal: 10 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular" },
  statusStack: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1 },
  statusLine: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 2, borderRadius: 8 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  progressCard: { padding: 12, gap: 8 },
  progressCardCompact: { padding: 10, gap: 6 },
  cardTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  listTitle: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  issue: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  issueList: { gap: 2 },
  issueGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 4, columnGap: 8 },
  issueGridItem: { width: "49%", borderWidth: 1, borderRadius: 10, paddingHorizontal: 8 },
  expandIssues: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, alignSelf: "flex-start", paddingHorizontal: 8 },
  expandIssuesText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  option: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 48 },
  smallChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, minHeight: 44, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 44 },
  actionRow: { flexDirection: "row", gap: 8 },
  stickyActions: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingHorizontal: 16 },
  stickyActionRow: { width: "100%", maxWidth: 1008, alignSelf: "center" },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 44, borderRadius: 10 },
  actionBtnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 14 },
  addendum: { borderTopWidth: 1, paddingTop: 8, gap: 4 },
  primaryBtn: { minHeight: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  primaryBtnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  secondaryBtn: { flex: 1, minHeight: 50, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  secondaryBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  discardBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44 },
});
