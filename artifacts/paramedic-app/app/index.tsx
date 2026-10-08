import { Redirect } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { HOME_ROUTE } from "@/constants/routes";

export default function Index() {
  const authStatus = useAppStore((s) => s.authStatus);
  const user = useAppStore((s) => s.user);
  const cryptoLocked = useAppStore((s) => s.cryptoLocked);
  const selectedSchool = useAppStore((s) => s.selectedSchool);
  // Waehrend der Pruefung nichts entscheiden — sonst landet ein angemeldeter
  // Nutzer kurz auf dem Login-Screen.
  if (authStatus === "loading") return null;
  // Sobald Schulen vom Server geladen sind, wird die einzige
  // Schule automatisch ausgewaehlt — erst dann weiterleiten.
  // Sonst wuerde <Redirect href="/schul-id"/> sofort feuern,
  // noch bevor der Schul-ID-Screen die Liste abgerufen hat.
  if (authStatus === "anon") {
    if (selectedSchool) return <Redirect href="/login" />;
    return <Redirect href="/schul-id" />;
  }
  // Dieselben Bedingungen wie die Stack.Protected-Guards in _layout.tsx: Die
  // Tabs sind gesperrt, bis Passwort, Entschluesselung und Name geklaert
  // sind. Ein Redirect auf eine Route, die der Guard nicht matcht, wuerde
  // sonst auf dem Not-Found-Screen landen.
  if (user?.mustChangePassword) return <Redirect href="/passwort-wechseln" />;
  if (cryptoLocked) return <Redirect href="/entsperren" />;
  if (user?.profileConfirmedAt === null) return <Redirect href="/name-bestaetigen" />;
  return <Redirect href={HOME_ROUTE} />;
}
