import { Redirect, Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { HOME_ROUTE } from "@/constants/routes";
import { useTabAllowed } from "@/hooks/useTabAllowed";
import { useAppStore } from "@/store/useAppStore";

export default function DutyLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("duty.title", lang));
  const allowed = useTabAllowed("duty");
  const absences = useNativeTabHeaderOptions(t("loa.title", lang));
  if (!allowed) return <Redirect href={HOME_ROUTE} />;
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="absences" options={{ ...absences, headerBackTitle: "" }} />
    </Stack>
  );
}
