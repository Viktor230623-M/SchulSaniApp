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
  // Fehlerdetails koennen personenbezogene Inhalte enthalten. Nur ein
  // fluechtiger Zustand steuert die generische Startmeldung.
  try { window.localStorage.removeItem("schulsani.lastError"); } catch (e) {}
  var __lastErr = false;
  function __recordErr() { __lastErr = true; }
  window.addEventListener("error", function (e) {
    // Ressourcen-/Cross-Origin-Fehler (Fonts, Bilder) sind keine Abstuerze.
    if (!e.error && (!e.message || e.message === "Script error.")) return;
    __recordErr();
  });
  window.addEventListener("unhandledrejection", function (e) {
    __recordErr();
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
    var heading = document.createElement("h2");
    heading.style.cssText = "font-size:20px;color:#111111;margin:0 0 8px";
    heading.textContent = "Die App konnte nicht gestartet werden";
    var message = document.createElement("p");
    message.style.cssText = "font-size:14px;color:#444444;margin:0 0 16px";
    message.textContent = "Bitte lade die App erneut. Wenn das Problem bleibt, wende dich an den Support.";
    var button = document.createElement("button");
    button.style.cssText = "padding:10px 20px;border:0;border-radius:8px;background:#0a7dff;color:#ffffff;font-size:15px;cursor:pointer";
    button.textContent = "Neu laden";
    button.onclick = function () { location.reload(); };
    content.appendChild(heading);
    content.appendChild(message);
    content.appendChild(button);
    overlay.appendChild(content);
    document.body.appendChild(overlay);
  }, 8000);

  var canParse = true;
  try {
    new Function("class A { #p = 1; } var x = a?.b ?? 0; x ??= 1;");
  } catch (e) {
    canParse = false;
  }
  if (!canParse) {
    var styles = "position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:#ffffff;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;padding:24px;";
    var box = document.createElement("div");
    box.style.cssText = styles;
    var oldBrowserContent = document.createElement("div");
    oldBrowserContent.style.cssText = "max-width:460px";
    var oldBrowserTitle = document.createElement("h1");
    oldBrowserTitle.style.cssText = "font-size:22px;line-height:1.3;margin:0 0 12px;color:#111111";
    oldBrowserTitle.textContent = "Dein Browser ist zu alt";
    var oldBrowserMessage = document.createElement("p");
    oldBrowserMessage.style.cssText = "font-size:15px;line-height:1.5;margin:0;color:#444444";
    oldBrowserMessage.textContent = "Diese App braucht einen aktuellen Browser. Bitte aktualisiere Safari (14.1 oder neuer) oder nutze die neueste Version von Chrome, Firefox oder Edge.";
    oldBrowserContent.appendChild(oldBrowserTitle);
    oldBrowserContent.appendChild(oldBrowserMessage);
    box.appendChild(oldBrowserContent);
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
