// UI-Verifikation (Web-Build) für den Auftrag "UI-Fixes, zwei Reworks, Verifikation".
// Läuft gegen den lokalen E2E-Stack (Postgres + Backend + HTTPS-Proxy + SMTP-Sink),
// siehe ops/e2e/README.md. Erzeugt Screenshots unter /tmp/schulsani-e2e/ui-shots.
//
//   Aufruf: node ops/e2e/ui-verify.mjs
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = "https://localhost:8443";
const MAIL_LOG = "/tmp/schulsani-e2e/mail.log";
const SHOTS = "/tmp/schulsani-e2e/ui-shots";
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

const EMAIL = `ui-${Date.now()}@schulsani.local`;
const rand = (n, chars) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
const PASSWORD = "UiTest-" + rand(4, "0123456789") + rand(4, "abcdefghjkmnpqrstuvwxyz") + "Ax!";
const FIRST = "Ulla";
const LAST = "Prüfkind";
const JOIN_CODE = "demo123";
const SCHOOL_ID = "school"; // e2e-Seed; in Produktion "gymbla"

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

let shot = 0;
async function snap(page, name) {
  shot += 1;
  try {
    await page.screenshot({ path: path.join(SHOTS, `${String(shot).padStart(2, "0")}-${name}.png`) });
  } catch (e) {
    console.log("Screenshot fehlgeschlagen:", name, e.message);
  }
}

async function fillField(page, label, value) {
  // Vorsicht: expo-router haelt beim Wechsel Login -> Registrieren die alten
  // Formularfelder (Null-Groesse) im DOM — getByLabel().first() trifft sonst
  // die versteckten Login-Felder. Deshalb zuerst auf sichtbare Inputs zielen.
  const strategies = [
    () => page.locator(`input[aria-label="${label}"]:visible`),
    () => page.getByLabel(label).last(),
    () => page.getByPlaceholder(label).last(),
    () => page.locator(`input[aria-label="${label}"]`).last(),
  ];
  for (const s of strategies) {
    try {
      const loc = s();
      if (await loc.count()) {
        await loc.first().scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
        await loc.first().fill(value);
        return;
      }
    } catch {}
  }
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

async function waitFor(fn, timeoutMs = 20000, intervalMs = 500) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fn();
      if (r) return r;
    } catch (e) { lastErr = e; }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`waitFor abgelaufen nach ${timeoutMs}ms${lastErr ? `: ${lastErr.message}` : ""}`);
}

async function readVerificationToken() {
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(MAIL_LOG)) {
      let content = fs.readFileSync(MAIL_LOG, "utf8");
      content = content.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
      const m = content.match(/token=([A-Za-z0-9_-]+)/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Kein Verifizierungstoken in der Mail gefunden");
}

// ── Assertions ────────────────────────────────────────────────────────────
async function assertNoUnimplemented(page, tag) {
  const text = await page.evaluate(() => document.body.innerText);
  record(`[${tag}] Kein "Unimplemented component"-Text`, !/Unimplemented component/i.test(text));
}

async function assertTabBarInViewport(page, tag) {
  // Alle Tab-Labels müssen vollständig im Viewport liegen und antippbar sein.
  const labels = ["News", "Abwesenheit", "Dienst", "Einsatz", "Meldungen"];
  let ok = true;
  let detail = "";
  const vh = await page.evaluate(() => window.innerHeight);
  for (const label of labels) {
    const el = page.getByText(label, { exact: true }).last();
    try {
      await el.waitFor({ timeout: 5000 });
      const box = await el.boundingBox();
      const inViewport = box && box.y >= 0 && box.y + box.height <= vh + 1;
      if (!inViewport) { ok = false; detail = `${label}: y=${box?.y?.toFixed(0)}, h=${box?.height?.toFixed(0)}, vh=${vh}`; }
    } catch (e) {
      ok = false; detail = `${label}: nicht gefunden (${String(e.message).slice(0, 60)})`;
    }
  }
  record(`[${tag}] Tab-Bar vollständig im Viewport`, ok, detail);

  // Kein Label darf abgeschnitten/elliptisch gerendert werden. Gemessen wird
  // am Text-Element selbst (text-overflow: ellipsis), nicht am Button, dessen
  // Breite sich beim Abschneiden nicht aendert.
  const clip = await page.evaluate(() => {
    const out = [];
    const known = ["News", "Abwesenheit", "Dienst", "Einsatz", "Meldungen"];
    for (const el of Array.from(document.querySelectorAll("span, div"))) {
      const txt = (el.textContent || "").trim();
      if (!known.includes(txt)) continue;
      const cs = getComputedStyle(el);
      if (cs.textOverflow !== "ellipsis") continue;
      out.push({ label: txt, scrollW: el.scrollWidth, clientW: el.clientWidth });
    }
    return out;
  });
  // Kein Vakuum-Pass: alle 6 Labels muessen gefunden und vermessen worden sein.
  const found = new Set(clip.map((c) => c.label));
  const fehlt = ["News", "Abwesenheit", "Dienst", "Einsatz", "Meldungen"].filter((l) => !found.has(l));
  const clipped = clip.filter((c) => c.scrollW > c.clientW + 2);
  record(
    `[${tag}] Keine Tab-Labels abgeschnitten`,
    clipped.length === 0 && fehlt.length === 0,
    [
      ...clipped.map((c) => `${c.label}(${c.scrollW}>${c.clientW})`),
      ...fehlt.map((l) => `${l}: nicht gefunden`),
    ].join(" | "),
  );

  // Vertikale Beschneidung: das Label muss komplett innerhalb der
  // Materialschicht der Pille liegen (erster overflow:hidden-Element mit
  // Rundung in der Elternkette). Wird es oben oder unten beschnitten, ist die
  // Leiste "abgeschnitten" — genau das meldet der Nutzer.
  const vertikal = await page.evaluate(() => {
    const out = [];
    const labels = ["News", "Abwesenheit", "Dienst", "Einsatz", "Meldungen"];
    for (const label of labels) {
      const el = Array.from(document.querySelectorAll("div, span")).find((e) => (e.textContent || "").trim() === label);
      if (!el) { out.push(`${label}: nicht gefunden`); continue; }
      const r = el.getBoundingClientRect();
      let node = el.parentElement;
      while (node) {
        const cs = getComputedStyle(node);
        const clipped = cs.overflow === "hidden" || cs.overflowX === "hidden" || cs.overflowY === "hidden";
        const gerundet = cs.borderRadius && cs.borderRadius !== "0px";
        if (clipped && gerundet) {
          const nr = node.getBoundingClientRect();
          if (r.top < nr.top + 1 || r.bottom > nr.bottom - 1) {
            out.push(`${label}: oben=${(r.top - nr.top).toFixed(0)} unten=${(nr.bottom - r.bottom).toFixed(0)}`);
          }
          break;
        }
        node = node.parentElement;
      }
    }
    return out;
  });
  record(`[${tag}] Tab-Labels nicht vertikal beschnitten`, vertikal.length === 0, vertikal.join(" | "));
}

async function assertSettingsScrollEnd(page, tag) {
  // Settings bis ganz nach unten scrollen; das letzte Element (Version) muss
  // wirklich sichtbar sein, nicht von der Tab-Bar überdeckt.
  const versionText = page.getByText(/Version \d+\.\d+\.\d+/).first();
  try {
    await versionText.waitFor({ timeout: 8000 });
    await versionText.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const box = await versionText.boundingBox();
    if (!box) { record(`[${tag}] Settings-Ende sichtbar`, false, "keine Box"); return; }
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const topEl = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? (el.textContent || "").slice(0, 80) : "NULL";
    }, [cx, cy]);
    const covered = topEl && !topEl.includes(`Version ${page.url().includes("settings") ? "" : ""}`) && !topEl.includes("Version");
    record(`[${tag}] Letzter Settings-Eintrag sichtbar (elementFromPoint)`, !covered, covered ? `oben liegt: ${topEl}` : "");
  } catch (e) {
    record(`[${tag}] Settings-Ende sichtbar`, false, String(e.message).slice(0, 80));
  }
}

async function tabBarBottomCheck(page, tag) {
  // Die Leiste selbst darf nicht über den Viewport hinausragen: tiefster
  // Punkt der Tab-Presselemente <= Viewport-Höhe.
  const bottom = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('[role="button"]'));
    let max = 0;
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.6 && r.bottom > max) max = r.bottom;
    }
    return { max, vh: window.innerHeight };
  });
  record(`[${tag}] Tab-Bar ragt nicht über den Viewport`, bottom.max <= bottom.vh + 1, `bottom=${bottom.max.toFixed(0)}, vh=${bottom.vh}`);
}

// ── Hauptflow ─────────────────────────────────────────────────────────────
async function runMobileFlow(browser) {
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);

  const consoleErrors = [];
  // Erwartetes Rauschen: Beim Start ohne Sitzung antwortet GET /api/auth/session
  // mit 401 — Chromium loggt das als Netzwerkfehler. Das ist gewolltes
  // Verhalten, kein App-Fehler; nur echte JS-/Seitenfehler zaehlen.
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/status of 401/.test(m.text())) return;
    consoleErrors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

  // 1) Start → Schul-ID-Screen (ohne School-ID → App-Name, kein Schulname)
  await page.goto(BASE + "/", { waitUntil: "load" });
  await waitFor(() => page.url().includes("schul-id") || page.url().includes("start") || page.url().includes("login"));
  await page.waitForTimeout(1500);
  await snap(page, "01-schul-id");
  const schulIdText = await page.evaluate(() => document.body.innerText);
  record("Schul-ID-Screen zeigt keinen Schulnamen", !schulIdText.includes("Gymnasium Blankenese"));
  assertNoUnimplemented(page, "schul-id");

  // 2) Schul-ID eingeben → Login
  const onSchulId = page.url().includes("schul-id");
  if (onSchulId) {
    await fillField(page, "Schul-ID", SCHOOL_ID);
    await page.keyboard.press("Enter");
    await waitFor(() => page.url().includes("login"));
    await page.waitForTimeout(1500);
  }
  await snap(page, "02-login");

  // 3) Registrieren
  const emailField = page.getByLabel("E-Mail").first().or(page.getByPlaceholder(/E-Mail/).first());
  for (let attempt = 0; attempt < 4 && !(await emailField.isVisible({ timeout: 3000 }).catch(() => false)); attempt++) {
    const registerLink = page.getByText("Konto erstellen", { exact: true }).first()
      .or(page.getByText("Registrieren", { exact: true }).first())
      .or(page.getByText("Neu registrieren", { exact: true }).first());
    if (await registerLink.isVisible({ timeout: 3000 }).catch(() => false)) {
      await registerLink.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      continue;
    }
    const providerBtn = page.getByText("Schul-Konto", { exact: true }).first()
      .or(page.getByText("E-Mail", { exact: true }).first());
    if (await providerBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await providerBtn.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      continue;
    }
    break;
  }
  await emailField.waitFor({ timeout: 15000 });
  // Formular zur Ruhe kommen lassen (Join-Code-Feld erscheint asynchron).
  await page.getByText("Registrierung starten", { exact: true }).first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  await snap(page, "03-register");
  await fillField(page, "E-Mail", EMAIL);
  await fillField(page, "Vorname", FIRST);
  await fillField(page, "Nachname", LAST);
  await fillField(page, "Schul-Zugangscode", JOIN_CODE);
  await fillField(page, "Passwort", PASSWORD);
  await page.getByText("Registrierung starten", { exact: true }).first().click();
  await waitFor(() => page.url().includes("email-bestaetigen"), 240000)
    .then(() => record("Registrierung abgeschickt", true))
    .catch(async () => {
      const t = await page.evaluate(() => document.body.innerText);
      const fehler = /(Fehler|falsch|nicht gelungen|erforderlich)/i.test(t) ? t.replace(/\n+/g, " ").slice(0, 300) : t.replace(/\n+/g, " ").slice(0, 120);
      record("Registrierung abgeschickt", false, `URL=${page.url()} | ${fehler}`);
    });

  // 4) E-Mail verifizieren (Token direkt über die API)
  const token = await readVerificationToken();
  const verifyResp = await page.request.post(`${BASE}/api/auth/local/verify`, { data: { token } });
  record("E-Mail verifiziert", verifyResp.ok(), `HTTP ${verifyResp.status()}`);

  // Rollen-Screen braucht roles.manage: Das frische Konto wird direkt in der
  // e2e-DB zum Owner gemacht, damit der Login mit den Rechten antwortet.
  try {
    execFileSync("psql", ["-d", "schulsani_e2e", "-c", `UPDATE users SET role='leitung', is_owner=true WHERE email='${EMAIL}';`], { stdio: "ignore" });
  } catch (e) {
    console.log("Hinweis: Rolle konnte nicht gesetzt werden:", String(e.message).slice(0, 80));
  }

  // 5) Login
  await page.goto(BASE + "/login", { waitUntil: "load" });
  const loginUserField = page.getByLabel("Benutzername").first().or(page.getByPlaceholder(/Benutzername/).first());
  await loginUserField.waitFor({ timeout: 20000 });
  await fillField(page, "Benutzername", EMAIL);
  await fillField(page, "Passwort", PASSWORD);
  await snap(page, "04-login-filled");
  await page.getByRole("button", { name: "Anmelden" }).first().click();
  await waitFor(() => {
    const t = document.body.innerText || "";
    return t.includes("Bestätigen") || t.includes("Neuigkeiten") || t.includes("Einsatz") || t.includes("Dienst");
  }, 240000).catch(() => {});
  await page.waitForTimeout(800);
  await snap(page, "05-after-login");
  const afterLogin = await page.evaluate(() => document.body.innerText);
  const loginOk =
    !afterLogin.includes("Bitte bestaetige") &&
    !afterLogin.includes("wartet auf Freischaltung") &&
    !afterLogin.includes("fehlgeschlagen") &&
    (afterLogin.includes("Bestätigen") || afterLogin.includes("Neuigkeiten") || afterLogin.includes("Einsatz") || afterLogin.includes("Dienst"));
  record("Login erfolgreich", loginOk);

  // 6) Name bestätigen, falls nötig. Die Felder sind bei der Registrierung
  // vorbelegt ("Ulla Prüfkind") und haben auf diesem Screen keine
  // aria-Labels — nur bei leerem Wert nach Index fuellen.
  const confirmVisible = await page.getByText("Bestätigen", { exact: true }).first().isVisible({ timeout: 3000 }).catch(() => false);
  if (confirmVisible) {
    const firstInput = page.locator("input:visible").first();
    const hasValue = (await firstInput.inputValue().catch(() => "")) !== "";
    if (!hasValue) {
      const inputs = page.locator("input:visible");
      await inputs.nth(0).fill(FIRST);
      await inputs.nth(1).fill(LAST);
    }
    await snap(page, "06-name-confirm");
    await page.getByText("Bestätigen", { exact: true }).first().click();
    await page.waitForTimeout(1500);
    record("Name bestätigt", true);
  }

  // 7) Tabs durchklicken
  const tabs = [
    { label: "News", screen: "news" },
    { label: "Abwesenheit", screen: "loa" },
    { label: "Dienst", screen: "duty" },
    { label: "Einsatz", screen: "missions" },
    { label: "Meldungen", screen: "notifications" },
  ];
  for (const tab of tabs) {
    try {
      const btn = page.getByText(tab.label, { exact: true }).last();
      await btn.waitFor({ timeout: 6000 });
      await btn.click();
      await page.waitForTimeout(900);
      await snap(page, `07-tab-${tab.screen}`);
      record(`Tab "${tab.label}" klickbar`, true);
    } catch (e) {
      record(`Tab "${tab.label}" klickbar`, false, String(e.message).slice(0, 80));
    }
  }
  assertNoUnimplemented(page, "tabs");
  assertTabBarInViewport(page, "mobile");
  tabBarBottomCheck(page, "mobile");

  // 7b) News: Meeting-Toggles muessen echte Switches sein, die Uhrzeit muss
  // sich selbst formatieren und ungueltige Werte ("2799") verhindern.
  try {
    await page.getByText("News", { exact: true }).last().click();
    await page.waitForTimeout(800);
    const addBtn = page.locator('[data-testid="news-add"]').first();
    await addBtn.click({ timeout: 8000 });
    await page.waitForTimeout(1200);


    // Kopfzeile und Chip-Reihe duerfen an keiner Kante beschnitten werden.
    // Gemessen wird an echten Rechtecken, nicht am Augenschein.
    const kopf = await page.evaluate(() => {
      const vw = window.innerWidth;
      const zahnrad = document.querySelector('[data-testid="header-settings"]');
      const plus = document.querySelector('[data-testid="news-add"]');
      const chip = document.querySelector('[data-testid="news-filter-all"]');
      let scroller = chip?.parentElement ?? null;
      while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement;
      const r = (el) => (el ? el.getBoundingClientRect() : null);
      const cr = r(chip), sr = r(scroller);
      return {
        vw,
        zahnradRechts: r(zahnrad)?.right ?? null,
        plusRechts: r(plus)?.right ?? null,
        plusLinks: r(plus)?.left ?? null,
        chipLinks: cr?.left ?? null,
        chipBreite: cr?.width ?? null,
        scrollerLinks: sr?.left ?? null,
        scrollLeft: scroller?.scrollLeft ?? null,
        // Die Rundung sitzt auf der gezeichneten Flaeche im Chip, nicht auf
        // dem Druckbereich darum.
        chipRadius: chip?.firstElementChild
          ? getComputedStyle(chip.firstElementChild).borderTopLeftRadius
          : null,
      };
    });

    record("[header] Zahnrad im Viewport", kopf.zahnradRechts !== null && kopf.zahnradRechts <= kopf.vw,
      `right=${kopf.zahnradRechts} vw=${kopf.vw}`);
    record("[header] Plus-Knopf im Viewport", kopf.plusRechts !== null && kopf.plusRechts <= kopf.vw,
      `right=${kopf.plusRechts} vw=${kopf.vw}`);
    record("[header] Plus-Knopf nicht links abgeschnitten", kopf.plusLinks !== null && kopf.plusLinks >= 0,
      `left=${kopf.plusLinks}`);
    record("[chips] Aktiver Chip vollstaendig sichtbar",
      kopf.chipLinks !== null && kopf.scrollerLinks !== null && kopf.chipLinks >= kopf.scrollerLinks - 0.5,
      `chip=${kopf.chipLinks} scroller=${kopf.scrollerLinks} scrollLeft=${kopf.scrollLeft}`);
    record("[chips] Runde Kante nicht weggeschnitten", kopf.chipRadius === "20px", `radius=${kopf.chipRadius}`);

    // Gegenprobe bei engem Geraet, im Querformat und bei grosser Schrift. Der
    // Beschnitt trat genau dort auf, wo der Platz knapp wird — eine Messung bei
    // 390 Punkten allein wuerde ihn nie sehen.
    const messeKopf = () =>
      page.evaluate(() => {
        const vw = window.innerWidth;
        const r = (sel) => {
          const el = document.querySelector(sel);
          return el ? el.getBoundingClientRect() : null;
        };
        const zahnrad = r('[data-testid="header-settings"]');
        const plus = r('[data-testid="news-add"]');
        const chip = r('[data-testid="news-filter-all"]');
        return {
          vw,
          zahnradRechts: zahnrad?.right ?? null,
          zahnradBreite: zahnrad?.width ?? null,
          plusLinks: plus?.left ?? null,
          chipLinks: chip?.left ?? null,
        };
      });

    const stress = [
      { name: "schmal 320", viewport: { width: 320, height: 568 }, schrift: null },
      { name: "quer 844", viewport: { width: 844, height: 390 }, schrift: null },
      { name: "grosse Schrift", viewport: { width: 390, height: 844 }, schrift: 1.6 },
    ];
    for (const fall of stress) {
      await page.setViewportSize(fall.viewport);
      if (fall.schrift) {
        await page.addStyleTag({
          content: `#stress-schrift, html { font-size: ${16 * fall.schrift}px !important; }`,
        });
      }
      await page.waitForTimeout(700);
      const m = await messeKopf();
      const drin =
        m.zahnradRechts !== null && m.zahnradRechts <= m.vw + 0.5 && m.plusLinks !== null && m.plusLinks >= -0.5;
      record(`[header] ${fall.name}: Knoepfe im Viewport`, drin,
        `zahnrad.right=${m.zahnradRechts} plus.left=${m.plusLinks} vw=${m.vw}`);
      record(`[header] ${fall.name}: Zahnrad nicht gestaucht`,
        m.zahnradBreite !== null && m.zahnradBreite >= 43,
        `breite=${m.zahnradBreite}`);
      record(`[chips] ${fall.name}: erster Chip nicht angeschnitten`,
        m.chipLinks !== null && m.chipLinks >= -0.5, `chip.left=${m.chipLinks}`);
      await snap(page, `07d-header-${fall.name.replace(/\s+/g, "-")}`);
    }
    // Zuruecksetzen ohne Reload — ein Full-Reload wuerde die Sitzung verlieren
    // und alle folgenden Pruefungen auf dem Entsperr-Screen landen lassen.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll("style")) {
        if (el.textContent?.includes("#stress-schrift")) el.remove();
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);

    const switches = page.getByRole("switch");
    const switchCount = await switches.count();
    record("News: 'Als Meeting festlegen' ist ein echter Switch", switchCount >= 1, `Switches: ${switchCount}`);
    if (switchCount > 0) {
      await switches.first().click();
      await page.waitForTimeout(600);
      const nachher = await page.getByRole("switch").count();
      record("News: Benachrichtigungs-Switch erscheint (echter Switch)", nachher >= 2, `Switches nach An: ${nachher}`);
    }

    const startField = page.locator('[data-testid="meeting-start-time"]');
    const wert = () => startField.inputValue();

    // Aufbau: der Doppelpunkt erscheint mit der 3. Ziffer, nicht frueher.
    await startField.fill("");
    await page.waitForTimeout(200);
    for (const [tippen, erwartet] of [["1", "1"], ["10", "10"], ["103", "10:3"], ["1030", "10:30"]]) {
      await startField.fill(tippen);
      await page.waitForTimeout(150);
      record(`Zeit: "${tippen}" → "${erwartet}"`, (await wert()) === erwartet, `Wert: "${await wert()}"`);
    }

    // Abbau per Backspace muss exakt rueckwaerts laufen und das Feld wirklich
    // leeren — der alte Formatierer hing hier fest, weil er den Doppelpunkt
    // nach jeder Loeschung neu anhaengte.
    await startField.click();
    for (const erwartet of ["10:3", "10", "1", ""]) {
      await startField.press("Backspace");
      await page.waitForTimeout(150);
      record(`Zeit: Backspace → "${erwartet}"`, (await wert()) === erwartet, `Wert: "${await wert()}"`);
    }

    // Leeres Feld ist ein gueltiger Zwischenzustand: nur Platzhalter, kein Rest.
    record("Zeit: Feld vollstaendig leerbar", (await wert()) === "", `Wert: "${await wert()}"`);

    // Drei Ziffern sind unvollstaendige Minuten → Fehler, nicht stilles Raten.
    await startField.fill("103");
    await page.waitForTimeout(300);
    const fehler103 = await page.locator('[data-testid="meeting-time-error"]').count();
    record("Zeit: 3 Ziffern melden inline einen Fehler", fehler103 > 0);

    // Stunde ausserhalb 0-23 ebenfalls, ohne die Eingabe zu blockieren.
    await startField.fill("27");
    await page.waitForTimeout(300);
    const fehler27 = await page.locator('[data-testid="meeting-time-error"]').count();
    record("Zeit: Stunde 27 melden inline einen Fehler", fehler27 > 0, `Wert: "${await wert()}"`);

    // Gueltige Eingabe raeumt den Fehler wieder weg.
    await startField.fill("1030");
    await page.waitForTimeout(300);
    const fehlerWeg = await page.locator('[data-testid="meeting-time-error"]').count();
    record("Zeit: gueltige Eingabe loescht den Fehler", fehlerWeg === 0);

    // Endzeit darf leer bleiben, ohne einen Fehler auszuloesen.
    const endField = page.locator('[data-testid="meeting-end-time"]');
    await endField.fill("");
    await page.waitForTimeout(300);
    record("Zeit: leere Endzeit ist kein Fehler", (await page.locator('[data-testid="meeting-time-error"]').count()) === 0);

    await startField.fill("1500");
    await page.waitForTimeout(200);
    await snap(page, "07c-news-meeting-form");

    // Modal schliessen: der X-Knopf ist ein Icon ohne Text, oben rechts im
    // Modal-Header (padding 20, Icon 24px). Position ueber den Titel berechnen.
    const modalTitle = page.getByText("Neuer Beitrag", { exact: true }).first();
    const modalWasDa = await modalTitle.isVisible({ timeout: 3000 }).catch(() => false);
    if (modalWasDa) {
      const box = await modalTitle.boundingBox();
      const vw = await page.evaluate(() => window.innerWidth);
      await page.mouse.click(vw - 32, box.y + box.height / 2);
      await page.waitForTimeout(600);
    }
  } catch (e) {
    record("News: Meeting-Form geprüft", false, String(e.message).slice(0, 120));
  }

  // Label-Messung: scrollWidth/clientWidth/natuerliche Breite je Tab-Label,
  // damit sichtbar ist, ob wirklich alles passt.
  const labelMessung = await page.evaluate(() => {
    const known = ["News", "Abwesenheit", "Dienst", "Einsatz", "Meldungen"];
    const canvas = document.createElement("canvas");
    const c2d = canvas.getContext("2d");
    const out = [];
    for (const el of Array.from(document.querySelectorAll("div, span"))) {
      const t = (el.textContent || "").trim();
      if (!known.includes(t)) continue;
      const cs = getComputedStyle(el);
      if (cs.textOverflow !== "ellipsis") continue;
      c2d.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      out.push(`${t}: fs=${cs.fontSize} client=${el.clientWidth} scroll=${el.scrollWidth} nat=${Math.round(c2d.measureText(t).width)}`);
    }
    return out;
  });
  console.log("Label-Messung:\n  " + labelMessung.join("\n  "));

  // 8) Settings: Crypto-Block + Ende-Scroll
  await page.getByText("News", { exact: true }).last().click();
  await page.waitForTimeout(600);
  await page.locator('[data-testid="header-settings"]').first().click();
  await waitFor(() => page.url().includes("/settings"), 15000);
  await page.waitForTimeout(1000);
  await snap(page, "08-settings");
  const settingsText = await page.evaluate(() => document.body.innerText);
  record("Settings: Verschlüsselungs-Statuszeile sichtbar", settingsText.includes("Ende-zu-Ende verschlüsselt"));
  record("Settings: was/wann/wer-Erklärung sichtbar", settingsText.includes("auf deinem Gerät verschlüsselt") && settingsText.includes("sichere Verbindung"));

  // Rueckweg aus den Einstellungen. Der Screen laeuft ohne System-Header, also
  // muss der Knopf da sein UND zurueckfuehren — beides einzeln geprueft, weil
  // ein sichtbarer Knopf ohne Wirkung genau der Fehler waere, den wir suchen.
  const backBtn = page.locator('[data-testid="settings-back"]');
  record("Settings: Zurück-Knopf vorhanden", (await backBtn.count()) > 0);
  if ((await backBtn.count()) > 0) {
    await backBtn.first().click();
    const zurueck = await waitFor(() => !page.url().includes("/settings"), 8000).then(() => true).catch(() => false);
    record("Settings: Zurück-Knopf führt zurück", zurueck, page.url());
    await page.locator('[data-testid="header-settings"]').first().click();
    await waitFor(() => page.url().includes("/settings"), 15000);
    await page.waitForTimeout(800);
  }

  // Crypto-Block sichtbar machen und fotografieren (liegt unter der
  // Profilkarte; ohne Scroll zeigt der Screenshot nur den Anfang).
  try {
    const cryptoTitle = page.getByText("Datenverschlüsselung", { exact: true }).first();
    await cryptoTitle.scrollIntoViewIfNeeded({ timeout: 8000 });
    await page.waitForTimeout(600);
    await snap(page, "08b-settings-crypto");
  } catch (e) {
    console.log("Hinweis: Crypto-Block nicht zum Scrollen gefunden:", String(e.message).slice(0, 80));
  }

  // Details aufklappen
  try {
    const detailsBtn = page.getByText("Technische Details", { exact: true }).first();
    await detailsBtn.click();
    await page.waitForTimeout(500);
    await snap(page, "09-crypto-details");
    const detailsText = await page.evaluate(() => document.body.innerText);
    record("Settings: Technische Details aufklappbar", detailsText.includes("libsodium") || detailsText.includes("Argon2id") || detailsText.includes("crypto_box"));
  } catch (e) {
    record("Settings: Technische Details aufklappbar", false, String(e.message).slice(0, 80));
  }
  await assertSettingsScrollEnd(page, "mobile");

  // 9) Rollen-Verwaltung (Owner hat roles.manage)
  try {
    const rollenBtn = page.getByText("Rollen", { exact: true }).first();
    await rollenBtn.scrollIntoViewIfNeeded();
    await rollenBtn.click();
    await page.waitForTimeout(1500);
    await snap(page, "10-roles");
    const rolesText = await page.evaluate(() => document.body.innerText);
    record("Rollen-Screen: Titel sichtbar", rolesText.includes("Rollen verwalten") || rolesText.includes("Rollen"));
    record("Rollen-Screen: Eigentümer-Rolle sichtbar", rolesText.includes("Eigentümer"));
    record("Rollen-Screen: Owner EN-Variante nicht nötig (DE)", !rolesText.includes("Owner") || rolesText.includes("Eigentümer"));
    assertNoUnimplemented(page, "roles");

    // Erste Rolle aufklappen → gruppierte Berechtigungen in Klartext.
    // Die klickbare Karte traegt den Namen im accessibilityLabel; der
    // sichtbare Text allein ist kein stabiles Klickziel.
    const ersteRolle = page.getByLabel(/Eigentümer/).first();
    await ersteRolle.click({ timeout: 15000 });
    await page.waitForTimeout(1200);
    await snap(page, "11-roles-expanded");
    const expandedText = await page.evaluate(() => document.body.innerText);
    record("Rollen-Screen: Gruppen in Klartext (z.B. Nutzerkonten)", expandedText.includes("Nutzerkonten") || expandedText.includes("Nachrichten"));
    record("Rollen-Screen: keine technischen Keys als Haupttext", !/can_edit_news/.test(expandedText) && !expandedText.includes("users.read_all"));
  } catch (e) {
    record("Rollen-Screen geöffnet", false, String(e.message).slice(0, 100));
  }

  // /settings frisch geladen: Im Web ueberlebt die Sitzung keinen Full-Reload,
  // also greift der Auth-Gate. Geprueft wird deshalb, was hier wahr ist — kein
  // Sackgassen-Screen ohne Ausweg. Der canGoBack-Zweig im Screen selbst gilt
  // dem nativen Deep-Link und ist mit diesem Web-Harness nicht erreichbar.
  await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const gateUrl = page.url();
  record(
    "Settings: Direktaufruf ohne Sitzung endet nicht in einer Sackgasse",
    ["/login", "/schul-id", "/start", "/entsperren"].some((r) => gateUrl.includes(r)),
    gateUrl,
  );

  record("[mobile] Keine Console-/Page-Fehler", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
  await context.close();
  return consoleErrors;
}

async function runDesktopCheck(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const consoleErrors = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/status of 401/.test(m.text())) return;
    consoleErrors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.waitForTimeout(2000);
  await snap(page, "20-desktop-start");
  const text = await page.evaluate(() => document.body.innerText);
  record("[desktop] Kein Schulname auf Einstieg", !text.includes("Gymnasium Blankenese"));
  assertNoUnimplemented(page, "desktop");
  record("[desktop] Keine Console-/Page-Fehler", consoleErrors.length === 0, consoleErrors.slice(0, 5).join(" | "));
  await context.close();
  return consoleErrors;
}

async function main() {
  if (fs.existsSync(MAIL_LOG)) fs.rmSync(MAIL_LOG);
  // Headless: Der Argon2id-Proof ist schnell; ein sichtbares Fenster
  // wuerde den Nutzer nur stoeren (kein Unterschied in der Geschwindigkeit).
  const browser = await chromium.launch({ headless: true });
  try {
    const mobileErrors = await runMobileFlow(browser);
    const desktopErrors = await runDesktopCheck(browser);
    const allErrors = [...mobileErrors, ...desktopErrors];
    const unimplemented = results.filter((r) => r.name.includes("Unimplemented") && !r.ok);
    const failed = results.filter((r) => !r.ok);
    console.log("\n=== ERGEBNIS ===");
    console.log(`Gesamt: ${results.length}, PASS: ${results.length - failed.length}, FAIL: ${failed.length}`);
    if (allErrors.length) console.log("Console/Page-Fehler:", allErrors.slice(0, 10).join("\n  "));
    if (failed.length) {
      console.log("Fehlgeschlagen:");
      for (const f of failed) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ""}`);
    }
    process.exitCode = failed.length > 0 || unimplemented.length > 0 ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
