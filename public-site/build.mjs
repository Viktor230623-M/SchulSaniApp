#!/usr/bin/env node
// Erzeugt die oeffentlichen Seiten (HTML + Markdown) aus content.mjs nach out/.
// Die Ausgabe ist eingecheckt, damit nginx sie ohne Build-Schritt ausliefert.
//
//   node public-site/build.mjs           schreibt out/
//   node public-site/build.mjs --check   Exit 1, wenn out/ nicht zum Inhalt passt
import fs from "node:fs";
import path from "node:path";

import { CONTACT, FOOTER_LINKS, NAV, ORIGIN, PAGES, SITE_NAME, STRUCTURED_DATA } from "./content.mjs";

const OUT_DIR = path.join(import.meta.dirname, "out");
const OG_IMAGE = `${ORIGIN}/icons/icon-512.png`;

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inlineHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => `<a href="${href}">${label}</a>`);
}

// Agenten lesen das Markdown ohne Seitenkontext — relative Links werden absolut.
const inlineMarkdown = (text) =>
  text.replace(/\]\((\/[^)]*)\)/g, (_, href) => `](${ORIGIN}${href})`);

function sectionHtml(section) {
  const parts = [`<section>`, `<h2>${escapeHtml(section.h2)}</h2>`];
  for (const p of section.body ?? []) parts.push(`<p>${inlineHtml(p)}</p>`);
  if (section.list) parts.push(`<ul>${section.list.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</ul>`);
  if (section.steps) parts.push(`<ol>${section.steps.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</ol>`);
  for (const p of section.after ?? []) parts.push(`<p>${inlineHtml(p)}</p>`);
  parts.push(`</section>`);
  return parts.join("\n");
}

function sectionMarkdown(section) {
  const parts = [`## ${section.h2}`];
  for (const p of section.body ?? []) parts.push(inlineMarkdown(p));
  if (section.list) parts.push(section.list.map((i) => `- ${inlineMarkdown(i)}`).join("\n"));
  if (section.steps) parts.push(section.steps.map((i, n) => `${n + 1}. ${inlineMarkdown(i)}`).join("\n"));
  for (const p of section.after ?? []) parts.push(inlineMarkdown(p));
  return parts.join("\n\n");
}

function navHtml(currentPath) {
  return NAV.map(({ href, label }) => {
    const current = href === currentPath ? ' aria-current="page"' : "";
    return `<li><a href="${href}"${current}>${escapeHtml(label)}</a></li>`;
  }).join("");
}

const STYLE = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
html{scroll-behavior:smooth}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#111827;background:#fff;line-height:1.65}
a{color:#15803D}
a:focus-visible{outline:3px solid #15803D;outline-offset:2px;border-radius:2px}
.skip{position:absolute;left:-9999px}
.skip:focus{left:16px;top:16px;background:#fff;color:#111827;padding:8px 12px;z-index:10}
header{background:#0B0F0C;color:#fff}
.bar{max-width:820px;margin:0 auto;padding:16px;display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between}
.brand{color:#fff;font-weight:700;text-decoration:none;font-size:17px}
header ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 18px}
header a{color:#E4E4E7;text-decoration:none}
header a:hover,header a[aria-current]{color:#fff;text-decoration:underline}
header a:focus-visible{outline-color:#fff}
main{max-width:820px;margin:0 auto;padding:40px 16px 64px}
h1{font-size:clamp(28px,5vw,40px);line-height:1.2;margin:0 0 16px}
h2{font-size:22px;line-height:1.3;margin:40px 0 12px}
.lead{font-size:18px;color:#374151}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0 8px;padding:0;list-style:none}
.actions a{display:inline-block;padding:12px 20px;border-radius:8px;font-weight:600;text-decoration:none;border:2px solid #15803D}
.actions li:first-child a{background:#15803D;color:#fff}
li{margin:6px 0}
footer{border-top:1px solid #E5E7EB}
footer ul{max-width:820px;margin:0 auto;padding:24px 16px;list-style:none;display:flex;flex-wrap:wrap;gap:8px 20px;font-size:15px}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
@media (prefers-color-scheme:dark){
body{background:#0B0F0C;color:#E5E7EB}
.lead{color:#D1D5DB}
a{color:#4ADE80}
a:focus-visible{outline-color:#4ADE80}
.actions a{border-color:#4ADE80}
.actions li:first-child a{background:#4ADE80;color:#0B0F0C}
.skip:focus{background:#0B0F0C;color:#E5E7EB}
footer{border-color:#27272A}
}`;

function renderHtml(page) {
  const canonical = page.path ? `${ORIGIN}${page.path}` : null;
  const isHome = page.path === "/";
  const head = [
    `<meta charset="utf-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    canonical ? `<link rel="canonical" href="${canonical}">` : `<meta name="robots" content="noindex">`,
    isHome ? `<meta name="is-agentic-site-type" content="app">` : null,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:locale" content="de_DE">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    canonical ? `<meta property="og:url" content="${canonical}">` : null,
    `<meta property="og:image" content="${OG_IMAGE}">`,
    `<meta name="twitter:card" content="summary">`,
    `<meta name="theme-color" content="#22C55E">`,
    `<link rel="icon" href="/favicon.ico">`,
    `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`,
    `<style>${STYLE}</style>`,
    isHome
      ? `<script type="application/ld+json">${JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c")}</script>`
      : null,
  ].filter(Boolean);

  const actions = page.actions
    ? `<ul class="actions">${page.actions.map((a) => `<li><a href="${a.href}">${escapeHtml(a.label)}</a></li>`).join("")}</ul>`
    : "";

  return `<!doctype html>
<html lang="de">
<head>
${head.join("\n")}
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header>
<div class="bar">
<a class="brand" href="/">${SITE_NAME}</a>
<nav aria-label="Hauptnavigation"><ul>${navHtml(page.path)}<li><a href="/login">Anmelden</a></li></ul></nav>
</div>
</header>
<main id="inhalt">
<h1>${escapeHtml(page.h1)}</h1>
${page.lead.map((p) => `<p class="lead">${inlineHtml(p)}</p>`).join("\n")}
${actions}
${page.sections.map(sectionHtml).join("\n")}
</main>
<footer>
<nav aria-label="Rechtliches und Ressourcen"><ul>${FOOTER_LINKS.map((l) => `<li><a href="${l.href}">${escapeHtml(l.label)}</a></li>`).join("")}<li><a href="mailto:${CONTACT.support}">${CONTACT.support}</a></li></ul></nav>
</footer>
</body>
</html>
`;
}

function renderMarkdown(page) {
  const parts = [`# ${page.h1}`, ...page.lead.map(inlineMarkdown)];
  if (page.actions) {
    parts.push(page.actions.map((a) => `- [${a.label}](${ORIGIN}${a.href})`).join("\n"));
  }
  parts.push(...page.sections.map(sectionMarkdown));
  parts.push(
    "---",
    FOOTER_LINKS.map((l) => `[${l.label}](${ORIGIN}${l.href})`).join(" · "),
  );
  return `${parts.join("\n\n")}\n`;
}

export function renderAll() {
  const files = {};
  for (const page of PAGES) {
    files[`${page.slug}.html`] = renderHtml(page);
    files[`${page.slug}.md`] = renderMarkdown(page);
  }
  return files;
}

function main() {
  const files = renderAll();
  if (process.argv.includes("--check")) {
    const stale = Object.entries(files).filter(([name, content]) => {
      const file = path.join(OUT_DIR, name);
      return !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content;
    });
    const extra = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).filter((f) => !(f in files)) : [];
    if (stale.length || extra.length) {
      console.error(`public-site/out ist veraltet: ${[...stale.map(([n]) => n), ...extra].join(", ")}`);
      console.error("Neu erzeugen mit: node public-site/build.mjs");
      process.exit(1);
    }
    console.log(`public-site/out aktuell (${Object.keys(files).length} Dateien).`);
    return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(OUT_DIR, name), content);
  console.log(`public-site/out geschrieben (${Object.keys(files).length} Dateien).`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
