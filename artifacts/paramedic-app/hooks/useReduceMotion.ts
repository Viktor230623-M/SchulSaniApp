import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/** Keep motion reduced until the OS or browser preference is known. */
export function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    const update = (value: boolean) => {
      if (active) setReduceMotion(value);
    };

    if (Platform.OS === "web") {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
      const media = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onChange = (event: MediaQueryListEvent) => update(event.matches);
      update(media.matches);
      media.addEventListener?.("change", onChange);
      return () => {
        active = false;
        media.removeEventListener?.("change", onChange);
      };
    }

    let eventReceived = false;
    const subscription = typeof AccessibilityInfo.addEventListener === "function"
      ? AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
          eventReceived = true;
          update(value);
        })
      : undefined;

    if (typeof AccessibilityInfo.isReduceMotionEnabled === "function") {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((value) => {
          // A delayed snapshot must not undo a newer preference event.
          if (!eventReceived) update(value);
        })
        .catch(() => {
          // An unavailable preference keeps the safe reduced default.
        });
    }

    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  return reduceMotion;
}
