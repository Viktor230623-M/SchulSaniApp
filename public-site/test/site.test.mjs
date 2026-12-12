// Inhaltspruefungen der oeffentlichen Seiten und Discovery-Dateien, ohne Server.
//
//   node --test public-site/test/site.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { renderAll } from "../build.mjs";

const repo = path.resolve(import.meta.dirname, "../..");
const out = (name) => fs.readFileSync(path.join(repo, "public-site/out", name), "utf8");
const publicFile = (name) => fs.readFileSync(path.join(repo, "artifacts/paramedic-app/public", name), "utf8");

function visibleText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headingLevels(html) {
  return [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
}

const meta = (html, attr, key) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];

test("out/ entspricht content.mjs", () => {
  for (const [name, content] of Object.entries(renderAll())) assert.equal(out(name), content, name);
});

test("Footer verlinkt die drei erreichbaren Vertrauensseiten", () => {
  for (const page of ["index", "about", "contact", "404"]) {
    const html = out(`${page}.html`);
    for (const [href, label] of [["/privacy", "Datenschutz"], ["/terms", "Nutzungsbedingungen"], ["/accessibility", "Barrierefreiheit"]]) {
      assert.match(html, new RegExp(`<a href="${href}">${label}</a>`), `${page}: ${href}`);
    }
  }
});

test("Rechtstexte haben Landmarks, Motion-Preference und die verlangten Inhalte", () => {
  const privacy = fs.readFileSync(path.join(repo, "landing-site/datenschutz.html"), "utf8");
  assert.match(privacy, /<header>/);
  assert.match(privacy, /<main\b/);
  assert.match(privacy, /<footer>/);
  assert.match(privacy, /id="cookies"/);
  assert.match(privacy, /keine Analyse- oder Werbe-Cookies/);
  for (const file of ["nutzungsbedingungen.html", "barrierefreiheit.html", "impressum.html", "konto-loeschen.html"]) {
    const html = fs.readFileSync(path.join(repo, "landing-site", file), "utf8");
    assert.match(html, /<header>/, file);
    assert.match(html, /<main\b/, file);
    assert.match(html, /<footer>/, file);
    assert.match(html, /aria-label="Hauptnavigation"/, file);
    assert.match(html, /prefers-reduced-motion:\s*reduce/, file);
    assert.match(html, /href="\/privacy"/, file);
    assert.match(html, /href="\/terms"/, file);
    assert.match(html, /href="\/accessibility"/, file);
  }
  const terms = fs.readFileSync(path.join(repo, "landing-site/nutzungsbedingungen.html"), "utf8");
  assert.match(terms, /Haftung/);
  assert.match(terms, /Streitbeilegung/);
  const accessibility = fs.readFileSync(path.join(repo, "landing-site/barrierefreiheit.html"), "utf8");
  assert.match(accessibility, /WCAG\) 2\.2/);
  assert.match(accessibility, /Bekannte Einschränkungen/);
  assert.match(accessibility, /mailto:support@schulsaniapp.com/);
});

for (const page of ["index", "about", "contact", "404"]) {
  test(`${page}.html: ein h1, keine uebersprungenen Ebenen, Landmarks`, () => {
    const html = out(`${page}.html`);
    const levels = headingLevels(html);
    assert.equal(levels.filter((l) => l === 1).length, 1);
    assert.equal(levels[0], 1);
    for (let i = 1; i < levels.length; i++) assert.ok(levels[i] <= levels[i - 1] + 1, `h${levels[i - 1]} -> h${levels[i]}`);
    assert.match(html, /<html lang="de">/);
    assert.equal(html.match(/<main[\s>]/g)?.length, 1);
    assert.match(html, /<nav aria-label="Hauptnavigation">/);
    assert.match(html, /<footer>/);
    assert.doesNotMatch(html, /<script(?! type="application\/ld\+json")/, "keine ausfuehrbaren Scripts");
  });
}

for (const page of ["index", "about", "contact"]) {
  test(`${page}: genug Inhalt ohne JavaScript, Markdown-Fassung vorhanden`, () => {
    assert.ok(visibleText(out(`${page}.html`)).length >= 1000);
    const md = out(`${page}.md`);
    assert.match(md, /^# \S/);
    assert.ok(md.length >= 1000);
    assert.doesNotMatch(md, /\]\(\//, "Markdown-Links sind absolut");
  });
}

test("Startseite: Metadaten", () => {
  const html = out("index.html");
  assert.match(html, /<title>SchulSaniApp[^<]+<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/schulsaniapp\.com\/">/);
  assert.equal(meta(html, "name", "is-agentic-site-type"), "app");
  assert.ok(meta(html, "name", "description").length > 80);
  assert.equal(meta(html, "property", "og:url"), "https://schulsaniapp.com/");
  assert.match(meta(html, "property", "og:image"), /^https:\/\//);
  for (const key of ["og:title", "og:description", "og:type"]) assert.ok(meta(html, "property", key), key);
  assert.equal(meta(html, "name", "twitter:card"), "summary");
  assert.doesNotMatch(html, /noindex/);
});

test("Startseite: JSON-LD ist gueltiges JSON und erfindet nichts", () => {
  const blocks = [...out("index.html").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const nodes = JSON.parse(blocks[0][1]);
  const app = nodes.find((n) => n["@type"] === "WebApplication");
  assert.ok(app);
  assert.equal(app["@context"], "https://schema.org");
  assert.equal(app.url, "https://schulsaniapp.com/");
  for (const key of ["name", "description", "applicationCategory", "operatingSystem"]) assert.ok(app[key], key);
  const json = blocks[0][1];
  for (const invented of ["aggregateRating", "review", "offers", "award", "sameAs"]) {
    assert.ok(!json.includes(`"${invented}"`), invented);
  }
});

test("404-Seite: noindex und Wege zurueck", () => {
  const html = out("404.html");
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const link of ["/", "/sitemap.xml", "/llms.txt"]) assert.ok(html.includes(`href="${link}"`), link);
  const md = out("404.md");
  assert.match(md, /^# Seite nicht gefunden/);
  assert.match(md, /https:\/\/schulsaniapp\.com\/sitemap\.xml/);
});

test("Oeffentliche Seiten nennen keine ungeklaerten oder internen Angaben", () => {
  const all = Object.keys(renderAll()).map(out).join("\n") + publicFile("llms.txt");
  // Hosting-Standort, Preise und Loeschfristen sind in rechtlicher Klaerung.
  assert.doesNotMatch(all, /Frankfurt|Wien|Netcup|€|kostenlos|Speicherdauer/i);
  assert.doesNotMatch(all, /\/api\/|permission|\.permissions|tenant/i);
});

test("sitemap.xml: absolute kanonische, oeffentliche URLs", () => {
  const xml = publicFile("sitemap.xml");
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.equal(xml.match(/<url>/g).length, xml.match(/<\/url>/g).length);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const loc of locs) assert.match(loc, /^https:\/\/schulsaniapp\.com\//);
  for (const p of ["/", "/about", "/contact", "/datenschutz.html", "/impressum.html", "/terms", "/accessibility"]) {
    assert.ok(locs.includes(`https://schulsaniapp.com${p}`), p);
  }
  for (const loc of locs) assert.doesNotMatch(loc, /\/(login|registrieren|admin|api|settings)/);
});

test("robots.txt: Crawler erlaubt, Sitemap verlinkt", () => {
  const robots = publicFile("robots.txt");
  assert.match(robots, /^Sitemap: https:\/\/schulsaniapp\.com\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /^Disallow: \/\s*$/m);
  for (const agent of ["ChatGPT-User", "ClaudeBot", "GPTBot"]) assert.match(robots, new RegExp(`User-agent: ${agent}\\nAllow: /`));
});

test("llms.txt: Aufbau nach llmstxt.org", () => {
  const llms = publicFile("llms.txt");
  assert.match(llms, /^# SchulSaniApp\n\n> \S/);
  for (const p of ["/about", "/contact", "/privacy", "/impressum.html", "/login"]) {
    assert.ok(llms.includes(`https://schulsaniapp.com${p})`), p);
  }
});

// WCAG 2.2 AA 1.4.3: normaler Text braucht 4.5:1. Geprueft wird jede Farbe, die in
// den Rechtstexten auf Text liegt, gegen den hellsten und den dunkelsten
// Hintergrund, auf dem dieser Text vorkommt.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("Rechtstexte: Link- und Textfarben erfuellen WCAG AA", () => {
  for (const page of ["impressum.html", "datenschutz.html", "konto-loeschen.html"]) {
    const html = fs.readFileSync(path.join(repo, "landing-site", page), "utf8");
    const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
    const color = (selector) => css.match(new RegExp(`(?:^|\\n)\\s*${selector}\\s*\\{[^}]*?color:\\s*(#[0-9A-Fa-f]{6})`))?.[1];
    const backgrounds = ["#FFFFFF", ...[...css.matchAll(/\.box\s*\{[^}]*background:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1])];
    for (const [selector, fg, bgs] of [["a", color("a"), backgrounds], ["\\.eyebrow", color("\\.eyebrow"), ["#FFFFFF"]], ...(html.includes("<footer>") ? [["footer", color("footer"), ["#FFFFFF"]]] : [])]) {
      assert.ok(fg, `${page}: Farbe fuer ${selector} nicht gefunden`);
      for (const bg of bgs) {
        assert.ok(contrast(fg, bg) >= 4.5, `${page}: ${selector} ${fg} auf ${bg} = ${contrast(fg, bg).toFixed(2)}:1`);
      }
    }
  }
});

// Ein Kontaktmodell: support@ fuer Hilfe und Datenschutz (wie Impressum und
// Datenschutzerklaerung Abschnitt 1), team@ fuer Anfragen von Schulen/Lizenzen.
test("Oeffentliche Seiten nennen nur support@ und team@", () => {
  const files = [
    ...["impressum.html", "datenschutz.html", "konto-loeschen.html"].map((f) => path.join(repo, "landing-site", f)),
    ...fs.readdirSync(path.join(repo, "public-site/out")).map((f) => path.join(repo, "public-site/out", f)),
    path.join(repo, "artifacts/paramedic-app/public/llms.txt"),
    path.join(repo, "artifacts/paramedic-app/app/privacy-request.tsx"),
  ];
  for (const file of files) {
    for (const [address] of fs.readFileSync(file, "utf8").matchAll(/[a-z0-9._-]+@[a-z0-9.-]*schulsaniapp\.[a-z]+/gi)) {
      assert.ok(["support@schulsaniapp.com", "team@schulsaniapp.com"].includes(address), `${path.relative(repo, file)}: ${address}`);
    }
  }
});
