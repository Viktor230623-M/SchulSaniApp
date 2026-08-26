/**
 * Uhrzeit-Eingabe.
 *
 * Im State steht nur der Ziffernstrom, die Anzeige wird daraus abgeleitet. Ein
 * frueherer Versuch formatierte direkt im State und haengte den Doppelpunkt
 * dauerhaft an — der liess sich dann nicht mehr wegloeschen, weil jede
 * Loeschung ihn sofort neu erzeugte. Nur Ziffern zu halten macht Backspace
 * automatisch symmetrisch.
 */
export function zeitZiffern(roh: string): string {
  return roh.replace(/\D/g, "").slice(0, 4);
}

/** "" → "" | "1" → "1" | "10" → "10" | "103" → "10:3" | "1030" → "10:30" */
export function zeitAnzeige(ziffern: string): string {
  if (ziffern.length <= 2) return ziffern;
  return `${ziffern.slice(0, 2)}:${ziffern.slice(2)}`;
}

/**
 * Kanonische "HH:MM" oder null, wenn die Eingabe keine Uhrzeit ergibt.
 *
 * Eine bis zwei Ziffern sind eine vollstaendige Stunde ohne Minutenanteil und
 * werden zu :00 ergaenzt — so halten es Kalender-Apps, und geraten ist daran
 * nichts. Bei drei Ziffern hat jemand angefangen, Minuten zu tippen; die zu
 * erraten waere eine Erfindung, deshalb ungueltig.
 */
export function zeitZuHHMM(ziffern: string): string | null {
  if (ziffern.length === 0 || ziffern.length === 3) return null;

  const stunde = Number(ziffern.slice(0, 2));
  const minute = ziffern.length === 4 ? Number(ziffern.slice(2, 4)) : 0;
  if (!Number.isInteger(stunde) || stunde > 23) return null;
  if (minute > 59) return null;

  return `${String(stunde).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
