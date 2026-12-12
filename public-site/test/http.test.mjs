// HTTP-Verhalten der Hauptdomain: Content-Negotiation, echte 404, Vertrauensseiten.
// Laeuft gegen SITE_URL, normalerweise ueber public-site/test/local-nginx.mjs.
// Ohne SITE_URL werden die Tests uebersprungen.
import assert from "node:assert/strict";
import { test } from "node:test";

const base = process.env.SITE_URL;
const skip = base ? false : "SITE_URL nicht gesetzt";

const get = (path, headers = {}) => fetch(`${base}${path}`, { headers, redirect: "manual" });
const MD = { Accept: "text/markdown" };
const HTML = { Accept: "text/html" };

function assertSecurityHeaders(res) {
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("strict-transport-security") ?? "", /max-age=31536000; includeSubDomains/i);
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.match(res.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
}

test("/ liefert HTML mit Inhalt fuer Browser", { skip }, async () => {
  const res = await get("/", HTML);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html; charset=utf-8/);
  assert.match(res.headers.get("vary"), /Accept/);
  assertSecurityHeaders(res);
  const body = await res.text();
  assert.match(body, /<h1>SchulSaniApp/);
  assert.match(body, /application\/ld\+json/);
});

test("Homepage Footer Link oeffnet die Datenschutzerklaerung ohne 404", { skip }, async () => {
  const home = await get("/", HTML);
  assert.equal(home.status, 200);
  const html = await home.text();
  const footer = html.match(/<footer>[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer, "Footer vorhanden");
  const privacyHref = footer.match(/<a href="([^"]+)"[^>]*>Datenschutz(?:erklärung)?<\/a>/)?.[1];
  assert.ok(privacyHref, "Datenschutzlink im Footer vorhanden");
  const policy = await get(privacyHref, HTML);
  assert.equal(policy.status, 200, privacyHref);
  assert.match(await policy.text(), /<title>Datenschutzerklärung/);
});

test("/ ohne Accept-Header liefert HTML", { skip }, async () => {
  const res = await get("/");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
});

test("/ liefert Markdown bei Accept: text/markdown", { skip }, async () => {
  for (const accept of ["text/markdown", "text/markdown, text/html;q=0.9", "text/html;q=0.5, text/markdown"]) {
    const res = await get("/", { Accept: accept });
    assert.equal(res.status, 200, accept);
    assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8", accept);
    assert.match(res.headers.get("vary"), /Accept/);
    assert.match(await res.text(), /^# SchulSaniApp/);
  }
});

test("text/markdown;q=0 wird nicht als Markdown-Wunsch gelesen", { skip }, async () => {
  const res = await get("/", { Accept: "text/html, text/markdown;q=0" });
  assert.match(res.headers.get("content-type"), /^text\/html/);
});

test("/ mit Sitzungscookie liefert die App", { skip }, async () => {
  const res = await get("/", { ...HTML, Cookie: "theme=dark; sani-session=abc123" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("vary"), /Cookie/);
  assert.match(await res.text(), /noindex, nofollow/);
});

test("Unbekannte Pfade: echte 404 als HTML", { skip }, async () => {
  for (const path of ["/this-page-definitely-does-not-exist", "/fehlt/tief/verschachtelt", "/fehlt.png", "/_sitemap", "/(tabs)/missions"]) {
    const res = await get(path, HTML);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get("content-type"), /^text\/html/, path);
    assert.match(await res.text(), /Seite nicht gefunden/, path);
  }
});

test("Unbekannte Pfade: echte 404 als Markdown", { skip }, async () => {
  const res = await get("/this-page-definitely-does-not-exist", MD);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(res.headers.get("vary"), /Accept/);
  const body = await res.text();
  assert.match(body, /^# Seite nicht gefunden/);
  assert.match(body, /sitemap\.xml/);
});

test("App-Routen funktionieren weiter", { skip }, async () => {
  for (const path of ["/login", "/missions", "/admin/members", "/report/3f2a9c"]) {
    const res = await get(path, HTML);
    assert.equal(res.status, 200, path);
    assertSecurityHeaders(res);
  }
});

test("Ausgeschlossene App-Pfade behalten Sicherheitsheader auf 404", { skip }, async () => {
  for (const path of ["/_sitemap", "/+not-found", "/(tabs)/missions"]) {
    const res = await get(path, HTML);
    assert.equal(res.status, 404, path);
    assertSecurityHeaders(res);
  }
});

test("/about und /contact verhandeln HTML und Markdown", { skip }, async () => {
  for (const path of ["/about", "/contact"]) {
    const html = await get(path, HTML);
    assert.equal(html.status, 200, path);
    assert.match(await html.text(), /<h1>/);
    const md = await get(path, MD);
    assert.equal(md.headers.get("content-type"), "text/markdown; charset=utf-8", path);
    assert.match(await md.text(), /^# /);
  }
});

test("/privacy liefert die bestehende Datenschutzerklaerung", { skip }, async () => {
  const res = await get("/privacy");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  assert.match(res.headers.get("link"), /datenschutz\.html>; rel="canonical"/);
  assertSecurityHeaders(res);
  assert.match(await res.text(), /<title>Datenschutzerklärung/);
});

test("Standalone Rechtstexte tragen Sicherheitsheader", { skip }, async () => {
  for (const path of ["/impressum.html", "/datenschutz.html", "/konto-loeschen.html"]) {
    const res = await get(path, HTML);
    assert.equal(res.status, 200, path);
    assertSecurityHeaders(res);
  }
});

test("Der Datenschutzlink im Homepage Footer fuehrt zur Policy statt 404", { skip }, async () => {
  const home = await get("/", HTML);
  assert.equal(home.status, 200);
  const markup = await home.text();
  const footer = markup.match(/<footer>[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer, "Homepage Footer gefunden");
  const policyHref = footer.match(/<a href="([^"]+)"[^>]*>Datenschutz<\/a>/)?.[1];
  assert.equal(policyHref, "/privacy");
  const policy = await get(policyHref);
  assert.equal(policy.status, 200);
  assert.match(await policy.text(), /<title>Datenschutzerklärung/);
});

test("Footer Rechtstexte laden ueber ihre sprechenden URLs", { skip }, async () => {
  for (const [path, heading] of [["/terms", "Nutzungsbedingungen"], ["/accessibility", "Erklärung zur Barrierefreiheit"]]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type") ?? "", /^text\/html/, path);
    assert.match(await response.text(), new RegExp(`<h1>${heading}</h1>`), path);
  }
});

test("Discovery-Dateien", { skip }, async () => {
  for (const [path, type] of [["/llms.txt", /^text\/plain; charset=utf-8$/], ["/robots.txt", /^text\/plain; charset=utf-8$/], ["/sitemap.xml", /^text\/xml; charset=utf-8$/]]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type"), type, path);
  }
});

test("security.txt ist nach RFC 9116 erreichbar und traegt Header", { skip }, async () => {
  const res = await get("/.well-known/security.txt");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/plain/);
  assertSecurityHeaders(res);
  assert.match(await res.text(), /Contact: mailto:support@schulsaniapp\.com/);
});

test("Interne Pfade sind nicht direkt erreichbar", { skip }, async () => {
  for (const path of ["/__site/index.html", "/__site/app-shell", "/__site/not-found"]) {
    assert.equal((await get(path)).status, 404, path);
  }
});

// nginx erbt add_header nur, wenn eine Location selbst keines setzt. Die Asset-Location
// setzt Cache-Control und verlor deshalb HSTS, nosniff und Referrer-Policy.
test("Statische Assets behalten die Sicherheitsheader", { skip }, async () => {
  for (const path of ["/_expo/static/js/web/entry-0c48b0be.js", "/_expo/static/css/web-1a2b3c.css", "/favicon.ico", "/assets/icon.png", "/assets/logo.svg"]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assertSecurityHeaders(res);
    assert.match(res.headers.get("cache-control") ?? "", /immutable/, path);
  }
});

test("Fehlende Assets und 404-Seiten tragen die Sicherheitsheader", { skip }, async () => {
  for (const path of ["/fehlt.png", "/this-page-definitely-does-not-exist"]) {
    const res = await get(path, HTML);
    assert.equal(res.status, 404, path);
    assertSecurityHeaders(res);
  }
});
