import { Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";

export default function ReportsLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("tabs.reports", lang));
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
    </Stack>
  );
}
