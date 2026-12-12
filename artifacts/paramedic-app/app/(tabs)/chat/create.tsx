import { Redirect } from "expo-router";
import React from "react";

// Keep existing links working while presenting the form above the tab bar.
export default function LegacyCreateGroupRoute() {
  return <Redirect href="/chat/create-group" />;
}
