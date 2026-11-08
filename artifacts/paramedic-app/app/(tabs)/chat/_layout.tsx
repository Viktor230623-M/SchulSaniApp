import { Stack } from "expo-router";
import React from "react";

export default function ChatLayout() {
  return (
    <Stack screenOptions={{ headerShown: true }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="create" />
      <Stack.Screen name="[groupId]" />
      <Stack.Screen name="[groupId]/details" />
      <Stack.Screen name="[groupId]/members" />
    </Stack>
  );
}
