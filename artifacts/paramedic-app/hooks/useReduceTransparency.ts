import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/**
 * "Transparenz reduzieren" aus den Bedienungshilfen.
 *
 * Wer die Einstellung setzt, will keine durchscheinenden Flaechen — Glas wird
 * dann durch eine deckende Flaeche ersetzt, nicht nur abgeschwaecht. Die
 * Einstellung laesst sich zur Laufzeit umschalten, deshalb der Listener statt
 * einer einmaligen Abfrage.
 *
 * react-native-web kennt weder isReduceTransparencyEnabled noch das zugehoerige
 * Ereignis — ein ungeschuetzter Aufruf reisst dort den ganzen Bildschirm in die
 * Fehlergrenze. Im Web zeichnen wir ohnehin immer deckend, deshalb bleibt es
 * dort bei false.
 */
export function useReduceTransparency(): boolean {
  const [reduziert, setReduziert] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web" || typeof AccessibilityInfo.isReduceTransparencyEnabled !== "function") {
      return;
    }

    let aktiv = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((wert) => {
        if (aktiv) setReduziert(wert);
      })
      .catch(() => {
        // Nicht unterstuetzt: bei "kein Glas reduzieren" bleiben.
      });

    const sub = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduziert);
    return () => {
      aktiv = false;
      sub.remove();
    };
  }, []);

  return reduziert;
}
