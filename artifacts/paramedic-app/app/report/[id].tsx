import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  const [busy, setBusy] = useState<null | "save" | "complete" | "archive" | "discard">(null);
  const [clientDraftId, setClientDraftId] = useState(() => (isNew ? Crypto.randomUUID() : ""));
  const [localDraftStatus, setLocalDraftStatus] = useState<"restored" | "error" | null>(null);
  const [addendumOpen, setAddendumOpen] = useState(false);
  const [addendumKind, setAddendumKind] = useState<AddendumKind>("addendum");
  const [addendumSection, setAddendumSection] = useState<SectionKey | undefined>(undefined);
  const [addendumText, setAddendumText] = useState("");
  const [discardReason, setDiscardReason] = useState("");
  const [focusSection, setFocusSection] = useState<SectionKey | null>(null);
  const hydrated = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);
  const sectionY = useRef<Partial<Record<SectionKey, number>>>({});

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
    setLocalDraftStatus("restored");
  }

  async function restoreLocalDraft(key: string) {
    if (!user?.id) return;
    const draft = await loadIncidentDraft(user.id, key);
    if (draft) applyLocalDraft(draft.payload);
  }

  async function loadReport() {
    try {
      const r = await ApiService.getIncidentReport(id);
      setReport(r);
      setContent(r.content ?? emptyReportContent());
      if (r.status === "submitted") {
        if (user?.id) await clearIncidentDraft(user.id, id).catch(() => {});
      } else {
        await restoreLocalDraft(id);
      }
    } catch (e) {
      notify(t("common.error", lang), e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
      hydrated.current = true;
    }
  }

  useEffect(() => {
    hydrated.current = false;
    if (isNew) {
      restoreLocalDraft("new")
        .catch(() => setLocalDraftStatus("error"))
        .finally(() => { hydrated.current = true; });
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
      saveIncidentDraft(user.id, isNew ? "new" : id, payload as never).catch(() => setLocalDraftStatus("error"));
    }, 250);
    return () => clearTimeout(timer);
  }, [content, firstAid, canEdit, user?.id]);

  function issueLabel(issue: ReportIssue) {
    return tr(`issues.${issue.code}`);
  }

  function jumpTo(section: SectionKey) {
    setFocusSection(section);
    const y = sectionY.current[section];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, formY.current + y - 12), animated: true });
  }

  async function persist(): Promise<IncidentReport> {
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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (isNew) router.replace(`/report/${saved.id}`);
      await notify(t("report.draftSaved", lang));
    } catch (e) {
      notify(t("common.error", lang), `${e instanceof Error ? e.message : String(e)}\n\n${t("report.offlineDraftSaved", lang)}`);
    } finally {
      setBusy(null);
    }
  }

  async function handleComplete() {
    if (check.errors.length > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      await notify(tr("cannotComplete"), check.errors.map((e) => `• ${issueLabel(e)}`).join("\n"));
      jumpTo(check.errors[0]!.section);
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
      const done = await ApiService.submitIncidentReport(saved.id);
      setReport(done);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await notify(tr("completedSuccess"));
      if (isNew) router.replace(`/report/${saved.id}`);
      else await loadReport();
    } catch (e) {
      notify(t("common.error", lang), `${e instanceof Error ? e.message : String(e)}\n\n${t("report.offlineDraftSaved", lang)}`);
    } finally {
      setBusy(null);
    }
  }

  async function handleArchive(archive: boolean) {
    if (!report) return;
    setBusy("archive");
    try {
      setReport(await ApiService.archiveIncidentReport(report.id, archive));
    } catch (e) {
      notify(t("common.error", lang), e instanceof Error ? e.message : String(e));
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
    } catch (e) {
      notify(t("common.error", lang), e instanceof Error ? e.message : String(e));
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
    } catch (e) {
      notify(t("common.error", lang), e instanceof Error ? e.message : String(e));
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
      await clearStaleReportPdfs();
      const dest = new File(Paths.cache, filename);
      try {
        dest.write(toBase64(bytes), { encoding: "base64" });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(dest.uri, { mimeType: "application/pdf" });
        }
      } finally {
        try { dest.delete(); } catch { /* Best effort; next share clears stale PDFs. */ }
      }
    } catch (e) {
      notify(t("common.error", lang), t("settings.exportFailed", lang));
    }
  }

  async function clearStaleReportPdfs() {
    try {
      for (const entry of new Directory(Paths.cache).list()) {
        if (entry instanceof File && /^Einsatzbericht-[a-f0-9]{8}\.pdf$/i.test(entry.name)) {
          try { entry.delete(); } catch { /* Best effort cleanup. */ }
        }
      }
    } catch { /* Cache cleanup must not prevent sharing. */ }
  }

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, alignItems: "center", justifyContent: "center" }]}>
        <GlassLoader size={140} color={theme.tint} dark={istDunklesThema(theme.background)} />
      </View>
    );
  }

  const title = report?.missionTitle ?? linkedMissionTitle ?? content.title ?? (missionId ? undefined : t("report.walkinTitle", lang));
  const progress = tr("progress").replace("{done}", String(check.requiredDone)).replace("{total}", String(check.requiredTotal));
  const statusLabel = isLocked ? (report?.archivedAt ? tr("archived") : tr("completed")) : t("report.draft", lang);
  const canDiscard = !isLocked && !!report && (isProtected ? isLeadership : isAuthor && canWrite);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingTop: topPad + 16, paddingBottom: insets.bottom + 120, paddingHorizontal: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Pressable
            testID="report-form-back-btn"
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("common.back", lang)}
            style={({ pressed }) => [styles.backBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.75 : 1 }]}
          >
            <Ionicons name="chevron-back" size={22} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1} accessibilityRole="header">
            {title ?? tr("noTitle")}
          </Text>
          <View style={[styles.badge, { backgroundColor: (isLocked ? "#22C55E" : theme.tint) + "22" }]}>
            <Text style={[styles.badgeText, { color: isLocked ? "#16A34A" : theme.tint }]}>{statusLabel}</Text>
          </View>
        </View>

        <View style={[styles.note, { backgroundColor: theme.backgroundTertiary, borderColor: theme.cardBorder }]}>
          <Ionicons name="medical" size={16} color={theme.tint} />
          <Text style={[styles.noteText, { color: theme.textSecondary }]}>{t("report.disclaimer", lang)}</Text>
        </View>

        {localDraftStatus && (
          <View style={[styles.note, { borderColor: theme.cardBorder, backgroundColor: localDraftStatus === "error" ? theme.danger + "14" : theme.tintLight }]}>
            <Ionicons name={localDraftStatus === "error" ? "alert-circle-outline" : "cloud-done-outline"} size={16}
              color={localDraftStatus === "error" ? theme.danger : theme.tint} />
            <Text style={[styles.noteText, { color: localDraftStatus === "error" ? theme.danger : theme.textSecondary }]}>
              {t(localDraftStatus === "error" ? "report.draftSaveFailed" : "report.draftRestored", lang)}
            </Text>
          </View>
        )}

        {(isProtected || !!missionId) && !isLocked && (
          <View style={[styles.note, { borderColor: theme.cardBorder, backgroundColor: theme.card }]}>
            <Ionicons name="shield-checkmark-outline" size={16} color={theme.tint} />
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>{tr("protectedHint")}</Text>
          </View>
        )}

        {needsFirstAidAnswer && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: firstAid === undefined ? theme.tint : theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("firstAidQuestion")}</Text>
            <View style={{ gap: 8 }}>
              {([true, false] as const).map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => setFirstAid(v)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: firstAid === v }}
                  style={[styles.option, { borderColor: firstAid === v ? theme.tint : theme.cardBorder, backgroundColor: firstAid === v ? theme.tint + "18" : theme.background }]}
                >
                  <Ionicons name={firstAid === v ? "radio-button-on" : "radio-button-off"} size={18} color={theme.tint} />
                  <Text style={{ color: theme.text, fontFamily: "Inter_500Medium", flex: 1 }}>{tr(v ? "firstAidYes" : "firstAidNo")}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {canEdit && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]} accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: check.requiredTotal, now: check.requiredDone }}>
              {progress}
            </Text>
            <View style={[styles.bar, { backgroundColor: theme.cardBorder }]}>
              <View style={[styles.barFill, { backgroundColor: theme.tint, width: `${(check.requiredDone / check.requiredTotal) * 100}%` }]} />
            </View>
            {check.errors.length > 0 && (
              <View style={{ gap: 2 }}>
                <Text style={[styles.listTitle, { color: theme.textSecondary }]}>{tr("missingTitle")}</Text>
                {check.errors.map((e) => (
                  <Pressable key={e.code} onPress={() => jumpTo(e.section)} accessibilityRole="link" style={styles.issue}>
                    <Ionicons name="ellipse-outline" size={12} color={theme.danger} />
                    <Text style={{ color: theme.text, flex: 1 }}>{issueLabel(e)}</Text>
                    <Ionicons name="chevron-forward" size={14} color={theme.textTertiary} />
                  </Pressable>
                ))}
              </View>
            )}
            {check.warnings.length > 0 && (
              <View style={{ gap: 2 }}>
                <Text style={[styles.listTitle, { color: theme.textSecondary }]}>{tr("warningsTitle")}</Text>
                {check.warnings.map((w) => (
                  <Pressable key={w.code} onPress={() => jumpTo(w.section)} accessibilityRole="link" style={styles.issue}>
                    <Ionicons name="alert-circle-outline" size={14} color="#D97706" />
                    <Text style={{ color: theme.text, flex: 1 }}>{issueLabel(w)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
        {check.infos.length > 0 && (
          <View style={[styles.note, { borderColor: theme.cardBorder, backgroundColor: theme.card }]}>
            <Ionicons name="information-circle-outline" size={16} color={theme.tint} />
            <Text style={[styles.noteText, { color: theme.textSecondary }]}>{check.infos.map(issueLabel).join("\n")}</Text>
          </View>
        )}

        {isLocked && report && (
          <View style={styles.actionRow}>
            <Pressable onPress={handleSharePdf} accessibilityRole="button" style={[styles.actionBtn, { backgroundColor: theme.tint }]}>
              <Ionicons name="share-outline" size={16} color="#fff" />
              <Text style={styles.actionBtnText}>{t("report.sharePdf", lang)}</Text>
            </Pressable>
            <Pressable onPress={() => setAddendumOpen((o) => !o)} accessibilityRole="button"
              style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder, borderWidth: 1 }]}>
              <Ionicons name="add-circle-outline" size={16} color={theme.tint} />
              <Text style={[styles.actionBtnText, { color: theme.tint }]}>{tr("addAddendum")}</Text>
            </Pressable>
            {isLeadership && (
              <Pressable onPress={() => handleArchive(!report.archivedAt)} disabled={busy !== null} accessibilityRole="button"
                style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.cardBorder, borderWidth: 1 }]}>
                <Ionicons name={report.archivedAt ? "archive" : "archive-outline"} size={16} color={theme.textSecondary} />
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
                  style={[styles.option, { flex: 1, borderColor: addendumKind === k ? theme.tint : theme.cardBorder }]}>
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
                      style={[styles.smallChip, { borderColor: addendumSection === k ? theme.tint : theme.cardBorder, backgroundColor: addendumSection === k ? theme.tint + "18" : "transparent" }]}>
                      <Text style={{ color: theme.text, fontSize: 13 }}>{tr(`sections.${k}`)}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            <TextInput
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
              style={[styles.primaryBtn, { backgroundColor: theme.tint, opacity: !addendumText.trim() || (addendumKind === "correction" && !addendumSection) ? 0.5 : 1 }]}
            >
              <Text style={styles.primaryBtnText}>{tr(addendumKind)}</Text>
            </Pressable>
          </View>
        )}

        {report?.addenda && report.addenda.length > 0 && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.tint }]}>{t("report.addendumTitle", lang)}</Text>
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

        <View onLayout={(e) => { formY.current = e.nativeEvent.layout.y; }}>
          <ReportForm
            content={content}
            onChange={setContent}
            editable={canEdit}
            lang={lang}
            vitalKeys={vitalKeys}
            me={me}
            team={team}
            withTitle={!missionId}
            focusSection={focusSection}
            onSectionLayout={(s, y) => { sectionY.current[s] = y; }}
          />
        </View>

        {canEdit && (
          <View style={{ gap: 10 }}>
            <View style={styles.actionRow}>
              <Pressable onPress={handleSave} disabled={busy !== null} accessibilityRole="button"
                style={[styles.secondaryBtn, { borderColor: theme.tint }]}>
                {busy === "save" ? <ActivityIndicator color={theme.tint} /> : <Text style={[styles.secondaryBtnText, { color: theme.tint }]}>{t("report.saveDraft", lang)}</Text>}
              </Pressable>
              <Pressable onPress={handleComplete} disabled={busy !== null} accessibilityRole="button"
                style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.tint, opacity: check.errors.length > 0 ? 0.6 : 1 }]}>
                {busy === "complete" ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>{tr("complete")}</Text>}
              </Pressable>
            </View>
            {(isNew || canDiscard) && (
              <View style={{ gap: 6 }}>
                {isProtected && (
                  <TextInput
                    value={discardReason}
                    onChangeText={setDiscardReason}
                    placeholder={tr("discardReasonPlaceholder")}
                    placeholderTextColor={theme.textTertiary}
                    accessibilityLabel={tr("discardReason")}
                    style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.cardBorder }]}
                  />
                )}
                <Pressable onPress={handleDiscard} disabled={busy !== null} accessibilityRole="button" style={styles.discardBtn}>
                  <Ionicons name="trash-outline" size={16} color={theme.danger} />
                  <Text style={{ color: theme.danger, fontFamily: "Inter_500Medium" }}>{tr("discard")}</Text>
                </Pressable>
              </View>
            )}
            {!isNew && isProtected && !isLeadership && (
              <Text style={[styles.noteText, { color: theme.textTertiary }]}>{tr("discardProtectedHint")}</Text>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: { padding: 10, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold", flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 12, borderWidth: 1 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular" },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  cardTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  listTitle: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  issue: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 },
  option: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 48 },
  smallChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, minHeight: 36, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 44 },
  actionRow: { flexDirection: "row", gap: 8 },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, minHeight: 44, borderRadius: 10 },
  actionBtnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 14 },
  addendum: { borderTopWidth: 1, paddingTop: 8, gap: 4 },
  primaryBtn: { minHeight: 50, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  primaryBtnText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
  secondaryBtn: { flex: 1, minHeight: 50, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  secondaryBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  discardBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44 },
});
