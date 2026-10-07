import { visibleTabs, type TabKey } from "@workspace/domain";

import { useAppStore } from "@/store/useAppStore";

/**
 * Ob ein Tab per Deep Link geoeffnet werden darf. Solange noch kein Konto
 * geladen ist, entscheidet das Anmelde-Gate; die Daten schuetzt der Server.
 */
export function useTabAllowed(tab: TabKey): boolean {
  const permissions = useAppStore((s) => s.user?.permissions);
  return permissions === undefined || visibleTabs(permissions).includes(tab);
}
