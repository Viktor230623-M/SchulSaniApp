import { AppIcon } from "@/components/AppIcon";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTopPad } from "@/hooks/useTopPad";
import { getTheme, withAlpha } from "@/constants/theme";
import type { AppLanguage, PermissionDef, RoleInfo } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import { t } from "@/constants/i18n";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

/** Mirrors the server-side gate; the API is the real guard, this only hides the UI. */

const PATIENT_DATA_PERMISSIONS = new Set(["reports.see_patient_info", "reports.read_all"]);

const COLOR_CHOICES = [
  "#EF4444", "#F97316", "#F59E0B", "#22C55E", "#14B8A6",
  "#3B82F6", "#6366F1", "#A855F7", "#EC4899", "#64748B",
];

/** Klartext-Gruppennamen je Bereichspraefix eines Berechtigungsschluessels. */
const PERMISSION_GROUP_LABELS: Record<string, string> = {
  users: "settings.roleGroupUsers",
  news: "settings.roleGroupNews",
  loa: "settings.roleGroupLoa",
  missions: "settings.roleGroupMissions",
  activity: "settings.roleGroupActivity",
  notifications: "settings.roleGroupNotifications",
  reports: "settings.roleGroupReports",
  roster: "settings.roleGroupRoster",
  roles: "settings.roleGroupRoles",
};

const ROLE_DESC_KEYS: Record<string, string> = {
  owner: "settings.roleDescOwner",
  admin: "settings.roleDescAdmin",
  sanitaeter_leitung_admin: "settings.roleDescSanitaeterLeitungAdmin",
  sanitaeter_leitung: "settings.roleDescSanitaeterLeitung",
  sanitaeter: "settings.roleDescSanitaeter",
  teacher: "settings.roleDescTeacher",
};

function permissionGroupKey(permKey: string): string {
  return permKey.split(".")[0] ?? "";
}

/** Rollen-Kurzbeschreibung: bekannte Systemrollen haben einen Klartext, eigene Rollen einen generischen. */
function roleDescription(role: RoleInfo, lang: AppLanguage): string {
  const key = ROLE_DESC_KEYS[role.key];
  if (key) return t(key as any, lang);
  return t("settings.roleDescCustom", lang);
}

export default function RolesScreen() {
  const insets = useSafeAreaInsets();
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const topPad = useTopPad();
  const lang = useAppStore((s) => s.language);
  const canManage = has("roles.manage");

  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [catalog, setCatalog] = useState<PermissionDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [loadingPermissions, setLoadingPermissions] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");

  const [busyRoleId, setBusyRoleId] = useState<string | null>(null);

  async function loadRoles() {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await ApiService.getRoles();
      setRoles(Array.isArray(data) ? data.slice().sort((a, b) => a.sortOrder - b.sortOrder) : []);
    } catch (err) {
      setLoadError(true);
      setRoles([]);
      if (!(err instanceof Error && /401|403/.test(err.message))) {
        await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.roleLoadFailed", lang));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!canManage) { setLoading(false); return; }
    loadRoles();
    ApiService.getPermissionCatalog().then(setCatalog).catch(() => {});
  }, [canManage]);

  async function toggleExpand(roleId: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (expandedId === roleId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(roleId);
    if (!rolePermissions[roleId]) {
      setLoadingPermissions(true);
      try {
        const perms = await ApiService.getRolePermissions(roleId);
        setRolePermissions((prev) => ({ ...prev, [roleId]: perms }));
      } catch (err) {
        await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.permissionsLoadFailed", lang));
      } finally {
        setLoadingPermissions(false);
      }
    }
  }

  async function togglePermission(role: RoleInfo, permKey: string) {
    if (permKey === "roles.manage") return; // ueber die Oberflaeche gesperrt, siehe Katalog-Anzeige
    const current = rolePermissions[role.id] ?? [];
    const alreadyGranted = current.includes(permKey);

    if (!alreadyGranted && PATIENT_DATA_PERMISSIONS.has(permKey)) {
      const confirmed = await confirmAction({
        title: t("settings.patientDataAccessTitle", lang),
        message: t("settings.patientDataAccessMessage", lang).replace("{name}", role.displayName),
        confirmLabel: t("settings.grantPatientDataAccess", lang),
        destructive: true,
      });
      if (!confirmed) return;
    }

    const next = alreadyGranted ? current.filter((p) => p !== permKey) : [...current, permKey];
    setRolePermissions((prev) => ({ ...prev, [role.id]: next }));
    try {
      const saved = await ApiService.setRolePermissions(role.id, next);
      setRolePermissions((prev) => ({ ...prev, [role.id]: saved }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      // Serverfehler im Klartext, u.a. die Aussperrsicherung (409) — keine
      // Vorab-Ausgrauung, die Fehlermeldung ist die einzige Anzeige davon.
      setRolePermissions((prev) => ({ ...prev, [role.id]: current }));
      await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.permissionChangeFailed", lang));
    }
  }

  async function handleCreate() {
    if (!newKey.trim() || !newName.trim()) return;
    setBusyRoleId("__create__");
    try {
      await ApiService.createRole({ key: newKey.trim(), displayName: newName.trim() });
      setNewKey("");
      setNewName("");
      setCreating(false);
      await loadRoles();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.roleCreateFailed", lang));
    } finally {
      setBusyRoleId(null);
    }
  }

  function startEdit(role: RoleInfo) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setEditingId(role.id);
    setEditName(role.displayName);
    setEditColor(role.color);
  }

  async function saveEdit(role: RoleInfo) {
    if (!editName.trim()) return;
    setBusyRoleId(role.id);
    try {
      await ApiService.updateRole(role.id, { displayName: editName.trim(), color: editColor });
      setEditingId(null);
      await loadRoles();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.roleUpdateFailed", lang));
    } finally {
      setBusyRoleId(null);
    }
  }

  async function handleDelete(role: RoleInfo) {
    // Warnung, wenn der Rolle noch Personen zugewiesen sind — vor der
    // generischen Loesch-Bestaetigung.
    if (role.userCount > 0) {
      const warned = await confirmAction({
        title: t("settings.roleDeleteTitle", lang),
        message: t("settings.roleDeleteHasUsers", lang)
          .replace("{name}", role.displayName)
          .replace("{n}", String(role.userCount)),
        confirmLabel: t("common.delete", lang),
        destructive: true,
      });
      if (!warned) return;
    }
    const confirmed = await confirmAction({
      title: t("settings.roleDeleteTitle", lang),
      message: t("settings.roleDeleteConfirm", lang).replace("{name}", role.displayName),
      confirmLabel: t("common.delete", lang),
      destructive: true,
    });
    if (!confirmed) return;
    setBusyRoleId(role.id);
    try {
      await ApiService.deleteRole(role.id);
      if (expandedId === role.id) setExpandedId(null);
      await loadRoles();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      // 409: entweder noch Nutzer zugeordnet oder die letzte Traegerin einer
      // essenziellen Berechtigung — kein automatisches Umhaengen, der Server
      // sagt im Klartext, warum es nicht geht.
      await notify(t("settings.roleDeleteUnavailable", lang), err instanceof Error ? err.message : t("settings.roleDeleteFailed", lang));
    } finally {
      setBusyRoleId(null);
    }
  }

  if (!canManage) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, paddingTop: topPad + 40 }]}>
        <Text style={[styles.notAllowed, { color: theme.textSecondary }]}>{t("common.accessDenied", lang)}.</Text>
      </View>
    );
  }

  // Berechtigungskatalog nach Bereich gruppieren und die Reihenfolge der
  // Bereiche stabil halten (Reihenfolge des Katalogs, nicht alphabetisch).
  const catalogByGroup = catalog.reduce<Record<string, PermissionDef[]>>((acc, perm) => {
    if (perm.hiddenFromUi && perm.key !== "roles.manage") return acc;
    const group = permissionGroupKey(perm.key);
    (acc[group] ??= []).push(perm);
    return acc;
  }, {});

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: topPad + 16,
          paddingBottom: insets.bottom + 80,
          paddingHorizontal: 16,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.headerRow, { borderBottomColor: theme.cardBorder }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zurück"
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.back(); }}
            style={styles.backBtn}
          >
            <AppIcon weight="bold" sf="chevron.left" ion="chevron-back" size={28} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>{t("settings.manageRoles", lang)}</Text>
        </View>

        {loading ? (
          <RoleSkeleton theme={theme} />
        ) : loadError ? (
          <View style={[styles.stateCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <AppIcon weight="bold" sf="icloud.slash" ion="cloud-offline-outline" size={40} color={theme.textTertiary} />
            <Text style={[styles.stateTitle, { color: theme.text }]}>{t("settings.rolesLoadError", lang)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.retry", lang)}
              onPress={loadRoles}
              style={[styles.primaryBtn, { backgroundColor: theme.tint }]}
            >
              <AppIcon weight="semibold" sf="arrow.clockwise" ion="refresh" size={16} color="#fff" />
              <Text style={styles.primaryBtnText}>{t("common.retry", lang)}</Text>
            </Pressable>
          </View>
        ) : roles.length === 0 ? (
          <View style={[styles.stateCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <AppIcon weight="bold" sf="person.2" ion="people-outline" size={40} color={theme.textTertiary} />
            <Text style={[styles.stateTitle, { color: theme.text }]}>{t("settings.rolesEmpty", lang)}</Text>
            <Text style={[styles.stateBody, { color: theme.textSecondary }]}>{t("settings.rolesEmptyHint", lang)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("settings.createRole", lang)}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setCreating(true); }}
              style={[styles.primaryBtn, { backgroundColor: theme.tint }]}
            >
              <AppIcon weight="semibold" sf="plus" ion="add" size={16} color="#fff" />
              <Text style={styles.primaryBtnText}>{t("settings.createRole", lang)}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {roles.map((role) => {
              const expanded = expandedId === role.id;
              const isEditing = editingId === role.id;
              const busy = busyRoleId === role.id;
              const perms = rolePermissions[role.id] ?? [];
              const swatch = role.color ?? "#9CA3AF";

              return (
                <View key={role.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${role.displayName}, ${roleDescription(role, lang)}, ${role.userCount} ${t("settings.userCount", lang)}`}
                    onPress={() => toggleExpand(role.id)}
                    style={styles.roleRow}
                  >
                    <View style={[styles.swatch, { backgroundColor: swatch }]} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={[styles.roleName, { color: theme.text }]}>
                        {lang === "en" && role.displayNameEn ? role.displayNameEn : role.displayName}
                      </Text>
                      <Text style={[styles.roleDesc, { color: theme.textSecondary }]} numberOfLines={2}>
                        {roleDescription(role, lang)}
                      </Text>
                      <View style={styles.roleMetaRow}>
                        <AppIcon sf="person" ion="person-outline" size={13} color={theme.textTertiary} />
                        <Text style={[styles.roleMeta, { color: theme.textTertiary }]}>
                          {role.userCount} {t("settings.userCount", lang)}
                        </Text>
                      </View>
                    </View>
                    <AppIcon weight="medium" sf={expanded ? "chevron.up" : "chevron.down"} ion={expanded ? "chevron-up" : "chevron-down"} size={18} color={theme.textTertiary} />
                  </Pressable>

                  <View style={styles.actionRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t("common.edit", lang)} ${role.displayName}`}
                      onPress={() => startEdit(role)}
                      style={[styles.smallBtn, { borderColor: theme.cardBorder }]}
                    >
                      <AppIcon weight="medium" sf="pencil" ion="pencil-outline" size={15} color={theme.text} />
                      <Text style={[styles.smallBtnText, { color: theme.text }]}>{t("common.edit", lang)}</Text>
                    </Pressable>
                    {!role.isSystem && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t("common.delete", lang)} ${role.displayName}`}
                        onPress={() => handleDelete(role)}
                        disabled={busy}
                        style={[styles.smallBtn, { borderColor: withAlpha(theme.danger, 0.45), opacity: busy ? 0.5 : 1 }]}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color={theme.danger} />
                        ) : (
                          <>
                            <AppIcon weight="medium" sf="trash" ion="trash-outline" size={15} color={theme.danger} />
                            <Text style={[styles.smallBtnText, { color: theme.danger }]}>{t("common.delete", lang)}</Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>

                  {isEditing && (
                    <View style={[styles.editBox, { borderTopColor: theme.cardBorder }]}>
                      <TextInput
                        value={editName}
                        onChangeText={setEditName}
                        placeholder={t("settings.roleDisplayNamePlaceholder", lang)}
                        placeholderTextColor={theme.textTertiary}
                        accessibilityLabel={t("settings.roleDisplayNamePlaceholder", lang)}
                        style={[styles.input, { backgroundColor: theme.background, borderColor: theme.cardBorder, color: theme.text }]}
                      />
                      <View style={styles.colorRow}>
                        {COLOR_CHOICES.map((c) => (
                          <Pressable
                            key={c}
                            accessibilityRole="button"
                            accessibilityLabel={c}
                            onPress={() => setEditColor(c)}
                            style={[
                              styles.colorDot,
                              { backgroundColor: c, borderColor: editColor === c ? theme.text : "transparent" },
                            ]}
                          />
                        ))}
                      </View>
                      <View style={styles.editActions}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setEditingId(null)}
                          style={[styles.secondaryBtn, { borderColor: theme.cardBorder }]}
                        >
                          <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => saveEdit(role)}
                          disabled={busy}
                          style={[styles.primaryBtn, { backgroundColor: theme.tint, opacity: busy ? 0.5 : 1 }]}
                        >
                          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.primaryBtnText}>{t("common.save", lang)}</Text>}
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {expanded && (
                    <View style={[styles.permBox, { borderTopColor: theme.cardBorder }]}>
                      {loadingPermissions && !rolePermissions[role.id] ? (
                        <ActivityIndicator color={theme.tint} style={{ marginVertical: 14 }} />
                      ) : (
                        Object.entries(catalogByGroup).map(([group, permsInGroup]) => {
                          const groupLabel = PERMISSION_GROUP_LABELS[group];
                          return (
                            <View key={group} style={styles.permGroup}>
                              <Text style={[styles.permGroupTitle, { color: theme.textTertiary }]}>
                                {groupLabel ? t(groupLabel as any, lang) : group}
                              </Text>
                              {permsInGroup.map((p) => {
                                const locked = p.key === "roles.manage";
                                const checked = perms.includes(p.key);
                                return (
                                  <Pressable
                                    key={p.key}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked }}
                                    accessibilityLabel={p.description}
                                    onPress={() => togglePermission(role, p.key)}
                                    disabled={locked}
                                    style={[styles.permRow, { opacity: locked ? 0.5 : 1 }]}
                                  >
                                    <AppIcon
                                      sf={checked ? "checkmark.square.fill" : "square"}
                                      ion={checked ? "checkbox" : "square-outline"}
                                      size={22}
                                      color={locked ? theme.textTertiary : checked ? theme.tint : theme.textSecondary}
                                    />
                                    <View style={{ flex: 1 }}>
                                      <Text style={[styles.permDesc, { color: theme.text }]}>{p.description}</Text>
                                      {locked && (
                                        <Text style={[styles.permLockedHint, { color: theme.textTertiary }]}>
                                          {t("settings.roleLockedHint", lang)}
                                        </Text>
                                      )}
                                    </View>
                                  </Pressable>
                                );
                              })}
                            </View>
                          );
                        })
                      )}
                    </View>
                  )}
                </View>
              );
            })}

            {creating ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
                <Text style={[styles.cardTitle, { color: theme.tint }]}>{t("settings.newRole", lang)}</Text>
                <TextInput
                  value={newKey}
                  onChangeText={setNewKey}
                  placeholder={t("settings.roleKeyPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel={t("settings.roleKeyPlaceholder", lang)}
                  style={[styles.input, { backgroundColor: theme.background, borderColor: theme.cardBorder, color: theme.text }]}
                />
                <TextInput
                  value={newName}
                  onChangeText={setNewName}
                  placeholder={t("settings.roleDisplayNamePlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  accessibilityLabel={t("settings.roleDisplayNamePlaceholder", lang)}
                  style={[styles.input, { backgroundColor: theme.background, borderColor: theme.cardBorder, color: theme.text }]}
                />
                <View style={styles.editActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { setCreating(false); setNewKey(""); setNewName(""); }}
                    style={[styles.secondaryBtn, { borderColor: theme.cardBorder }]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleCreate}
                    disabled={busyRoleId === "__create__" || !newKey.trim() || !newName.trim()}
                    style={[
                      styles.primaryBtn,
                      { backgroundColor: theme.tint, opacity: !newKey.trim() || !newName.trim() ? 0.5 : 1 },
                    ]}
                  >
                    {busyRoleId === "__create__" ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.primaryBtnText}>{t("settings.roleCreate", lang)}</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("settings.createRole", lang)}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setCreating(true); }}
                style={[styles.addBtn, { borderColor: theme.tint }]}
              >
                <AppIcon weight="semibold" sf="plus" ion="add" size={18} color={theme.tint} />
                <Text style={[styles.addBtnText, { color: theme.tint }]}>{t("settings.createRole", lang)}</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Lade-Zustand ohne Spinner-Sprung: drei stabile Platzhalter-Karten. */
function RoleSkeleton({ theme }: { theme: ReturnType<typeof getTheme> }) {
  const block = { backgroundColor: theme.backgroundTertiary };
  return (
    <View style={{ gap: 14 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View style={styles.roleRow}>
            <View style={[styles.swatch, block]} />
            <View style={{ flex: 1, gap: 8 }}>
              <View style={[styles.skeletonLine, { width: "55%", ...block }]} />
              <View style={[styles.skeletonLine, { width: "85%", ...block }]} />
              <View style={[styles.skeletonLine, { width: "35%", ...block }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  notAllowed: { textAlign: "center", fontSize: 15, fontWeight: "500" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 14,
  },
  backBtn: { minWidth: 44, minHeight: 44, justifyContent: "center" },
  headerTitle: { fontSize: 20, fontWeight: "700", marginLeft: 4 },
  stateCard: {
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    padding: 28,
    marginTop: 8,
  },
  stateTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  stateBody: { fontSize: 13, lineHeight: 19, fontWeight: "400", textAlign: "center", maxWidth: 320 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 14, gap: 12 },
  cardTitle: { fontSize: 14, fontWeight: "700", letterSpacing: 0.3 },
  roleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  swatch: { width: 14, height: 14, borderRadius: 5 },
  roleName: { fontSize: 16, fontWeight: "600" },
  roleDesc: { fontSize: 12, lineHeight: 17, fontWeight: "400" },
  roleMetaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  roleMeta: { fontSize: 12, fontWeight: "400" },
  actionRow: { flexDirection: "row", gap: 10 },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: "center",
  },
  smallBtnText: { fontSize: 13, fontWeight: "500" },
  editBox: { borderTopWidth: 1, marginTop: 4, paddingTop: 12, gap: 12 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 14, fontWeight: "400", minHeight: 48 },
  colorRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  colorDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  editActions: { flexDirection: "row", gap: 10, justifyContent: "flex-end" },
  secondaryBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: "center" },
  secondaryBtnText: { fontSize: 13, fontWeight: "500" },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 18,
    minHeight: 44,
    minWidth: 90,
  },
  primaryBtnText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  permBox: { borderTopWidth: 1, marginTop: 4, paddingTop: 10, gap: 14 },
  permGroup: { gap: 2 },
  permGroupTitle: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  permRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, minHeight: 44, paddingVertical: 8 },
  permDesc: { fontSize: 13, lineHeight: 18, fontWeight: "400" },
  permLockedHint: { fontSize: 11, fontWeight: "400", marginTop: 2, fontStyle: "italic" },
  skeletonLine: { height: 12, borderRadius: 6 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 12,
    minHeight: 48,
  },
  addBtnText: { fontSize: 14, fontWeight: "600" },
});
