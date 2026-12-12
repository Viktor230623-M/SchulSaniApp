import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

import { APP_NAME } from "@/constants/appConfig";

/**
 * Kompatibilitaets-Script fuer aeltere Browser (typisch: aeltere iPads in
 * Schulen). Das ausgelieferte Bundle setzt Syntax aus Safari 14.1+ und
 * Laufzeit-APIs aus Safari 15.4+ voraus; ein aelterer Browser zeigt sonst
 * eine dauerhaft weisse Seite:
 *  - Vor Safari 14.1 (private Klassenfelder im Bundle): SyntaxError beim
 *    Parsen — dafuer gibt es keinen Polyfill, der Browser bekommt deshalb
 *    eine verstaendliche Meldung statt des Whitescreens.
 *  - Safari 14.1–15.3: Das Bundle parst, aber fehlende Laufzeit-APIs
 *    (structuredClone, Array.prototype.at, findLast/findLastIndex,
 *    crypto.randomUUID) crashen den Start bzw. die erste Navigation. Die
 *    Shims unten schliessen genau diese Luecken.
 * Bewusst reines ES5: Das Script muss gerade auf den alten Browsern parsen,
 * die es reparieren soll. Kein <script src>-Datei, damit kein zusaetzliches
 * Asset gebaut und ausgeliefert werden muss.
 */
const COMPAT_SCRIPT = `
(function () {
  // Absturz-Erfassung: Bleibt die App weiss (z. B. Absturz beim Start in
  // Safari), soll der ausloesende Fehler sichtbar und fuer die Fehlersuche
  // gespeichert sein. Laeuft vor dem Bundle, damit auch Fehler beim Parsen
  // oder Starten des Bundles ankommen.
  var __lastErr = "";
  function __recordErr(message, stack) {
    var text = String(message) + (stack ? "\\n" + stack : "");
    __lastErr = text;
    try {
      window.localStorage.setItem("schulsani.lastError", text.slice(0, 4000));
    } catch (e) {}
  }
  window.addEventListener("error", function (e) {
    // Ressourcen-/Cross-Origin-Fehler (Fonts, Bilder) sind keine Abstuerze.
    if (!e.error && (!e.message || e.message === "Script error.")) return;
    __recordErr(e.error ? e.error.message || String(e.error) : e.message || "Unbekannter Fehler", e.error && e.error.stack ? e.error.stack : "");
  });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e.reason;
    __recordErr(r && r.message ? r.message : String(r), r && r.stack ? r.stack : "");
  });
  window.__schulsaniMounted = false;
  setTimeout(function () {
    if (window.__schulsaniMounted) return;
    if (!__lastErr) return;
    var root = document.getElementById("root");
    if (root && root.childElementCount > 1) return; // App hat gerendert, nur langsam
    var overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;top:0;left:0;right:0;bottom:0;background:#ffffff;z-index:2147483647;overflow:auto;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;";
    var content = document.createElement("div");
    content.style.cssText = "max-width:640px;margin:0 auto";
    var title = document.createElement("h2");
    title.textContent = "Die App konnte nicht gestartet werden";
    title.style.cssText = "font-size:20px;color:#111111;margin:0 0 8px";
    var description = document.createElement("p");
    description.textContent = "Dieser Fehler ist beim Start aufgetreten. Bitte melde ihn, damit er behoben werden kann:";
    description.style.cssText = "font-size:14px;color:#444444;margin:0 0 12px";
    var errorDetails = document.createElement("pre");
    errorDetails.textContent = String(__lastErr);
    errorDetails.style.cssText = "font-size:12px;line-height:1.5;background:#f5f5f5;padding:12px;border-radius:8px;white-space:pre-wrap;word-break:break-word;color:#222222;margin:0 0 16px";
    var reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "Neu laden";
    reload.setAttribute("aria-label", "App neu laden");
    reload.style.cssText = "padding:10px 20px;border:0;border-radius:8px;background:#0a7dff;color:#ffffff;font-size:15px;cursor:pointer";
    reload.addEventListener("click", function () { window.location.reload(); });
    content.appendChild(title);
    content.appendChild(description);
    content.appendChild(errorDetails);
    content.appendChild(reload);
    overlay.appendChild(content);
    document.body.appendChild(overlay);
  }, 8000);

  // Safari's release version is available in ES5 environments where syntax
  // feature detection via eval/new Function would violate the CSP boundary.
  var safariVersion = /Version[/]([0-9]+)[.]([0-9]+)/.exec(navigator.userAgent);
  var isSafari = /Safari[/]/.test(navigator.userAgent) && !/(Chrome|Chromium|CriOS|Edg|OPR)[/]/.test(navigator.userAgent);
  var canParse = !isSafari || !safariVersion || Number(safariVersion[1]) > 14 || Number(safariVersion[1]) === 14 && Number(safariVersion[2]) >= 1;
  if (!canParse) {
    var styles = "position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:#ffffff;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;padding:24px;";
    var box = document.createElement("div");
    box.style.cssText = styles;
    var message = document.createElement("div");
    message.style.cssText = "max-width:460px";
    var title = document.createElement("h1");
    title.textContent = "Dein Browser ist zu alt";
    title.style.cssText = "font-size:22px;line-height:1.3;margin:0 0 12px;color:#111111";
    var description = document.createElement("p");
    description.textContent = "Diese App braucht einen aktuellen Browser. Bitte aktualisiere Safari (14.1 oder neuer) oder nutze die neueste Version von Chrome, Firefox oder Edge.";
    description.style.cssText = "font-size:15px;line-height:1.5;margin:0;color:#444444";
    message.appendChild(title);
    message.appendChild(description);
    box.appendChild(message);
    document.addEventListener("DOMContentLoaded", function () {
      document.body.appendChild(box);
    });
    return;
  }
  if (typeof window.structuredClone !== "function") {
    window.structuredClone = function (value) {
      return JSON.parse(JSON.stringify(value));
    };
  }
  if (typeof Array.prototype.at !== "function") {
    Array.prototype.at = function (index) {
      var i = Math.trunc(index) || 0;
      if (i < 0) i += this.length;
      return i >= 0 && i < this.length ? this[i] : undefined;
    };
  }
  if (typeof Array.prototype.findLast !== "function") {
    Array.prototype.findLast = function (fn, thisArg) {
      for (var i = this.length - 1; i >= 0; i--) {
        if (fn.call(thisArg, this[i], i, this)) return this[i];
      }
      return undefined;
    };
  }
  if (typeof Array.prototype.findLastIndex !== "function") {
    Array.prototype.findLastIndex = function (fn, thisArg) {
      for (var i = this.length - 1; i >= 0; i--) {
        if (fn.call(thisArg, this[i], i, this)) return i;
      }
      return -1;
    };
  }
  if (window.crypto && typeof window.crypto.randomUUID !== "function" && typeof window.crypto.getRandomValues === "function") {
    window.crypto.randomUUID = function () {
      var bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      var hex = "";
      for (var i = 0; i < 16; i++) {
        hex += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
      }
      return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
    };
  }
})();
`;

/**
 * Huelle des ausgelieferten HTML-Dokuments.
 *
 * expo-router rendert ohne diese Datei eine Standardvorlage ohne Manifest und
 * ohne Apple-Metadaten; der Export laesst sich dann nicht als App auf den
 * Startbildschirm legen. Die Datei laeuft nur beim Build, nicht im Browser.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="de">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* Vor den Bundle-Scripts im <body> ausfuehren — der einzige Ort, der
            auf Browsern ohne moderne JS-Syntax ueberhaupt noch laeuft. */}
        <script dangerouslySetInnerHTML={{ __html: COMPAT_SCRIPT }} />
        {/* viewport-fit=cover ist Voraussetzung dafuer, dass env(safe-area-inset-*)
            im Standalone-Modus ueberhaupt Werte liefert. */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover"
        />
        <meta name="color-scheme" content="light dark" />
        <style>{`
          html, body, #root {
            min-height: 100%;
            background-color: #111113;
          }
          html { color-scheme: dark; }
          body { margin: 0; }
          @media (prefers-color-scheme: light) {
            html, body, #root {
              background-color: #F7F7F9;
            }
            html { color-scheme: light; }
          }
        `}</style>

        <title>{APP_NAME}</title>
        <meta name="description" content="Einsatzverwaltung für Schulsanitätsdienste — Einsätze, Berichte und Dienstplan, Ende-zu-Ende verschlüsselt." />
        {/* Die App-Routen liegen hinter der Anmeldung und sind leere Huelle fuer
            Crawler. Die oeffentliche Landing-Page liegt unter demo.schulsaniapp.com
            und ist dort indexierbar; die App-Shell bleibt noindex. */}
        <meta name="robots" content="noindex, nofollow" />

        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={APP_NAME} />
        <meta property="og:title" content={APP_NAME} />
        <meta property="og:description" content="Einsatzverwaltung für Schulsanitätsdienste — Einsätze, Berichte und Dienstplan, Ende-zu-Ende verschlüsselt." />
        <meta property="og:image" content="/icons/icon-512.png" />

        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#111113" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#F7F7F9" media="(prefers-color-scheme: light)" />

        {/* iOS wertet das Manifest nur teilweise aus und braucht diese Angaben. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta id="app-status-bar-style" name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content={APP_NAME} />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />

        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
