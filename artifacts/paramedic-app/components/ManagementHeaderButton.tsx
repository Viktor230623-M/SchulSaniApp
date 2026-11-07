import { router, type Href } from "expo-router";
import React from "react";

import { canSeeManagement } from "@workspace/domain";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";

/** Permission gated entry to administration, kept outside the main tab bar. */
export function ManagementHeaderButton() {
  const lang = useAppStore((state) => state.language);
  const permissions = useAppStore((state) => state.user?.permissions);

  if (!canSeeManagement(permissions ?? [])) return null;

  return (
    <HeaderIconButton
      testID="header-management"
      onPress={() => router.push("/admin" as Href)}
      accessibilityLabel={t("tabs.manage", lang)}
      icon="people-outline"
    />
  );
}
