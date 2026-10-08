// Startbildschirm nach der Anmeldung: die Einsaetze beantworten "was braucht mich jetzt".
export const HOME_ROUTE = "/(tabs)/missions" as const;

const DOMAIN = process.env.EXPO_PUBLIC_DOMAIN ?? "";

/**
 * Ursprung von App und API. Lokale Testumgebungen laufen ohne Zertifikat;
 * jede echte Instanz bleibt bei HTTPS.
 */
export const APP_ORIGIN = `${/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(DOMAIN) ? "http" : "https"}://${DOMAIN}`;
