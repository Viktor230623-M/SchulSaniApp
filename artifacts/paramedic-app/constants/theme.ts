import type { AppTheme } from "@/models";

export interface ThemeColors {
  background: string;
  backgroundSecondary: string;
  backgroundTertiary: string;
  card: string;
  cardBorder: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  tint: string;
  action: string;
  actionFill: string;
  onAction: string;
  tintLight: string;
  tintDark: string;
  tabBar: string;
  tabBarBorder: string;
  tabBarActive: string;
  tabBarInactive: string;
  inputBackground: string;
  inputBorder: string;
  danger: string;
  dangerText: string;
  warning: string;
  success: string;
  overlay: string;
  shadow: string;
}

const lightTheme: ThemeColors = {
  background: "#F7F7F9",
  backgroundSecondary: "#F1F1F5",
  backgroundTertiary: "#E8E8ED",
  card: "#FFFFFF",
  cardBorder: "#D9D9DE",
  text: "#111827",
  textSecondary: "#6B7280",
  textTertiary: "#4B5563",
  tint: "#22C55E",
  action: "#166534",
  actionFill: "#4ADE80",
  onAction: "#052E16",
  tintLight: "#DCFCE7",
  tintDark: "#16A34A",
  tabBar: "#FFFFFF",
  tabBarBorder: "#E5E7EB",
  tabBarActive: "#166534",
  tabBarInactive: "#6B7280",
  inputBackground: "#F9FAFB",
  inputBorder: "#E5E7EB",
  danger: "#EF4444",
  dangerText: "#B91C1C",
  warning: "#F97316",
  success: "#22C55E",
  overlay: "rgba(0,0,0,0.5)",
  shadow: "rgba(0,0,0,0.08)",
};

const darkTheme: ThemeColors = {
  background: "#111113",
  backgroundSecondary: "#1B1B1F",
  backgroundTertiary: "#29292E",
  card: "#1B1B1F",
  cardBorder: "#38383F",
  text: "#F9FAFB",
  textSecondary: "#9CA3AF",
  textTertiary: "#9CA3AF",
  tint: "#22C55E",
  action: "#86EFAC",
  actionFill: "#86EFAC",  onAction: "#052E16",
  tintLight: "#052E16",
  tintDark: "#16A34A",
  tabBar: "#1A1A1A",
  tabBarBorder: "#2E2E2E",
  tabBarActive: "#22C55E",
  tabBarInactive: "#8A8F99",
  inputBackground: "#242424",
  inputBorder: "#2E2E2E",
  danger: "#EF4444",
  dangerText: "#F87171",
  warning: "#F97316",
  success: "#22C55E",
  overlay: "rgba(0,0,0,0.7)",
  shadow: "rgba(0,0,0,0.3)",
};

export const THEMES: Record<AppTheme, ThemeColors> = {
  light: lightTheme,
  dark: darkTheme,
};

export function getTheme(theme: AppTheme): ThemeColors {
  return THEMES[theme] ?? lightTheme;
}

/** `#RRGGBB` als `rgba(...)` mit gegebener Deckung. Andere Schreibweisen bleiben unveraendert. */
export function withAlpha(hex: string, alpha: number): string {
  const treffer = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!treffer) return hex;
  const wert = parseInt(treffer[1]!, 16);
  return `rgba(${(wert >> 16) & 255},${(wert >> 8) & 255},${wert & 255},${alpha})`;
}

/**
 * Helligkeit nach der Wahrnehmung, nicht nach dem Mittelwert -- Gruen wiegt
 * schwerer als Blau. Damit erkennt eine Komponente ein dunkles Thema selbst,
 * statt sich auf eine gepflegte Liste von Themennamen zu verlassen, die beim
 * naechsten neuen Thema wieder falsch waere.
 */
export function istDunklesThema(hintergrund: string): boolean {
  const treffer = /^#([0-9a-f]{6})$/i.exec(hintergrund.trim());
  if (!treffer) return false;
  const wert = parseInt(treffer[1]!, 16);
  const r = ((wert >> 16) & 255) / 255;
  const g = ((wert >> 8) & 255) / 255;
  const b = (wert & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
}
