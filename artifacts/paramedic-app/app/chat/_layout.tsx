import { Stack } from "expo-router";
import React from "react";

export default function ChatConversationLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="[groupId]" />
      <Stack.Screen name="[groupId]/details" />
      <Stack.Screen name="[groupId]/members" />
    </Stack>
  );
}
