import React from "react";
import { Text, type TextProps } from "react-native";

import { useContentTranslation } from "@/utils/contentTranslation";

export function TranslatedContent({ source, language, ...props }: Omit<TextProps, "children"> & { source: string; language: string }) {
  const display = useContentTranslation(source, language);
  return <Text {...props} accessibilityHint={display !== source ? source : props.accessibilityHint}>{display}</Text>;
}
