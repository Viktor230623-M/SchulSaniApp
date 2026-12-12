export function localized(
  item: { translationsJson?: string | null },
  field: string,
  lang: string,
  fallback: string
): string {
  if (lang === "en" && item.translationsJson) {
    try {
      const translations = JSON.parse(item.translationsJson) as Record<string, unknown>;
      const flat = translations[`en_${field}`];
      const nested = (translations.en as Record<string, unknown> | undefined)?.[field];
      return typeof flat === "string" ? flat : typeof nested === "string" ? nested : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}
