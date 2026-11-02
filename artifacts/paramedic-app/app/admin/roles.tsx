import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  CAPABILITY_AREAS,
  CUSTOM_LEVEL,
  PERMISSIONS,
  ROLE_TEMPLATES,
  applyLevel,
  levelFor,
  type AreaKey,
} from "@workspace/domain";
import { LoadErrorNotice } from "@/components/LoadErrorNotice";
import { Choice } from "@/components/report/parts";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useTopPad } from "@/hooks/useTopPad";
import { confirmAction, notify } from "@/lib/dialog";
import type { RoleInfo } from "@/models";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

const COLOR_CHOICES = ["#EF4444", "#F97316", "#F59E0B", "#22C55E", "#14B8A6", "#3B82F6", "#6366F1", "#A855F7", "#EC4899", "#64748B"];

/**
 * Rollen nach Faehigkeitsbereichen und Stufen (docs/product/ROLE_SYSTEM_V2.md).
 * Die App rechnet Stufen in Rechte um; der Server prueft nur Rechte und
 * lehnt ab, was der Handelnde selbst nicht vergeben darf.
 */
export default function RolesScreen() {
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const user = useAppStore((s) => s.user);
  const tr = (k: string) => t(`adminV2.roles.${k}`, lang);
  const canManage = has("roles.manage");
  const mine = new Set(user?.permissions ?? []);

  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [perms, setPerms] = useState<Record<string, string[]>>({});
  const [advanced, setAdvanced] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string; nameEn: string; color: string | null } | null>(null);
  const [deleting, setDeleting] = useState<{ role: RoleInfo; target?: string } | null>(null);
  const [creating, setCreating] = useState<{ name: string; from: string } | null>(null);

  const name = (r: RoleInfo) => (lang === "en" && r.displayNameEn ? r.displayNameEn : r.displayName);

  async function load() {
    setLoading(true);
    try {
      setRoles(await ApiService.getRoles());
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
    } catch (err) {
      notify(t("common.error", lang), err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function toggle(role: RoleInfo) {
    const next = expanded === role.id ? null : role.id;
    setExpanded(next);
    if (next && !perms[role.id]) {
      await run(role.id, async () => {
        const p = await ApiService.getRolePermissions(role.id);
        setPerms((prev) => ({ ...prev, [role.id]: p }));
      });
    }
  }

  function save(role: RoleInfo, next: string[]) {
    void run(role.id, async () => {
      const saved = await ApiService.setRolePermissions(role.id, next);
      setPerms((prev) => ({ ...prev, [role.id]: saved }));
      Haptics.selectionAsync();
    });
  }

  /** Eine Stufe ist nur waehlbar, wenn der Handelnde alle ihre Rechte selbst hat (Eigentuemer haben alle). */
  const grantable = (permissions: readonly string[]) => !!user?.isOwner || permissions.every((p) => mine.has(p));

  async function confirmDelete() {
    if (!deleting) return;
    const { role, target } = deleting;
    if (role.userCount > 0 && !target) return;
    const targetRole = roles.find((r) => r.key === target);
    const ok = await confirmAction({
      title: tr("deleteConfirm").replace("{name}", name(role)),
      message: role.userCount > 0 && targetRole
        ? tr("deleteWithMembers").replace("{count}", String(role.userCount)).replace("{target}", name(targetRole))
        : undefined,
      confirmLabel: tr("delete"),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!ok) return;
    await run(role.id, async () => {
      await ApiService.deleteRole(role.id, role.userCount > 0 ? target : undefined);
      setDeleting(null);
      await load();
    });
  }

  async function createRole() {
    if (!creating || creating.name.trim().length === 0) return;
    const template = ROLE_TEMPLATES.find((tpl) => tpl.key === creating.from);
    await run("__create__", async () => {
      await ApiService.createRole({
        displayName: creating.name.trim(),
        ...(template ? { templateKey: template.key } : { fromRoleId: creating.from }),
      });
      setCreating(null);
      await load();
    });
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad + 16, paddingBottom: insets.bottom + 80, paddingHorizontal: 16, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.back", lang)} onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={28} color={theme.text} />
          </Pressable>
          <View accessible accessibilityRole="header" accessibilityLabel={tr("title")} style={{ flex: 1, minWidth: 0 }}>
            <Text accessible={false} style={[styles.headerTitle, { color: theme.text }]}>{tr("title")}</Text>
          </View>
        </View>

        {!canManage ? (
          <Text style={{ color: theme.textTertiary }}>{t("crypto.noAccess", lang)}</Text>
        ) : loading ? (
          <ActivityIndicator color={theme.action} />
        ) : loadError ? (
          <LoadErrorNotice onRetry={load} />
        ) : (
          <>
            <Text style={[styles.hint, { color: theme.textSecondary }]}>{tr("intro")}</Text>
            {roles.map((role) => {
              const open = expanded === role.id;
              const p = perms[role.id];
              return (
                <View key={role.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: role.isActive ? 1 : 0.75 }]}>
                  <Pressable onPress={() => toggle(role)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.roleRow}>
                    <View style={[styles.swatch, { backgroundColor: role.color ?? "#9CA3AF" }]} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[styles.roleName, { color: theme.text }]}>{name(role)}</Text>
                      <View style={styles.badgeRow}>
                        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{role.userCount} {tr("members")}</Text>
                        {role.isSystem && <Badge label={tr("standard")} color={theme.action} />}
                        {!role.isActive && <Badge label={tr("inactive")} color="#6B7280" />}
                        {role.isLegacy && <Badge label={tr("legacy")} color="#D97706" />}
                      </View>
                    </View>
                    {busy === role.id ? <ActivityIndicator color={theme.action} /> : (
                      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} />
                    )}
                  </Pressable>

                  {open && p && (
                    <View style={{ gap: 12 }}>
                      {role.isLegacy && <Text style={[styles.hint, { color: "#B45309" }]}>{tr("legacyHint")}</Text>}
                      {CAPABILITY_AREAS.map((area) => {
                        const current = levelFor(area.key as AreaKey, p);
                        const options = area.levels.map((l) => ({
                          key: l.key,
                          label: `${l.label[lang]}${grantable(l.permissions) ? "" : " 🔒"}`,
                        }));
                        return (
                          <View key={area.key} style={{ gap: 4 }}>
                            <Choice
                              label={area.label[lang]}
                              options={current === CUSTOM_LEVEL ? [...options, { key: CUSTOM_LEVEL, label: tr("custom") }] : options}
                              value={current}
                              editable={busy !== role.id}
                              onChange={(level) => {
                                if (!level || level === CUSTOM_LEVEL || level === current) return;
                                const lvl = area.levels.find((l) => l.key === level)!;
                                if (!grantable(lvl.permissions)) { notify(tr("notAllowed")); return; }
                                save(role, applyLevel(p, area.key as AreaKey, level));
                              }}
                            />
                          </View>
                        );
                      })}

                      <Pressable
                        onPress={() => setAdvanced((a) => ({ ...a, [role.id]: !a[role.id] }))}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: !!advanced[role.id] }}
                        style={styles.linkRow}
                      >
                        <Ionicons name={advanced[role.id] ? "chevron-up" : "chevron-down"} size={16} color={theme.action} />
                        <Text style={{ color: theme.action, fontFamily: "Inter_500Medium" }}>{tr("advanced")}</Text>
                      </Pressable>
                      {advanced[role.id] && (
                        <View style={{ gap: 2 }}>
                          <Text style={[styles.hint, { color: theme.textSecondary }]}>{tr("advancedHint")}</Text>
                          {PERMISSIONS.map((perm) => {
                            const on = p.includes(perm.key);
                            const locked = !grantable([perm.key]) || (perm.ownerOnly && !user?.isOwner && !on);
                            return (
                              <Pressable
                                key={perm.key}
                                disabled={locked || busy === role.id}
                                onPress={() => save(role, on ? p.filter((x) => x !== perm.key) : [...p, perm.key])}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: on, disabled: locked }}
                                style={[styles.permRow, { opacity: locked ? 0.5 : 1 }]}
                              >
                                <Ionicons name={on ? "checkbox" : "square-outline"} size={20} color={theme.action} />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ color: theme.text }}>{perm.description}</Text>
                                  <Text style={{ color: theme.textTertiary, fontSize: 11 }}>
                                    {perm.key}{perm.ownerOnly ? ` · ${tr("ownerOnly")}` : ""}
                                  </Text>
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}

                      {renaming?.id === role.id ? (
                        <View style={{ gap: 8 }}>
                          <TextInput
                            value={renaming.name}
                            onChangeText={(v) => setRenaming({ ...renaming, name: v })}
                            accessibilityLabel={tr("rename")}
                            style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]}
                          />
                          <TextInput
                            value={renaming.nameEn}
                            onChangeText={(v) => setRenaming({ ...renaming, nameEn: v })}
                            placeholder={tr("nameEn")}
                            placeholderTextColor={theme.textTertiary}
                            accessibilityLabel={tr("nameEn")}
                            style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]}
                          />
                          <View style={styles.badgeRow}>
                            {COLOR_CHOICES.map((c) => (
                              <Pressable key={c} onPress={() => setRenaming({ ...renaming, color: c })} accessibilityRole="radio"
                                accessibilityState={{ selected: renaming.color === c }} accessibilityLabel={c}
                                style={styles.colorDotTarget}>
                                <View style={[styles.colorDot, { backgroundColor: c, borderColor: renaming.color === c ? theme.text : "transparent" }]} />
                              </Pressable>
                            ))}
                          </View>
                          <View style={styles.actions}>
                            <Action label={t("common.cancel", lang)} onPress={() => setRenaming(null)} />
                            <Action label={t("common.save", lang)} primary disabled={!renaming.name.trim()} onPress={() => run(role.id, async () => {
                              await ApiService.updateRole(role.id, {
                                displayName: renaming.name.trim(),
                                displayNameEn: renaming.nameEn.trim() || null,
                                color: renaming.color,
                              });
                              setRenaming(null);
                              await load();
                            })} />
                          </View>
                        </View>
                      ) : deleting?.role.id === role.id ? (
                        <View style={{ gap: 8 }}>
                          {role.userCount > 0 && (
                            <Choice
                              label={tr("transferTarget")}
                              options={roles.filter((r) => r.id !== role.id && r.isActive).map((r) => ({ key: r.key, label: name(r) }))}
                              value={deleting.target}
                              editable
                              onChange={(v) => setDeleting({ role, target: v })}
                            />
                          )}
                          <View style={styles.actions}>
                            <Action label={t("common.cancel", lang)} onPress={() => setDeleting(null)} />
                            <Action label={role.userCount > 0 ? tr("transferAndDelete") : tr("delete")} danger
                              disabled={role.userCount > 0 && !deleting.target} onPress={confirmDelete} />
                          </View>
                        </View>
                      ) : (
                        <View style={styles.actions}>
                          <Action label={tr("rename")} onPress={() => setRenaming({ id: role.id, name: role.displayName, nameEn: role.displayNameEn ?? "", color: role.color })} />
                          <Action label={tr("duplicate")} onPress={() => setCreating({ name: `${role.displayName} ${tr("copySuffix")}`, from: role.id })} />
                          <Action label={role.isActive ? tr("disable") : tr("enable")} onPress={() => run(role.id, async () => {
                            await ApiService.setRoleActive(role.id, !role.isActive);
                            await load();
                          })} />
                          {!role.isSystem && (
                            <Action label={role.isLegacy && role.userCount > 0 ? tr("transferAndDelete") : tr("delete")} danger
                              onPress={() => setDeleting({ role })} />
                          )}
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}

            {creating ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder, gap: 10 }]}>
                <Text style={[styles.roleName, { color: theme.text }]}>{tr("newRole")}</Text>
                <TextInput
                  value={creating.name}
                  onChangeText={(v) => setCreating({ ...creating, name: v })}
                  placeholder={tr("newRoleName")}
                  placeholderTextColor={theme.textTertiary}
                  accessibilityLabel={tr("newRoleName")}
                  style={[styles.input, { color: theme.text, borderColor: theme.cardBorder, backgroundColor: theme.background }]}
                />
                <Choice
                  label={tr("startFrom")}
                  options={[
                    ...ROLE_TEMPLATES.map((tpl) => ({ key: tpl.key as string, label: tpl.name[lang] })),
                    ...roles.filter((r) => !r.templateKey).map((r) => ({ key: r.id, label: name(r) })),
                  ]}
                  value={creating.from}
                  editable
                  onChange={(v) => v && setCreating({ ...creating, from: v })}
                />
                <View style={styles.actions}>
                  <Action label={t("common.cancel", lang)} onPress={() => setCreating(null)} />
                  <Action label={tr("create")} primary disabled={!creating.name.trim() || busy === "__create__"} onPress={createRole} />
                </View>
              </View>
            ) : (
              <Pressable onPress={() => setCreating({ name: "", from: "sanitaeter" })} accessibilityRole="button"
                style={[styles.primaryBtn, { backgroundColor: theme.actionFill }]}>
                <Ionicons name="add" size={18} color={theme.onAction} />
                <Text style={[styles.primaryBtnText, { color: theme.onAction }]}>{tr("newRole")}</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );

  function Badge({ label, color }: { label: string; color: string }) {
    return (
      <View style={[styles.badge, { backgroundColor: color + "22" }]}>
        <Text style={{ color, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>{label}</Text>
      </View>
    );
  }

  function Action({ label, onPress, primary, danger, disabled }: { label: string; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean }) {
    const color = danger ? theme.danger : primary ? theme.onAction : theme.action;
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        style={[styles.action, {
          backgroundColor: primary ? (disabled ? theme.backgroundTertiary : theme.actionFill) : "transparent",
          borderColor: danger ? theme.danger : theme.action,
        }]}
      >
        <Text style={{ color: disabled && primary ? theme.text : color, fontFamily: "Inter_600SemiBold" }}>{label}</Text>
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  backBtn: { minWidth: 44, minHeight: 44, justifyContent: "center", marginLeft: -8 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold" },
  hint: { fontSize: 13, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  roleRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  roleName: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  permRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 44 },
  colorDotTarget: { width: 44, height: 44, justifyContent: "center", alignItems: "center", borderRadius: 22 },
  colorDot: { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  primaryBtn: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", minHeight: 48, borderRadius: 12 },
  primaryBtnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 15 },
});
