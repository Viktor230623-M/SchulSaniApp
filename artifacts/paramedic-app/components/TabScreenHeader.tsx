import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { ScreenHeader, type ScreenHeaderProps } from "@/components/ScreenHeader";

/** iOS uses a large, right aligned title that scrolls with the screen content. */
export function TabScreenHeader(props: ScreenHeaderProps) {
  if (Platform.OS === "web") return <ScreenHeader {...props} />;
  if (Platform.OS !== "ios") return null;

  return (
    <View style={styles.container}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[styles.title, { color: props.theme.text }]}
      >
        {props.title}
      </Text>
      {props.subtitle ? <View style={styles.subtitle}>{props.subtitle}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "flex-end", marginBottom: 12 },
  title: { alignSelf: "stretch", fontSize: 34, lineHeight: 40, fontFamily: "Inter_700Bold", textAlign: "right" },
  subtitle: { alignItems: "flex-end" },
});
