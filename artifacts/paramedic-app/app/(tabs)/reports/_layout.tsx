import { Redirect, Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { HOME_ROUTE } from "@/constants/routes";
import { useTabAllowed } from "@/hooks/useTabAllowed";
import { useAppStore } from "@/store/useAppStore";

export default function ReportsLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("tabs.reports", lang));
  const allowed = useTabAllowed("reports");
  if (!allowed) return <Redirect href={HOME_ROUTE} />;
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
    </Stack>
  );
}
