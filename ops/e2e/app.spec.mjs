// End-to-End-Test der SchulSaniApp (Web) über den kompletten Lebenszyklus.
// Läuft gegen den lokalen HTTPS-Proxy (ops/e2e/proxy.mjs) mit Backend + SMTP-Fänger.
//
// Aufruf: node ops/e2e/app.spec.mjs
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

// Playwright ist eine Dependency dieses Workspace-Pakets (ops/e2e/package.json)
// und wird ueber die normale Node-Aufloesung gefunden — kein maschinen-
// spezifischer Pfad mehr.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = "https://localhost:8443";
const MAIL_LOG = "/tmp/schulsani-e2e/mail.log";
const SHOTS = "/tmp/schulsani-e2e/shots";
fs.mkdirSync(SHOTS, { recursive: true });

const EMAIL = `e2e-${Date.now()}@schulsani.local`;
// Passwort zur Laufzeit generieren (kein committetes Test-Credential).
// Muss der Passwortrichtlinie genuegen: 10+ Zeichen, Gross-/Kleinbuchstaben,
// Ziffer, kein haeufiges Wort, kein Personenbezug.
const rand = (n, chars) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
const PASSWORD = "SaniE2e-" + rand(4, "0123456789") + rand(4, "abcdefghjkmnpqrstuvwxyz") + "Ax!";
const FIRST = "Erika";
const LAST = "Testkind";
const JOIN_CODE = "demo123";

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

let shot = 0;
async function snap(page, name) {
  shot += 1;
  try {
    await page.screenshot({ path: path.join(SHOTS, `${String(shot).padStart(2, "0")}-${name}.png`), fullPage: false });
  } catch {}
}

async function fillField(page, label, value) {
  const strategies = [
    () => page.getByLabel(label),
    () => page.getByPlaceholder(label),
    () => page.locator(`input[aria-label="${label}"]`),
    () => page.locator(`input`).filter({ hasText: "" }).locator(`..`).filter({ hasText: label }).locator("input"),
  ];
  for (const s of strategies) {
    try {
      const loc = s();
      if (await loc.count()) {
        await loc.first().fill(value);
        return;
      }
    } catch {}
  }
  // Last resort: try all visible inputs
  const inputs = page.locator("input:visible");
  const count = await inputs.count();
  for (let i = 0; i < count; i++) {
    const input = inputs.nth(i);
    const type = await input.getAttribute("type");
    const placeholder = await input.getAttribute("placeholder");
    const name = await input.getAttribute("name");
    const isEmail = type === "email" || placeholder?.toLowerCase().includes("e-mail") || name?.includes("email");
    const isPassword = type === "password" || placeholder?.toLowerCase().includes("passwort");
    if (label.toLowerCase().includes("e-mail") && isEmail) { await input.fill(value); return; }
    if (label.toLowerCase().includes("passwort") && isPassword) { await input.fill(value); return; }
  }
  throw new Error(`Feld "${label}" nicht gefunden`);
}

async function readVerificationToken() {
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(MAIL_LOG)) {
      let content = fs.readFileSync(MAIL_LOG, "utf8");
      // Quoted-Printable dekodieren: weiche Zeilenumbrueche (= am Zeilenende)
      // entfernen, dann =3D zu = aufloesen. Sonst kaeme "3D" als Token-Praefix an.
      content = content.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
      const m = content.match(/token=([A-Za-z0-9_-]+)/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Kein Verifizierungstoken in der Mail gefunden");
}

async function main() {
  // Frischer Lauf: alte Mails loeschen. readVerificationToken liest sonst den
  // ersten Treffer aus einem frueheren Lauf und verifiziert das falsche Konto
  // — der neue Login schlaegt dann mit "E-Mail nicht bestaetigt" fehl.
  if (fs.existsSync(MAIL_LOG)) fs.rmSync(MAIL_LOG);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);

  try {
    // 1. Navigate to app
    console.log("Step 1: Navigating to app...");
    // networkidle feuert nie: Push- und Status-Polling halten Verbindungen offen.
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(3000);
    await snap(page, "01-start");

    // Detect current state
    const currentUrl = page.url();
    const bodyText = await page.innerText("body").catch(() => "");
    console.log("Current URL:", currentUrl);
    console.log("Body text (first 200):", bodyText.slice(0, 200));

    // Check if we're already in the app (tabs visible)
    const isInApp = bodyText.includes("Neuigkeiten") || bodyText.includes("Einsatz") || bodyText.includes("News");
    const isOnStart = bodyText.includes("Mit SchulSaniApp") || bodyText.includes("Lizenz") || bodyText.includes("Schul-ID");
    const isOnLogin = bodyText.includes("Anmelden") || bodyText.includes("Konto erstellen");
    const isOnRegister = bodyText.includes("Registrieren") || bodyText.includes("E-Mail");

    record("App geladen", true, `URL: ${currentUrl}`);

    if (isInApp) {
      console.log("Already in app (single-tenant auto-login). Testing tabs...");
      record("Auto-Login (Single-Tenant)", true, "App zeigt direkt die Tabs");

      // Test each tab
      const tabs = [
        { name: "Einsätze", text: "Einsätze" },
        { name: "Meldungen", text: "Meldungen" },
        { name: "Dienst", text: "Dienst" },
        { name: "Abwesenheit", text: "Abwesenheiten" },
        { name: "News", text: "Neuigkeiten" },
        { name: "Mehr", text: "Mehr" },
      ];

      for (const tab of tabs) {
        try {
          // RN-Web rendert Pressables als div[role=button], nicht als <button>.
          const btn = page.getByRole("button", { name: new RegExp(tab.text, "i") }).first();
          if (await btn.isVisible({ timeout: 3000 })) {
            await btn.click();
            await page.waitForTimeout(1000);
            await snap(page, `02-tab-${tab.name}`);
            record(`Tab "${tab.name}"`, true);
          } else {
            record(`Tab "${tab.name}"`, false, "Button nicht sichtbar");
          }
        } catch (e) {
          record(`Tab "${tab.name}"`, false, String(e.message).slice(0, 80));
        }
      }

      // Test settings / account deletion
      console.log("Testing settings and account deletion...");
      try {
        const mehrBtn = page.getByRole("button", { name: /Mehr/i }).first();
        if (await mehrBtn.isVisible({ timeout: 3000 })) {
          await mehrBtn.click();
          await page.waitForTimeout(1000);
          await snap(page, "03-mehr");
          record("Mehr-Menü", true);
        }
      } catch (e) {
        record("Mehr-Menü", false, String(e.message).slice(0, 80));
      }

      // Look for "Einstellungen" or "Konto löschen"
      try {
        const settingsBtn = page.getByText("Einstellungen", { exact: false }).first();
        if (await settingsBtn.isVisible({ timeout: 3000 })) {
          await settingsBtn.click();
          await page.waitForTimeout(1000);
          await snap(page, "04-einstellungen");
          record("Einstellungen", true);

          // Scroll to find "Konto löschen"
          const deleteBtn = page.getByText("Konto löschen", { exact: true }).first();
          if (await deleteBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            await deleteBtn.scrollIntoViewIfNeeded();
            await snap(page, "05-konto-loeschen-before");
            record("Konto löschen Button sichtbar", true);
          } else {
            record("Konto löschen Button", false, "Nicht gefunden");
          }
        } else {
          record("Einstellungen", false, "Nicht gefunden");
        }
      } catch (e) {
        record("Settings navigation", false, String(e.message).slice(0, 80));
      }

    } else if (isOnLogin || isOnStart || isOnRegister) {
      console.log("On login/start/register page. Running full registration flow...");

      // Step 2: Navigate to register — robust, auf Bedingung statt auf Klicks
      // in fester Reihenfolge. Das E-Mail-Feld muss erscheinen; die Einstiegs-
      // pfade variieren (Schul-Auswahl, Provider-Liste, direktes Formular).
      const emailField = page.getByLabel("E-Mail").first().or(page.getByPlaceholder(/E-Mail/).first());
      for (let attempt = 0; attempt < 3 && !(await emailField.isVisible({ timeout: 3000 }).catch(() => false)); attempt++) {
        const registerLink = page.getByText("Konto erstellen", { exact: true }).first()
          .or(page.getByText("Registrieren", { exact: true }).first());
        if (await registerLink.isVisible({ timeout: 3000 }).catch(() => false)) {
          await registerLink.click({ timeout: 5000 });
          await page.waitForTimeout(1200);
          continue;
        }
        // Provider-Liste: „Schul-Konto" (local) oder „E-Mail" antippen.
        const providerBtn = page.getByText("Schul-Konto", { exact: true }).first()
          .or(page.getByText("E-Mail", { exact: true }).first());
        if (await providerBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await providerBtn.click({ timeout: 5000 });
          await page.waitForTimeout(1200);
          continue;
        }
        break;
      }
      if (!(await emailField.isVisible({ timeout: 3000 }).catch(() => false))) {
        console.log("  [register] Formular nicht sichtbar, URL:", page.url(), "Body:", (await page.innerText("body")).slice(0, 200).replace(/\n+/g, " | "));
      }
      await emailField.waitFor({ timeout: 15000 });
      await snap(page, "02-register");

      // Fill registration form
      await fillField(page, "E-Mail", EMAIL);
      await fillField(page, "Passwort", PASSWORD);
      await fillField(page, "Vorname", FIRST);
      await fillField(page, "Nachname", LAST);
      await snap(page, "03-register-filled");

      // Join-Code-Feld ist bedingt und erscheint erst, nachdem die App die
      // Instanz-Parameter geladen hat — also kurz warten, dann fuellen.
      try {
        const codeField = page.getByLabel("Schul-Zugangscode").first()
          .or(page.getByPlaceholder("Schul-Zugangscode").first());
        await codeField.waitFor({ timeout: 8000 });
        await codeField.fill(JOIN_CODE);
      } catch {
        console.log("Kein Schul-Zugangscode-Feld sichtbar");
      }

      // Submit
      const submitBtn = page.getByText("Registrierung starten", { exact: true }).first()
        .or(page.getByText("Registrieren", { exact: true }).first());
      await submitBtn.click({ timeout: 5000 });
      await page.waitForTimeout(2000);
      await snap(page, "04-after-register");
      record("Registrierung abgeschickt", true);

      // Step 3: Email verification
      const token = await readVerificationToken();
      record("Verifizierungs-Mail erhalten", true, `token=${token.slice(0, 8)}…`);

      // Verify via API — use page.request (Playwright's built-in HTTP client)
      // instead of page.evaluate(fetch), so cookies and CSRF headers are
      // handled automatically.
      const verifyResp = await page.request.post(`${BASE}/api/auth/local/verify`, {
        data: { token },
      });
      record("E-Mail verifiziert", verifyResp.ok(), `HTTP ${verifyResp.status()}`);

      // Step 4: Login — Warten auf Bedingungen statt fester Sleeps.
      await page.goto(BASE + "/login", { waitUntil: "load" });
      // Das Login-Formular erscheint erst nach Schul-/Provider-Auswahl:
      // auf das Benutzername-Feld warten, nicht blind schlafen.
      const loginUserField = page.getByLabel("Benutzername").first().or(page.getByPlaceholder(/Benutzername/).first());
      await loginUserField.waitFor({ timeout: 20000 });
      await fillField(page, "Benutzername", EMAIL);
      await fillField(page, "Passwort", PASSWORD);
      await snap(page, "05-login-filled");
      await page.getByRole("button", { name: "Anmelden" }).first().click();
      // Nach dem Login leitet die App weiter (Name-Bestaetigen oder Tabs) oder
      // zeigt einen Fehler. Der Passwort-Proof (libsodium) braucht je nach
      // Maschine 2-8s — also auf den Endzustand warten, nicht auf eine Dauer.
      await page.waitForFunction(
        () => {
          // Nur Zustaende NACH dem Login zaehlen: Namens-Bestaetigung oder Tabs.
          // (Die Login-Seite selbst enthaelt "Anmelden"/"Anmeldewege" — diese
          // Marker wuerden die Bedingung sofort erfuellen.)
          const t = document.body.innerText || "";
          return (
            t.includes("Bestätigen") ||
            t.includes("Neuigkeiten") || t.includes("Einsatz") || t.includes("Dienst")
          );
        },
        { timeout: 25000 },
      ).catch(() => {});
      // Kurz nachziehen, damit der Endzustand stabil gerendert ist.
      await page.waitForTimeout(500);
      await snap(page, "06-after-login");
      const afterLogin = await page.innerText("body").catch(() => "");
      console.log("URL after login:", page.url());
      console.log("Body after login:", afterLogin.slice(0, 300).replace(/\n+/g, " | "));
      // Echte Verifikation: Nach erfolgreichem Login darf die Anmelde-Seite
      // nicht mehr stehen bleiben. Ein frisches Konto landet beim Namens-Dialog,
      // ein bestaetigtes direkt in den Tabs.
      const loginOk =
        !afterLogin.includes("Bitte bestaetige") &&
        !afterLogin.includes("wartet auf Freischaltung") &&
        !afterLogin.includes("fehlgeschlagen") &&
        (afterLogin.includes("Bestätigen") || afterLogin.includes("Neuigkeiten") || afterLogin.includes("Einsatz") || afterLogin.includes("Dienst"));
      record("Login", loginOk, loginOk ? "" : afterLogin.slice(0, 120).replace(/\n+/g, " | "));
      if (!loginOk) return;

      // Step 5: Confirm name if needed
      const confirmVisible = await page.getByText("Bestätigen", { exact: true }).first().isVisible({ timeout: 3000 }).catch(() => false);
      if (confirmVisible) {
        await fillField(page, "Vorname", FIRST);
        await fillField(page, "Nachname", LAST);
        await snap(page, "07-name-confirm");
        await page.getByText("Bestätigen", { exact: true }).first().click();
        await page.waitForTimeout(1500);
        record("Name bestätigt", true);
      } else {
        record("Name bestätigt (übersprungen)", true);
      }

      await snap(page, "08-tabs");
      const inAppText = await page.innerText("body").catch(() => "");
      const tabsVisible = ["Neuigkeiten", "Einsatz", "Dienst", "Abwesenheit"].some((s) => inAppText.includes(s));
      record("In der App (Tabs) angekommen", tabsVisible, tabsVisible ? "" : "keine Tabs sichtbar");
      if (!tabsVisible) return;

      // Step 6: Test tabs
      for (const tab of ["Einsätze", "Meldungen", "Dienst", "Abwesenheiten"]) {
        try {
          const btn = page.getByRole("button", { name: new RegExp(tab, "i") }).first();
          if (await btn.isVisible({ timeout: 3000 })) {
            await btn.click();
            await page.waitForTimeout(800);
            await snap(page, `09-tab-${tab}`);
            record(`Tab "${tab}"`, true);
          } else {
            record(`Tab "${tab}"`, false, "nicht sichtbar");
          }
        } catch (e) {
          record(`Tab "${tab}"`, false, String(e.message).slice(0, 80));
        }
      }

      // Auth-Header der App mitschneiden: der Session-Token liegt nur im
      // Bundle-Speicher, page.evaluate-fetch hat ihn nicht.
      let appAuthHeader = null;

      // Step 6b: Treffen (Meeting) erstellen und Tracking pruefen
      try {
        const onApiReq = (r) => {
          if (r.url().includes("/api/news") && !appAuthHeader) {
            const h = r.headers()["authorization"];
            if (h) appAuthHeader = h;
          }
        };
        page.on("request", onApiReq);
        await page.getByRole("button", { name: /Neuigkeiten/i }).first().click();
        await page.waitForTimeout(800);
        await page.getByTestId("news-add").click();
        await page.waitForTimeout(600);
        await fillField(page, "Titel", "E2E-Treffen");
        await fillField(page, "Inhalt", "E2E-Treffen-Beschreibung");
        await page.getByText("Als Meeting festlegen", { exact: true }).first().click();
        await page.waitForTimeout(400);
        await snap(page, "09b-meeting-form");
        await page.getByText("Einreichen", { exact: true }).first().click();
        await page.waitForTimeout(1500);
        const meetingVisible = (await page.innerText("body")).includes("E2E-Treffen");
        record("Treffen erstellt", meetingVisible);

        // Anmeldung an einem noch nicht freigegebenen Treffen muss abgelehnt
        // werden — das Tracking startet erst nach Freigabe.
        const signupGate = await page.evaluate(async (authHeader) => {
          const raw = await fetch("/api/news", { headers: authHeader ? { Authorization: authHeader } : {} });
          const body = await raw.text();
          let list;
          try { list = JSON.parse(body); } catch { return `parse-err:${body.slice(0, 80)}`; }
          if (!Array.isArray(list)) return `no-array:${String(body).slice(0, 80)}`;
          const item = list.find((n) => n.title === "E2E-Treffen");
          if (!item) return "not-found";
          const resp = await fetch(`/api/news/${item.id}/signup`, { method: "POST", headers: authHeader ? { Authorization: authHeader } : {} });
          return resp.status;
        }, appAuthHeader);
        page.off("request", onApiReq);
        record("Signup-Sperre bei ausstehendem Treffen", signupGate === 400, `HTTP ${signupGate}`);
      } catch (e) {
        record("Treffen-Flow", false, String(e.message).slice(0, 80));
      }

      // Step 6c: Einsatzprotokoll-Lebenszyklus (Flow 2) + serverseitige
      // Autorisierung (Flow 5, Teil): Protokoll anlegen, wiederfinden,
      // abschliessen — und ohne Session lesen muessen 401 liefern.
      try {
        const cipher = (t) => Buffer.from(t).toString("base64");
        const withApi = async (path, opts) => page.evaluate(
          async ({ p, o, auth }) => {
            const raw = await fetch(p, { ...(o ?? {}), headers: { ...((o ?? {}).headers ?? {}), ...(auth ? { Authorization: auth } : {}) } });
            let body = null;
            try { body = await raw.clone().json(); } catch { /* leer */ }
            return { status: raw.status, body };
          },
          { p: path, o: opts, auth: appAuthHeader },
        );

        // 1) Entwurf anlegen
        const create = await withApi("/api/incident-reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contentEncrypted: cipher("E2E: Sturz auf dem Schulhof"),
            contentKeyVersion: 1,
            location: "Sporthalle 2",
            incidentAt: new Date().toISOString(),
          }),
        });
        const reportId = create.body?.id;
        record("Protokoll anlegen (draft)", create.status === 201 && !!reportId, `HTTP ${create.status}`);

        // 2) Wiederfinden in der Liste
        const list = await withApi("/api/incident-reports?mine=true");
        const found = Array.isArray(list.body) && list.body.some((r) => r.id === reportId);
        record("Protokoll in Liste gefunden", found);

        // 3) Abschliessen und Status pruefen
        const submit = await withApi(`/api/incident-reports/${reportId}/submit`, { method: "POST" });
        const single = await withApi(`/api/incident-reports/${reportId}`);
        record("Protokoll abgeschlossen (submitted)", submit.status === 200 && single.body?.status === "submitted", `HTTP ${submit.status}, status=${single.body?.status}`);

        // 4) IDOR-Teil: ohne Session (kein Auth-Header) muss der Abruf scheitern
        const anon = await page.evaluate(async () => {
          const raw = await fetch("/api/incident-reports", { headers: {} });
          return raw.status;
        });
        record("Ohne Session abgelehnt (401)", anon === 401, `HTTP ${anon}`);
      } catch (e) {
        record("Protokoll-Flow", false, String(e.message).slice(0, 80));
      }

      // Step 6d: Netzfehler-Zustand (M3/M4) — ein Fehler ist KEIN „keine
      // Protokolle". Request-Interception simuliert einen Serverausfall auf der
      // Protokoll-Liste (frisch gemounteter Stack-Screen); die App muss den
      // Fehlerzustand mit Retry zeigen, nicht die leere Liste. Kein Reload:
      // ein harter Reload wuerde den Entschluesselungs-Schluessel (KEK) aus
      // dem Speicher werfen und auf /entsperren landen.
      try {
        await page.route("**/api/incident-reports**", (route) => {
          route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "simulierter Ausfall" }) });
        });
        await page.getByRole("button", { name: /Einsätze/i }).first().click();
        await page.waitForTimeout(600);
        await page.getByTestId("missions-doc-btn").click();
        await page.waitForFunction(
          () => {
            const t = document.body.innerText || "";
            return t.includes("konnten nicht geladen werden") || t.includes("Keine Protokolle");
          },
          { timeout: 10000 },
        ).catch(() => {});
        const errBody = await page.innerText("body");
        const showsError = errBody.includes("konnten nicht geladen werden") && errBody.includes("Erneut versuchen");
        const showsEmpty = errBody.includes("Keine Protokolle");
        record("Netzfehler zeigt Fehlerzustand statt leerer Liste (M3)", showsError && !showsEmpty, showsError ? "" : "Fehlerzustand nicht sichtbar");

        // Netz "reparieren" und Retry: Der Fehler muss verschwinden.
        await page.unroute("**/api/incident-reports**");
        await page.getByText("Erneut versuchen", { exact: true }).first().click();
        await page.waitForFunction(
          () => !(document.body.innerText || "").includes("konnten nicht geladen werden"),
          { timeout: 10000 },
        ).catch(() => {});
        const afterRetry = await page.innerText("body");
        record("Retry nach Netzfehler laedt wieder (M3)", !afterRetry.includes("konnten nicht geladen werden"));

        // Zurueck zur App-Navigation (report-Screen verlassen), damit Step 7
        // (Kontoloeschung) den Mehr-Button findet.
        await page.getByTestId("report-back-btn").click();
        await page.waitForTimeout(600);
      } catch (e) {
        record("Netzfehler-Flow (M3/M4)", false, String(e.message).slice(0, 80));
      }

      // Step 7: Account deletion
      try {
        console.log("  [delete] Suche Mehr-Button...");
        const mehrBtn = page.getByRole("button", { name: /Mehr/i }).first();
        await mehrBtn.click();
        await page.waitForTimeout(800);
        console.log("  [delete] Body in Einstellungen:", (await page.innerText("body")).slice(0, 200).replace(/\n+/g, " | "));
        const settingsText = page.getByText("Einstellungen").first();
        await settingsText.click();
        await page.waitForTimeout(1000);
        const del = page.getByText("Konto löschen", { exact: true });
        await del.first().scrollIntoViewIfNeeded();
        await snap(page, "10-delete-before");

        // RN-Web Alert.alert = window.confirm. Playwright dismisses without a
        // handler. Accept the confirmation dialog so the code proceeds.
        let dialogAccepted = false;
        page.once("dialog", async (dialog) => {
          console.log(`  [delete] Dialog: ${dialog.message().slice(0, 80)}`);
          await dialog.accept();
          dialogAccepted = true;
        });
        await del.first().click();
        await page.waitForTimeout(1500);
        console.log("  [delete] Dialog accepted:", dialogAccepted);
        await snap(page, "11-delete-dialog");
        console.log("  [delete] Body nach Klick:", (await page.innerText("body")).slice(0, 300).replace(/\n+/g, " | "));

        // Lokale Konten landen nach der Bestaetigung auf dem Passwort-Screen.
        const passwordField = page.getByLabel("Aktuelles Passwort").first()
          .or(page.getByPlaceholder("Aktuelles Passwort").first());
        if (await passwordField.isVisible({ timeout: 4000 }).catch(() => false)) {
          await passwordField.fill(PASSWORD);
          const confirmBtn = page.getByText("Konto endgültig löschen", { exact: true });
          await confirmBtn.click({ timeout: 4000 });
        } else {
          // OIDC/Apple ohne Passwort: direkt loeschen.
          const confirmBtn = page.getByText("Konto löschen", { exact: true });
          await confirmBtn.last().click();
        }
        await page.waitForTimeout(3000);
        await snap(page, "12-after-delete");
        console.log("  [delete] Body nach Loeschung:", (await page.innerText("body")).slice(0, 300).replace(/\n+/g, " | "));
        const onLogin = await page.getByText("Anmelden", { exact: true }).first().isVisible({ timeout: 8000 }).catch(() => false);
        record("Konto gelöscht", onLogin, onLogin ? "" : "Login-Seite nach Loeschung nicht erreicht");
      } catch (e) {
        record("Konto löschen", false, String(e.message).slice(0, 80));
      }

    } else {
      record("Unbekannter Zustand", false, `URL: ${currentUrl}, Text: ${bodyText.slice(0, 100)}`);
    }

  } catch (err) {
    record("Abbruch", false, String(err?.message ?? err).slice(0, 200));
    await snap(page, "error");
  } finally {
    console.log("\n===== ERGEBNIS =====");
    for (const r of results) console.log(`${r.ok ? "✅" : "❌"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed}/${results.length} bestanden`);
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
