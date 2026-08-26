// Store-Screenshots: loggt sich auf der Review-Instanz ein und nimmt die 6
// Store-Motive (docs/STORE_LISTING.md) in iPhone-6.9"- und 6.5"-Groesse auf.
// Navigation innerhalb der SPA (Tab-Klicks) — ein Reload wuerde den
// Entschluesselungs-Zustand verlieren (Entsperr-Screen).
// Ausfuehren: node ops/e2e/take-store-shots.mjs
import { chromium } from "playwright";

const BASE = process.env.SHOT_BASE || "https://review.schulsaniapp.com";
const EMAIL = process.env.SHOT_EMAIL || "review@schulsaniapp.com";
const PASSWORD = process.env.SHOT_PASSWORD || "Review#2026!Sani";
const OUT = process.env.SHOT_OUT || "/tmp/schulsani-store-shots";
const SHOW = process.env.SHOT_SHOW === "1";

// Apple: 6.9" = 1320x2868 @3x, 6.5" = 1290x2796 @3x -> Viewport /3.
const SIZES = [
  { name: "6.9", width: 440, height: 956, dsf: 3 },
  { name: "6.5", width: 430, height: 932, dsf: 3 },
];

// Der Einstellungen-Knopf heisst in der Leiste "Mehr, Einstellungen".
async function tab(page, name) {
  await page.getByRole("button", { name, exact: true }).first().click();
  await page.waitForTimeout(3500);
}

async function main() {
  const browser = await chromium.launch({ headless: !SHOW });
  try {
    for (const size of SIZES) {
      const ctx = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        deviceScaleFactor: size.dsf,
        isMobile: true,
        hasTouch: true,
        locale: "de-DE",
      });
      const page = await ctx.newPage();

      // --- Login ---------------------------------------------------------
      await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      const providerBtn = page.getByRole("button", { name: /E-Mail/ }).first();
      await providerBtn.waitFor({ state: "visible", timeout: 30_000 });
      await providerBtn.click();
      const pwd = page.locator('input[type="password"]').first();
      await pwd.waitFor({ state: "visible", timeout: 15_000 });
      await page.locator("input").first().fill(EMAIL);
      await pwd.fill(PASSWORD);
      await page.getByRole("button", { name: /Mit E-Mail anmelden/ }).first().click();

      // Keypair-Erzeugung (Argon2id) + Navigation zum News-Tab dauern.
      await page.waitForTimeout(15_000);
      const inApp = await page
        .getByRole("button", { name: "Einsätze", exact: true })
        .first()
        .isVisible()
        .catch(() => false);
      if (!inApp) {
        console.error(`Login fehlgeschlagen (${size.name}"). URL:`, page.url());
        await page.screenshot({ path: `${OUT}/login-failed-${size.name}.png`, fullPage: false });
        await ctx.close();
        continue;
      }
      console.log(`Login OK (${size.name}"), URL:`, page.url());

      // --- Motive ----------------------------------------------------------
      // 1. Alarm-Übersicht (Missionen)
      await tab(page, "Einsätze");
      await page.screenshot({ path: `${OUT}/01-missionen-${size.name}.png`, fullPage: false });
      console.log("OK 01-missionen");

      // 2. Einsatzprotokoll-Formular: offene Mission annehmen -> Protokoll.
      const acceptBtn = page.getByRole("button", { name: /Annehmen/ }).first();
      if (await acceptBtn.isVisible().catch(() => false)) {
        await acceptBtn.click();
        await page.waitForTimeout(4000);
      }
      const docBtn = page.getByRole("button", { name: /Protokoll führen und abschließen/ }).first();
      if (await docBtn.isVisible().catch(() => false)) {
        await docBtn.click();
        await page.waitForTimeout(4000);
      }
      await page.screenshot({ path: `${OUT}/02-protokoll-${size.name}.png`, fullPage: false });
      console.log("OK 02-protokoll");

      // Zurueck zur Missions-Uebersicht (Browser-Back innerhalb der SPA).
      await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
      await page.waitForTimeout(2500);

      // 3. Dienstplan
      await tab(page, "Dienst");
      await page.screenshot({ path: `${OUT}/03-dienstplan-${size.name}.png`, fullPage: false });
      console.log("OK 03-dienstplan");

      // 4. Abwesenheiten — alle Antraege statt nur eigene (Reviewer hat keine).
      await tab(page, "Abwesenheiten");
      const alle = page.getByText(/Alle Anträge/).first();
      if (await alle.isVisible().catch(() => false)) {
        await alle.click();
        await page.waitForTimeout(2500);
      }
      await page.screenshot({ path: `${OUT}/04-abwesenheiten-${size.name}.png`, fullPage: false });
      console.log("OK 04-abwesenheiten");

      // 5. Benachrichtigungen
      await tab(page, "Meldungen");
      await page.screenshot({ path: `${OUT}/05-benachrichtigungen-${size.name}.png`, fullPage: false });
      console.log("OK 05-benachrichtigungen");

      // 6. Einstellungen
      await tab(page, "Mehr, Einstellungen");
      await page.screenshot({ path: `${OUT}/06-einstellungen-${size.name}.png`, fullPage: false });
      console.log("OK 06-einstellungen");

      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  console.log("Fertig. Screenshots in", OUT);
}

main().catch((err) => {
  console.error("FEHLER:", err.message);
  process.exit(1);
});
