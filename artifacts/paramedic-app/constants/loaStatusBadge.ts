import type { LOAStatus } from "@/models";

export const LOA_STATUS_BADGE_ALPHA = 0.14;

export const LOA_STATUS_BADGE_PALETTE: Record<LOAStatus, {
  color: string;
  text: { light: string; dark: string };
}> = {
  pending: { color: "#F97316", text: { light: "#9A3412", dark: "#FDBA74" } },
  approved: { color: "#22C55E", text: { light: "#166534", dark: "#86EFAC" } },
  rejected: { color: "#EF4444", text: { light: "#B91C1C", dark: "#FCA5A5" } },
  appealed: { color: "#8B5CF6", text: { light: "#5B21B6", dark: "#C4B5FD" } },
};
