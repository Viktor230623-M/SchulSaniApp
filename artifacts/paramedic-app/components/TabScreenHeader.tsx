import React from "react";
import { Platform } from "react-native";

import { ScreenHeader, type ScreenHeaderProps } from "@/components/ScreenHeader";

/**
 * Web behaelt die eigene Kopfzeile (ScreenHeader); auf iOS/Android steht der
 * Titel im System-Header (Stack, headerLargeTitle), hier wird dann nichts
 * gerendert, damit er nicht doppelt erscheint.
 */
export function TabScreenHeader(props: ScreenHeaderProps) {
  if (Platform.OS !== "web") return null;
  return <ScreenHeader {...props} />;
}
