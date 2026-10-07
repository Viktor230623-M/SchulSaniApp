import { Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";

export default function DutyLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("duty.title", lang));
  const absences = useNativeTabHeaderOptions(t("loa.title", lang));
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="absences" options={absences} />
    </Stack>
  );
}
