import * as Haptics from "expo-haptics";

/**
 * Welches Ereignis welche Rueckmeldung ausloest. Vorher rief jede Stelle
 * expo-haptics nach eigenem Gefuehl auf; eine Rueckmeldung, die ueberall kommt,
 * trainiert nur darauf, sie zu ignorieren.
 *
 * Nie beim Scrollen, nie bei jedem Tippen. Eine nicht gefuehlte Vibration ist
 * kein Grund, eine Aktion abzubrechen — deshalb schlagen alle still fehl.
 */

function still(p: Promise<void>): void {
  void p.catch(() => {});
}

export const haptik = {
  /** Segment gewechselt, Filter umgestellt, Picker gedreht. */
  auswahl: () => still(Haptics.selectionAsync()),
  /** Schalter umgelegt, wichtiger Knopf gedrueckt. */
  tippen: () => still(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Etwas rastet ein oder loest sich. */
  rasten: () => still(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  erfolg: () => still(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warnung: () => still(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  fehler: () => still(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
} as const;
