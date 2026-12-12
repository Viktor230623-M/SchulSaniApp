import { useEffect, useState } from "react";
import { Platform } from "react-native";

import SchoolTranslationModule from "@/modules/school-translation/src/SchoolTranslationModule";

const ENGLISH_GLOSSARY: Readonly<Record<string, string>> = {
  "Bericht": "Report",
  "Einsatz": "Mission",
  "Erste Hilfe": "First aid",
  "Pausenhof": "Schoolyard",
  "Schulsanitäter": "School first aider",
  "Schulsanitäterin": "School first aider",
  "Sanitätsdienst": "First aid duty",
  "Sanitätsraum": "First aid room",
  "Schulhof": "Schoolyard",
  "Sekretariat": "School office",
  "Sporthalle": "Gym",
  "Sportplatz": "Sports field",
  "Z02": "Z02",
};

export function glossaryTranslation(value: string): string | undefined {
  const trimmed = value.trim();
  const room = /^Raum\s+([A-Z0-9]+)$/i.exec(trimmed);
  if (room) return `Room ${room[1]}`;
  return ENGLISH_GLOSSARY[trimmed];
}

export function useContentTranslation(value: string | null | undefined, language: string): string {
  const source = value ?? "";
  const [translated, setTranslated] = useState<{ source: string; value: string } | null>(null);

  useEffect(() => {
    if (language !== "en" || !source.trim()) return;
    const known = glossaryTranslation(source);
    if (known) {
      setTranslated({ source, value: known });
      return;
    }
    if (Platform.OS !== "ios" || !SchoolTranslationModule) return;

    let active = true;
    SchoolTranslationModule.translate(source)
      .then((value) => { if (active) setTranslated({ source, value }); })
      .catch(() => { if (active) setTranslated(null); });
    return () => { active = false; };
  }, [source, language]);

  if (language !== "en") return source;
  return translated?.source === source ? translated.value : source;
}
