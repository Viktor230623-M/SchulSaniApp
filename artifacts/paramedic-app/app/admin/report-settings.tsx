import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VITAL_KEYS, isVitalKey, type VitalKey } from "@workspace/domain";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useTopPad } from "@/hooks/useTopPad";
import { notify } from "@/lib/dialog";
import type { IncidentReport } from "@/models";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

const DAY_MS = 24 * 60 * 60 * 1000;
const OVERDUE_DAYS = 7;

/**
 * Verwaltung → Schule → Berichte. Vitalwerte sind die einzige Berichts-
 * einstellung; die offene Dokumentation zeigt geschuetzte Entwuerfe, die
 * liegen geblieben sind (Entscheidung D1: sie werden nicht geloescht, sondern
 * sollen abgeschlossen werden).
 */
export default function ReportSettingsScreen() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const tr = (k: string) => t(`adminV2.school.${k}`, lang);
  const canSettings = has("settings.manage");
  const canReadAll = has("reports.read_all");

  // "error" statt leerer Liste: Umschalten auf einer leeren Ersatzliste wuerde
  // die echte Auswahl der Schule ueberschreiben.
  const [vitals, setVitals] = useState<VitalKey[] | null | "error">(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<IncidentReport[] | null | "error">(null);

  function loadVitals() {
    setVitals(null);
    ApiService.getReportVitals().then((v) => setVitals(v.filter(isVitalKey))).catch(() => setVitals("error"));
  }

  function loadOpen() {
    setOpen(null);
    ApiService.getIncidentReports()
      .then((all) => {
        const cutoff = Date.now() - OVERDUE_DAYS * DAY_MS;
        setOpen(all.filter((r) => r.status === "draft" && r.documentationRequired && new Date(r.createdAt).getTime() < cutoff));
      })
      .catch(() => setOpen("error"));
  }

  useEffect(() => {
    loadVitals();
    if (canReadAll) loadOpen();
  }, []);

  async function toggle(key: VitalKey) {
    if (!Array.isArray(vitals)) return;
    const next = vitals.includes(key) ? vitals.filter((v) => v !== key) : [...vitals, key];
    setSaving(true);
    try {
      setVitals((await ApiService.setReportVitals(next)).filter(isVitalKey));
      Haptics.selectionAsync();
    } catch (err) {
      notify(t("common.error", lang), err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ paddingTop: topPad + 16, paddingBottom: insets.bottom + 80, paddingHorizontal: 16, gap: 12 }}>
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.back", lang)} onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={28} color={theme.text} />
          </Pressable>
          <View accessible accessibilityRole="header" accessibilityLabel={tr("reportSettings")} style={{ flex: 1, minWidth: 0 }}>
            <Text accessible={false} style={[styles.headerTitle, { color: theme.text }]}>{tr("reportSettings")}</Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("vitalsTitle")}</Text>
          <Text style={[styles.hint, { color: theme.textSecondary }]}>{tr("vitalsHint")}</Text>
          {vitals === null ? <ActivityIndicator color={theme.action} /> : vitals === "error" ? <LoadErrorNotice onRetry={loadVitals} /> : VITAL_KEYS.map((k) => {
            const on = vitals.includes(k);
            return (
              <Pressable key={k} onPress={() => toggle(k)} disabled={!canSettings || saving}
                accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !canSettings }}
                style={[styles.row, { backgroundColor: canSettings ? theme.card : theme.backgroundTertiary }]}>
                <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={canSettings ? theme.action : theme.textTertiary} />
                <Text style={{ color: canSettings ? theme.text : theme.textTertiary, fontSize: 15 }}>{t(`report.v2.${k}`, lang)}</Text>
              </Pressable>
            );
          })}
        </View>

        {canReadAll && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("openDocs")}</Text>
            <Text style={[styles.hint, { color: theme.textSecondary }]}>{tr("openDocsHint")}</Text>
            {open === null ? <ActivityIndicator color={theme.action} /> : open === "error" ? <LoadErrorNotice onRetry={loadOpen} /> : open.length === 0 ? (
              <Text style={{ color: theme.textTertiary }}>{tr("openDocsNone")}</Text>
            ) : open.map((r) => (
              <Pressable key={r.id} onPress={() => router.push(`/report/${r.id}`)} accessibilityRole="link" style={styles.row}>
                <Ionicons name="document-text-outline" size={20} color={theme.danger} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontFamily: "Inter_600SemiBold" }}>
                    {r.missionTitle ?? r.content?.title ?? t("report.v2.noTitle", lang)}
                  </Text>
                  <Text style={{ color: theme.textTertiary, fontSize: 13 }}>
                    {Math.floor((Date.now() - new Date(r.createdAt).getTime()) / DAY_MS)} {tr("days")}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: { minWidth: 44, minHeight: 44, justifyContent: "center", marginLeft: -8 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  hint: { fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
});
