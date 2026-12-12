import { useEffect, useState } from "react";
import { Platform } from "react-native";

import SchoolTranslationModule from "@/modules/school-translation/src/SchoolTranslationModule";
import { useAppStore } from "@/store/useAppStore";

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

const translationCache = new Map<string, Promise<string>>();
let cacheAccountId = useAppStore.getState().user?.id;
useAppStore.subscribe((state) => {
  if (state.user?.id !== cacheAccountId) {
    translationCache.clear();
    cacheAccountId = state.user?.id;
  }
});

function translateFragment(source: string): Promise<string> {
  if (!source.trim() || !SchoolTranslationModule) return Promise.resolve(source);
  const existing = translationCache.get(source);
  if (existing) return existing;
  const leading = source.match(/^\s*/)?.[0] ?? "";
  const trailing = source.match(/\s*$/)?.[0] ?? "";
  const pending = SchoolTranslationModule.translate(source.trim()).then((value) => leading + value + trailing).catch((error: unknown) => {
    translationCache.delete(source);
    throw error;
  });
  if (translationCache.size >= 200) translationCache.delete(translationCache.keys().next().value!);
  translationCache.set(source, pending);
  return pending;
}

async function translateWithGlossary(source: string): Promise<string> {
  const terms = Object.keys(ENGLISH_GLOSSARY).filter((term) => term !== "Z02").sort((a, b) => b.length - a.length);
  const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${escapedTerms.join("|")})(?=$|[^A-Za-zÄÖÜäöüß])`, "g");
  const pieces: string[] = [];
  let cursor = 0;
  for (const match of source.matchAll(pattern)) {
    const start = match.index + match[1].length;
    pieces.push(source.slice(cursor, start), match[2]);
    cursor = start + match[2].length;
  }
  pieces.push(source.slice(cursor));
  const translated = await Promise.all(pieces.map((piece) => ENGLISH_GLOSSARY[piece] ?? translateFragment(piece)));
  return translated.join("");
}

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
    translateWithGlossary(source)
      .then((value) => { if (active) setTranslated({ source, value }); })
      .catch(() => { if (active) setTranslated(null); });
    return () => { active = false; };
  }, [source, language]);

  if (language !== "en") return source;
  return translated?.source === source ? translated.value : source;
}
