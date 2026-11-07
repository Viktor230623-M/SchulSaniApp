import { useEffect } from "react";
import { Platform } from "react-native";

type WebThemeSyncProps = {
  backgroundColor: string;
  colorScheme: "light" | "dark";
};

/** Keeps iOS Safari's browser chrome and page overscroll surface aligned with the selected app theme. */
export function WebThemeSync({ backgroundColor, colorScheme }: WebThemeSyncProps) {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;

    document.documentElement.style.backgroundColor = backgroundColor;
    document.documentElement.style.colorScheme = colorScheme;
    document.body.style.backgroundColor = backgroundColor;

    const appRoot = document.getElementById("root");
    if (appRoot) appRoot.style.backgroundColor = backgroundColor;

    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((themeColor) => themeColor.setAttribute("content", backgroundColor));

    const statusBarStyle = document.querySelector<HTMLMetaElement>("#app-status-bar-style");
    statusBarStyle?.setAttribute(
      "content",
      colorScheme === "dark" ? "black-translucent" : "default",
    );
  }, [backgroundColor, colorScheme]);

  return null;
}
