import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import React, { useRef, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GLASS } from "@/constants/glass";
import { t } from "@/constants/i18n";
import { istDunklesThema, type ThemeColors } from "@/constants/theme";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { AppLanguage } from "@/models";

const statuses = {
  open: { key: "report.v2.filterOpen", icon: "document-text-outline" },
  completed: { key: "report.v2.filterCompleted", icon: "checkmark-circle-outline" },
  archive: { key: "report.v2.filterArchive", icon: "archive-outline" },
} as const;

export type ReportView = keyof typeof statuses;

interface Props {
  view: ReportView;
  mine: boolean;
  canReadAll: boolean;
  onView: (value: ReportView) => void;
  onMine: (value: boolean) => void;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  reduceTransparency: boolean;
  theme: ThemeColors;
  lang: AppLanguage;
}

function focus(node: React.ComponentRef<typeof View> | null) {
  if (!node) return;
  if (Platform.OS === "web") node.focus();
  else AccessibilityInfo.sendAccessibilityEvent(node, "focus");
}

export function ReportViewPicker({
  view, mine, canReadAll, onView, onMine, open, onOpenChange, reduceTransparency, theme, lang,
}: Props) {
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const selectedStatus = useRef<React.ComponentRef<typeof View>>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const [anchor, setAnchor] = useState({ x: 0, bottom: 0 });
  const reduceMotion = useReduceMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const margin = 12;
  const panelWidth = Math.min(300 * Math.max(1, fontScale), width - safe.left - safe.right - 2 * margin);
  const left = Math.max(safe.left + margin, Math.min(anchor.x, width - safe.right - margin - panelWidth));
  const bottom = height - safe.bottom - margin;
  const top = Math.max(safe.top + margin, Math.min(anchor.bottom + 4, bottom - (canReadAll ? 300 : 132) * fontScale));
  const status = t(statuses[view].key, lang);
  const scope = t(mine ? "report.v2.mine" : "report.v2.all", lang);
  const dark = istDunklesThema(theme.background);

  function show() {
    trigger.current?.measureInWindow((x, y, _width, h) => {
      setAnchor({ x, bottom: y + h });
      onOpenChange(true);
    });
  }

  function close() {
    onOpenChange(false);
    if (Platform.OS === "android") requestAnimationFrame(() => focus(trigger.current));
    if (Platform.OS === "web") {
      setTimeout(() => {
        if (!openRef.current) focus(trigger.current);
      }, reduceMotion ? 0 : 350);
    }
  }

  function row(label: string, icon: keyof typeof Ionicons.glyphMap, selected: boolean, choose: () => void, isStatus = false) {
    return (
      <Pressable
        ref={isStatus && selected ? selectedStatus : undefined}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        onPress={() => {
          if (!selected) choose();
          close();
        }}
        style={({ pressed }) => [
          styles.option,
          { backgroundColor: pressed ? theme.backgroundTertiary : selected ? theme.backgroundSecondary : "transparent" },
        ]}
      >
        <Ionicons name={icon} color={selected ? theme.action : theme.textSecondary} size={21} accessible={false} />
        <Text style={[styles.label, { color: theme.text, fontFamily: selected ? "Inter_600SemiBold" : "Inter_400Regular" }]}>
          {label}
        </Text>
        {selected && <Ionicons name="checkmark" color={theme.action} size={21} accessible={false} />}
      </Pressable>
    );
  }

  function statusRow(value: ReportView) {
    const { key, icon } = statuses[value];
    return row(t(key, lang), icon, value === view, () => onView(value), true);
  }

  return (
    <>
      <Pressable
        ref={trigger}
        testID="report-view-picker"
        accessibilityRole="button"
        accessibilityLabel={t("report.v2.pickView", lang)}
        accessibilityValue={{ text: canReadAll ? `${status}, ${scope}` : status }}
        accessibilityState={{ expanded: open }}
        onPress={show}
        style={({ pressed }) => [styles.trigger, { opacity: pressed ? 0.65 : 1 }]}
      >
        <Text style={[styles.status, { color: theme.text }]}>
          {status}
          {canReadAll && <Text style={[styles.scope, { color: theme.textSecondary }]}>{` · ${scope}`}</Text>}
        </Text>
        <Ionicons name="chevron-down" size={17} color={theme.text} accessible={false} />
      </Pressable>
      <Modal
        transparent
        visible={open}
        animationType={reduceMotion ? "none" : "fade"}
        onRequestClose={close}
        onShow={() => focus(selectedStatus.current)}
        onDismiss={() => focus(trigger.current)}
      >
        <View style={styles.overlay} accessibilityViewIsModal onAccessibilityEscape={close}>
          {!reduceTransparency && Platform.OS !== "android" && (
            <BlurView pointerEvents="none" style={StyleSheet.absoluteFill} tint={dark ? "dark" : "light"} intensity={28} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.close", lang)}
            onPress={close}
            style={[StyleSheet.absoluteFill, { backgroundColor: reduceTransparency ? theme.overlay : "rgba(0,0,0,0.15)" }]}
          />
          <View style={[styles.panel, { top, left, width: panelWidth, maxHeight: bottom - top, backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <ScrollView contentContainerStyle={styles.options} bounces={false}>
              {statusRow("open")}
              {statusRow("completed")}
              {canReadAll && (
                <>
                  {statusRow("archive")}
                  <View style={[styles.divider, { backgroundColor: theme.cardBorder }]} />
                  {row(t("report.v2.allReports", lang), "people-outline", !mine, () => onMine(false))}
                  {row(t("report.v2.mineReports", lang), "person-outline", mine, () => onMine(true))}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 48, maxWidth: "100%", paddingRight: 6 },
  status: { flexShrink: 1, fontFamily: "Inter_600SemiBold", fontSize: 18 },
  scope: { fontFamily: "Inter_500Medium", fontSize: 16 },
  overlay: { flex: 1 },
  panel: {
    position: "absolute", borderRadius: GLASS.sheet.radius, borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000", shadowOpacity: 0.16, shadowOffset: { width: 0, height: 6 }, shadowRadius: 18, elevation: 8,
  },
  options: { padding: 8 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, padding: 12, borderRadius: 16 },
  label: { flex: 1, fontSize: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 12, marginVertical: 7 },
});
