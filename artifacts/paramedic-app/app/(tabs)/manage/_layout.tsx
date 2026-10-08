import { Redirect, Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { HOME_ROUTE } from "@/constants/routes";
import { useTabAllowed } from "@/hooks/useTabAllowed";
import { useAppStore } from "@/store/useAppStore";

export default function ManageLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("tabs.manage", lang));
  const allowed = useTabAllowed("manage");
  if (!allowed) return <Redirect href={HOME_ROUTE} />;
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
    </Stack>
  );
}
