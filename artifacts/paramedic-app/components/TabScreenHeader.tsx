import React from "react";
import { Platform } from "react-native";

import { ScreenHeader, type ScreenHeaderProps } from "@/components/ScreenHeader";

/** Native stacks own the fixed title; web keeps its in-content screen header. */
export function TabScreenHeader(props: ScreenHeaderProps) {
  if (Platform.OS === "web") return <ScreenHeader {...props} />;
  return null;
}
