import type { ExpoConfig } from "expo/config";

import * as fs from "node:fs";
import * as path from "node:path";

import appJson from "./app.json";

/**
 * `expo export` wertet app.config.ts aus, bevor es .env geladen hat
 * (`expo config` tut das — Inkonsistenz im CLI). Damit Deploys auf dem
 * Server ohne inline Umgebungsvariablen funktionieren, laden wir .env hier
 * nach. Bereits gesetzte process.env-Werte (z.B. von EAS) haben Vorrang.
 */
function ladeDotEnv(): void {
  try {
    const kandidaten = [path.join(__dirname, ".env"), path.join(process.cwd(), ".env")];
    const pfad = kandidaten.find((k) => fs.existsSync(k));
    if (!pfad) return;
    for (const zeile of fs.readFileSync(pfad, "utf8").split(/\r?\n/)) {
      const treffer = zeile.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!treffer) continue;
      const name = treffer[1];
      if (process.env[name]) continue;
      let wert = treffer[2].trim();
      if ((wert.startsWith("\"") && wert.endsWith("\"")) || (wert.startsWith("'") && wert.endsWith("'"))) {
        wert = wert.slice(1, -1);
      }
      process.env[name] = wert;
    }
  } catch {
    // .env fehlt — dann greift ohnehin der Fehlerpfad von pflicht().
  }
}
ladeDotEnv();

/**
 * Ergaenzt app.json um die Werte, die von Schule zu Schule verschieden sind.
 *
 * app.json bleibt bestehen und traegt weiterhin die Felder, die
 * scripts/release.mjs automatisiert schreibt (version, buildNumber,
 * versionCode) — die werden hier unveraendert uebernommen. Alles, was eine
 * bestimmte Instanz identifiziert (Anzeigename, Bundle-ID, Themefarbe,
 * Web-Origin), kommt stattdessen aus der Umgebung.
 *
 * Fehlt ein Pflichtwert, bricht `expo start`/`expo export` sofort ab statt
 * still auf die Werte einer bestimmten Schule zurueckzufallen.
 *
 * Vorlage mit allen Variablen: .env.example
 */

function pflicht(name: string, fallback?: string): string {
  const wert = process.env[name]?.trim();
  if (wert) return wert;
  // eas-cli ruft `expo config` mit EXPO_NO_DOTENV=1 auf, um das Projekt zu
  // registrieren — dabei ist .env absichtlich nicht geladen. In diesem
  // Probe-Fall auf Defaults zurueckfallen statt abbrechen; der echte Build
  // bekommt die Werte aus eas.json/build.*.env.
  if (process.env.EXPO_NO_DOTENV === "1" && fallback) return fallback;
  throw new Error(
    `Konfiguration fehlt: ${name} ist nicht gesetzt. ` +
      "Wert in artifacts/paramedic-app/.env eintragen (Vorlage: .env.example) und neu starten/bauen.",
  );
}

const appName = "SchulSaniApp";
const themeColor = pflicht("EXPO_PUBLIC_THEME_COLOR", "#22C55E");
const domain = pflicht("EXPO_PUBLIC_DOMAIN", "schulsaniapp.com");
const bundleId = "com.schulsaniapp.app";
// EAS injects GOOGLE_SERVICES_JSON as a temporary file path from the
// protected EAS file variable. Local native builds pass the same variable
// explicitly (GOOGLE_SERVICES_JSON=google-services.json); never infer a
// repository path during cloud archive creation.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();
if (googleServicesFile && !fs.existsSync(path.resolve(googleServicesFile))) {
  throw new Error(`Firebase-Konfiguration fehlt: ${googleServicesFile}`);
}
// Web-Pfad unterm die App ausgeliefert wird (z.B. "/app" fuer die Demo unter
// demo.schulsaniapp.com/app). Leer = Wurzel (Produktion).
const webBaseUrl = process.env.EXPO_BASE_URL?.trim() ?? "";

type PluginEntry = string | [string, unknown];

function mitRouterOrigin(plugins: PluginEntry[] | undefined): PluginEntry[] {
  return (plugins ?? []).map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    if (name !== "expo-router") return plugin;
    const bestehend = Array.isArray(plugin) && typeof plugin[1] === "object" ? plugin[1] : {};
    return ["expo-router", { ...bestehend, origin: `https://${domain}` }];
  });
}

export default (): ExpoConfig => {
  const basis = appJson.expo as unknown as ExpoConfig;

  // Ad-hoc-/Preview- und Store-Builds verwenden den Production-APNs-Endpunkt.
  // Nur der Development-Client darf das Sandbox-Entitlement erhalten.
  // EAS setzt EAS_BUILD_PROFILE beim Aufloesen der dynamischen Konfiguration.
  const pushProfile =
    process.env["EAS_BUILD_PROFILE"] === "development" ? "development" : "production";

  return {
    ...basis,
    name: appName,
    ios: {
      ...basis.ios,
      bundleIdentifier: bundleId,
      usesAppleSignIn: true,
      entitlements: {
        ...basis.ios?.entitlements,
        "aps-environment": pushProfile,
      },
    },
    android: {
      ...basis.android,
      package: bundleId,
      ...(googleServicesFile ? { googleServicesFile: path.resolve(googleServicesFile) } : {}),
    },
    web: {
      ...basis.web,
      name: appName,
      shortName: appName,
      themeColor,
    },
    extra: {
      ...basis.extra,
      router: {
        ...(basis.extra?.router as Record<string, unknown> | undefined),
        origin: `https://${domain}`,
      },
    },
    experiments: {
      ...basis.experiments,
      ...(webBaseUrl ? { baseUrl: webBaseUrl } : {}),
    },
    plugins: [
      ...mitRouterOrigin(basis.plugins as PluginEntry[] | undefined),
      "expo-splash-screen",
      ["expo-awesome-app-icon", {
        icons: {
          greenCross: {
            ios: { light: "./assets/images/app-icons/green-cross.png" },
          },
        },
      }],
    ],
  };
};
