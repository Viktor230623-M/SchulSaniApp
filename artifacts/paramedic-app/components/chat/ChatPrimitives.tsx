import { Ionicons } from "@expo/vector-icons";
import React, { useCallback } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { TabScreenHeader } from "@/components/TabScreenHeader";
import { canSeeManagement } from "@workspace/domain";
import type { ThemeColors } from "@/constants/theme";
import { getTheme, istDunklesThema } from "@/constants/theme";
import { t } from "@/constants/i18n";
import type { AppLanguage, ChatMemberCandidate } from "@/models";
import { has, useAppStore } from "@/store/useAppStore";

export function useChatEnvironment() {
  const language = useAppStore((state) => state.language);
  const lang: AppLanguage = language === "de" ? "de" : "en";
  const theme = getTheme(useAppStore((state) => state.theme));
  const dark = istDunklesThema(theme.background);
  const permissions = useAppStore((state) => state.user?.permissions ?? []);
  const canManage = has("roster.manage");
  const canSeeAdmin = canSeeManagement(permissions);
  const tr = useCallback((key: string) => t(`chat.${key}`, lang), [lang]);
  return { lang, theme, dark, canManage, canSeeAdmin, tr };
}

export function ChatPageHeader({
  title,
  subtitle,
  onBack,
  actions,
  theme,
  lang,
  dark,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onBack?: () => void;
  actions?: React.ReactNode;
  theme: ThemeColors;
  lang: AppLanguage;
  dark: boolean;
}) {
  return <TabScreenHeader title={title} subtitle={subtitle} onBack={onBack} actions={actions} theme={theme} lang={lang} dunkel={dark} />;
}

export function ChatSurface({ children, style, theme, padded = true }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  theme: ThemeColors;
  padded?: boolean;
}) {
  return (
    <View style={[styles.surface, { backgroundColor: theme.card, borderColor: theme.cardBorder }, padded ? styles.surfacePadded : null, style]}>
      {children}
    </View>
  );
}

export function ChatSectionTitle({ children, theme, trailing }: {
  children: React.ReactNode;
  theme: ThemeColors;
  trailing?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>{children}</Text>
      {trailing}
    </View>
  );
}

export function ChatIconAction({ icon, label, onPress, theme, disabled = false, loading = false }: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  theme: ThemeColors;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconAction, { backgroundColor: theme.backgroundSecondary }, pressed ? styles.pressed : null]}
    >
      {loading ? <ActivityIndicator size="small" color={theme.action} /> : <Ionicons accessible={false} name={icon} size={20} color={theme.action} />}
    </Pressable>
  );
}

export function ChatPrimaryAction({ label, onPress, theme, disabled = false, loading = false, icon, outlined = false, fullWidth = false }: {
  label: string;
  onPress: () => void;
  theme: ThemeColors;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  outlined?: boolean;
  fullWidth?: boolean;
}) {
  const unavailable = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: unavailable, busy: loading }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [styles.primaryAction, fullWidth ? styles.primaryActionFullWidth : null, { backgroundColor: unavailable ? theme.backgroundTertiary : theme.actionFill, borderWidth: outlined ? 1 : 0, borderColor: outlined ? (unavailable ? theme.cardBorder : "rgba(5,46,22,0.28)") : undefined }, pressed ? styles.pressed : null]}
    >
      {loading ? <ActivityIndicator size="small" color={outlined ? theme.textSecondary : theme.onAction} /> : icon ? <Ionicons accessible={false} name={icon} size={18} color={unavailable && outlined ? theme.textSecondary : theme.onAction} /> : null}
      <Text style={[styles.primaryActionText, { color: unavailable ? theme.textSecondary : theme.onAction }]}>{label}</Text>
    </Pressable>
  );
}

export function ChatIcon({ icon = "people", theme, size = 22 }: {
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  theme: ThemeColors;
  size?: number;
}) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.chatIcon, { backgroundColor: theme.tintLight }]}>
      <Ionicons name={icon} size={size} color={theme.action} />
    </View>
  );
}

export function ChatCandidateRow({ candidate, selected, retained, onPress, theme, tr }: {
  candidate: ChatMemberCandidate;
  selected: boolean;
  retained: boolean;
  onPress: () => void;
  theme: ThemeColors;
  tr: (key: string) => string;
}) {
  const disabled = !candidate.hasEncryptionKey && !retained;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${candidate.name}${!candidate.hasEncryptionKey ? `, ${tr("memberKeyMissing")}` : ""}`}
      accessibilityHint={!candidate.hasEncryptionKey ? tr("memberKeyMissing") : undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.candidateRow, { backgroundColor: pressed && !disabled ? theme.backgroundSecondary : theme.card, borderColor: theme.cardBorder, opacity: disabled ? 0.62 : 1 }]}
    >
      <View style={[styles.candidateAvatar, { backgroundColor: theme.tintLight }]}>
        <Text style={[styles.candidateInitial, { color: theme.action }]}>{candidate.name.trim().slice(0, 1).toLocaleUpperCase()}</Text>
      </View>
      <View style={styles.candidateCopy}>
        <Text style={[styles.candidateName, { color: disabled ? theme.textTertiary : theme.text }]} numberOfLines={1}>{candidate.name}</Text>
        <Text style={[styles.candidateStatus, { color: !candidate.hasEncryptionKey ? theme.textTertiary : theme.textSecondary }]}>{candidate.hasEncryptionKey ? tr("memberKeyAvailable") : tr("memberKeyMissing")}</Text>
      </View>
      <View style={[styles.checkbox, { backgroundColor: selected ? theme.actionFill : theme.background, borderColor: selected ? theme.actionFill : theme.cardBorder }]}>
        {selected ? <Ionicons accessible={false} name="checkmark" size={16} color={theme.onAction} /> : null}
      </View>
    </Pressable>
  );
}

export function ChatError({ message, theme, onRetry, retryLabel }: {
  message: string;
  theme: ThemeColors;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <View style={[styles.errorCard, { backgroundColor: theme.card, borderColor: theme.danger }]}>
      <Text accessibilityRole="alert" style={[styles.errorText, { color: theme.danger }]}>{message}</Text>
      {onRetry && retryLabel ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryAction}>
        <Text style={[styles.retryText, { color: theme.action }]}>{retryLabel}</Text>
      </Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26, overflow: "hidden" },
  surfacePadded: { padding: 20 },
  sectionTitleRow: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  sectionTitle: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  iconAction: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  primaryAction: { minHeight: 48, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18, borderRadius: 24 },
  primaryActionFullWidth: { alignSelf: "stretch" },
  primaryActionText: { fontSize: 15, lineHeight: 20, fontWeight: "700" },
  chatIcon: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center" },
  candidateRow: { width: "100%", maxWidth: 760, alignSelf: "stretch", minHeight: 72, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  candidateAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  candidateInitial: { fontSize: 16, fontWeight: "700" },
  candidateCopy: { flex: 1, minWidth: 0, gap: 2 },
  candidateName: { fontSize: 15, lineHeight: 21, fontWeight: "600" },
  candidateStatus: { fontSize: 12, lineHeight: 17 },
  checkbox: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  errorCard: { padding: 16, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, gap: 8 },
  errorText: { fontSize: 15, lineHeight: 22 },
  retryAction: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 4 },
  retryText: { fontSize: 15, fontWeight: "700" },
  pressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
});
