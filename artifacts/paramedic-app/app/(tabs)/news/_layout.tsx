import { Stack } from "expo-router";
import React from "react";

import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";

export default function NewsLayout() {
  const lang = useAppStore((s) => s.language);
  const options = useNativeTabHeaderOptions(t("news.title", lang));
  const notifications = useNativeTabHeaderOptions(t("notifications.title", lang));
  return (
    <Stack>
      <Stack.Screen name="index" options={options} />
      <Stack.Screen name="notifications" options={notifications} />
    </Stack>
  );
}
