import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DEFAULT_MEMBER_ROLE } from "@workspace/domain";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { Choice } from "@/components/report/parts";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useRoles } from "@/hooks/useRoles";
import { useTopPad } from "@/hooks/useTopPad";
import { confirmAction, notify } from "@/lib/dialog";
import type { User } from "@/models";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

/**
 * Verwaltung → Mitglieder: Freischalten, Rolle, Namen korrigieren, Entfernen,
 * Eigentum. Jede Schaltflaeche folgt einem Recht; die Vergaberegeln
 * (Teilmengenregel, Eigentuemer, Aussperrschutz) prueft der Server.
 */
export default function MembersScreen() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const me = useAppStore((s) => s.user);
  const roles = useRoles();
  const tr = (k: string) => t(`adminV2.members.${k}`, lang);

  const canSeePending = has("users.read_pending");
  const canApprove = has("users.approve");
  const canSeeAll = has("users.read_all");
  const canAssign = has("users.assign_role");
  const canCorrect = has("users.correct_profile");
  const canDelete = has("users.delete");
  const isOwner = !!me?.isOwner;

  const [pending, setPending] = useState<User[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [pendingRole, setPendingRole] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState<{ id: string; first: string; last: string } | null>(null);
  const [query, setQuery] = useState("");

  const activeRoles = roles.roles.filter((r) => r.isActive);
  const fullName = (u: User) => `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email;

  async function load() {
    setLoading(true);
    try {
      const [p, all] = await Promise.all([
        canSeePending ? ApiService.getPendingUsers() : Promise.resolve([]),
        canSeeAll ? ApiService.getAllUsers() : Promise.resolve([]),
      ]);
      setPending(p);
      setMembers(all.filter((u) => u.isApproved !== false));
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    try {
      await action();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      notify(t("common.error", lang), err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const replace = (u: User) => setMembers((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...u } : x)));

  async function remove(u: User) {
    const ok = await confirmAction({
      title: t("settings.deleteUserTitle", lang),
      message: t("settings.deleteUserConfirm", lang).replace("{name}", fullName(u)),
      confirmLabel: tr("remove"),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!ok) return;
    await run(u.id, async () => {
      await ApiService.deleteUser(u.id);
      setMembers((prev) => prev.filter((x) => x.id !== u.id));
    });
  }

  async function toggleOwner(u: User) {
    const ok = await confirmAction({
      title: tr("ownerConfirm").replace("{name}", fullName(u)),
      confirmLabel: u.isOwner ? tr("removeOwner") : tr("makeOwner"),
      cancelLabel: t("common.cancel", lang),
      destructive: !!u.isOwner,
    });
    if (!ok) return;
    await run(u.id, async () => replace(await ApiService.setOwner(u.id, !u.isOwner)));
  }

  const q = query.trim().toLowerCase();
  const shown = q ? members.filter((u) => fullName(u).toLowerCase().includes(q) || u.email.toLowerCase().includes(q)) : members;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ paddingTop: topPad + 16, paddingBottom: insets.bottom + 80, paddingHorizontal: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.back", lang)} onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={28} color={theme.text} />
          </Pressable>
          <View accessible accessibilityRole="header" accessibilityLabel={tr("title")} style={{ flex: 1, minWidth: 0 }}>
            <Text accessible={false} style={[styles.headerTitle, { color: theme.text }]}>{tr("title")}</Text>
          </View>
        </View>

        {loading ? <ActivityIndicator color={theme.action} /> : loadError ? <LoadErrorNotice onRetry={load} /> : (
          <>
            {canSeePending && (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: pending.length > 0 ? "#F59E0B" : theme.cardBorder }]}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("pending")} ({pending.length})</Text>
                {pending.length === 0 && <Text style={{ color: theme.textTertiary }}>{t("settings.allAccountsApproved", lang)}</Text>}
                {pending.map((u) => (
                  <View key={u.id} style={[styles.row, { borderTopColor: theme.cardBorder }]}>
                    <Text style={[styles.name, { color: theme.text }]}>{fullName(u)}</Text>
                    <Text style={{ color: theme.textTertiary }}>{u.iservUsername ?? u.email}</Text>
                    {canApprove && (
                      <>
                        <Choice
                          label={tr("role")}
                          options={activeRoles.map((r) => ({ key: r.key, label: roles.displayName(r.key, lang) }))}
                          value={pendingRole[u.id] ?? DEFAULT_MEMBER_ROLE}
                          editable
                          onChange={(v) => v && setPendingRole((p) => ({ ...p, [u.id]: v }))}
                        />
                        <Pressable
                          onPress={() => run(u.id, async () => {
                            const approved = await ApiService.approveUser(u.id, pendingRole[u.id] ?? DEFAULT_MEMBER_ROLE);
                            setPending((prev) => prev.filter((x) => x.id !== u.id));
                            setMembers((prev) => [...prev, approved]);
                          })}
                          disabled={busy === u.id}
                          accessibilityRole="button"
                          style={[styles.primaryBtn, { backgroundColor: busy === u.id ? theme.backgroundTertiary : theme.actionFill }]}
                        >
                          {busy === u.id ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.primaryBtnText, { color: theme.onAction }]}>{tr("approve")}</Text>}
                        </Pressable>
                      </>
                    )}
                  </View>
                ))}
              </View>
            )}

            {canSeeAll && (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>{tr("all")} ({members.length})</Text>
                <TextInput value={query} onChangeText={setQuery} placeholder={tr("search")} placeholderTextColor={theme.textTertiary}
                  accessibilityLabel={tr("search")} style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]} />
                {shown.length === 0 && <Text style={{ color: theme.textTertiary }}>{tr("none")}</Text>}
                {shown.map((u) => {
                  const self = u.id === me?.id;
                  const open = expanded === u.id;
                  // Eigentuemerkonten aendern nur Eigentuemer (Server-Regel 4).
                  const editable = !self && (isOwner || !u.isOwner);
                  return (
                    <View key={u.id} style={[styles.row, { borderTopColor: theme.cardBorder }]}>
                      <Pressable onPress={() => setExpanded(open ? null : u.id)} accessibilityRole="button" accessibilityState={{ expanded: open }}
                        style={styles.memberHead}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.name, { color: theme.text }]}>{fullName(u)}</Text>
                          <Text style={{ color: theme.textTertiary, fontSize: 13 }}>
                            {roles.displayName(u.role, lang)}{u.isOwner && isOwner ? ` · ${tr("owner")}` : ""}
                          </Text>
                        </View>
                        {busy === u.id ? <ActivityIndicator color={theme.action} /> : (
                          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} />
                        )}
                      </Pressable>
                      {open && editable && (
                        <View style={{ gap: 10, paddingTop: 6 }}>
                          {canAssign && (
                            <Choice
                              label={tr("role")}
                              options={activeRoles.map((r) => ({ key: r.key, label: roles.displayName(r.key, lang) }))}
                              value={u.role}
                              editable={busy !== u.id}
                              onChange={(v) => v && v !== u.role && run(u.id, async () => replace(await ApiService.updateUserRole(u.id, v)))}
                            />
                          )}
                          {canCorrect && (correcting?.id === u.id ? (
                            <View style={{ gap: 8 }}>
                              <TextInput value={correcting.first} onChangeText={(v) => setCorrecting({ ...correcting, first: v })}
                                accessibilityLabel={t("report.v2.firstName", lang)}
                                style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]} />
                              <TextInput value={correcting.last} onChangeText={(v) => setCorrecting({ ...correcting, last: v })}
                                accessibilityLabel={t("report.v2.lastName", lang)}
                                style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]} />
                              <View style={styles.actions}>
                                <Action label={t("common.cancel", lang)} onPress={() => setCorrecting(null)} />
                                <Action label={t("common.save", lang)} primary
                                  disabled={!correcting.first.trim() || !correcting.last.trim()}
                                  onPress={() => run(u.id, async () => {
                                    replace(await ApiService.correctUserProfile(u.id, correcting.first.trim(), correcting.last.trim()));
                                    setCorrecting(null);
                                  })} />
                              </View>
                            </View>
                          ) : null)}
                          <View style={styles.actions}>
                            {canCorrect && correcting?.id !== u.id && (
                              <Action label={tr("correct")} onPress={() => setCorrecting({ id: u.id, first: u.firstName, last: u.lastName })} />
                            )}
                            {isOwner && (
                              <Action label={u.isOwner ? tr("removeOwner") : tr("makeOwner")} onPress={() => toggleOwner(u)} />
                            )}
                            {canDelete && <Action label={tr("remove")} danger onPress={() => remove(u)} />}
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );

  function Action({ label, onPress, primary, danger, disabled }: { label: string; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean }) {
    return (
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
        style={[styles.action, { backgroundColor: primary ? (disabled ? theme.backgroundTertiary : theme.actionFill) : "transparent", borderColor: danger ? theme.danger : theme.action }]}>
        <Text style={{ color: danger ? theme.danger : primary ? (disabled ? theme.text : theme.onAction) : theme.action, fontFamily: "Inter_600SemiBold" }}>{label}</Text>
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: { minWidth: 44, minHeight: 44, justifyContent: "center", marginLeft: -8 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  cardTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  row: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  memberHead: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8 },
  name: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 44 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  primaryBtn: { minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 15 },
});
