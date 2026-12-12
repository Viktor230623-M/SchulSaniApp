import React from "react";
import { Text, type TextProps } from "react-native";

import { useContentTranslation } from "@/utils/contentTranslation";

export function TranslatedContent({ source, language, ...props }: Omit<TextProps, "children"> & { source: string; language: string }) {
  const display = useContentTranslation(source, language);
  if (display === source) return <Text {...props}>{source}</Text>;
  return (
    <Text {...props} accessibilityLabel={`English translation: ${display}. German original: ${source}`}>
      {`EN · ${display}\nDE · ${source}`}
    </Text>
  );
}
