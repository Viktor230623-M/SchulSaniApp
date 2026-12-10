const fs = require("node:fs");
const path = require("node:path");

const [configPath, distPath] = process.argv.slice(2);
if (!configPath || !distPath) throw new Error("Usage: patch-canonical-csp.js <nginx-config> <dist-path>");

function findBlockEnd(text, openBrace) {
  let depth = 0;
  let quote = null;
  let comment = false;
  let escaped = false;
  for (let index = openBrace; index < text.length; index++) {
    const char = text[index];
    if (comment) {
      if (char === "\n") comment = false;
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "#") { comment = true; continue; }
    if (char === "'" || char === '"') { quote = char; continue; }
    if (char === "{") depth++;
    if (char === "}" && --depth === 0) return index;
  }
  throw new Error("Unclosed nginx location block");
}

function locationBlock(text, prefix) {
  const lineStart = text.split("\n").findIndex((line) => line.trimStart().startsWith(prefix));
  if (lineStart < 0) throw new Error(`Missing canonical app location: ${prefix}`);
  const start = text.split("\n").slice(0, lineStart).reduce((size, line) => size + line.length + 1, 0);
  const openBrace = text.indexOf("{", start);
  const end = findBlockEnd(text, openBrace);
  return { start, openBrace, end, body: text.slice(openBrace + 1, end) };
}

let content = fs.readFileSync(configPath, "utf8");
const releasesSegment = `${path.sep}dist-releases${path.sep}`;
const releasesIndex = distPath.lastIndexOf(releasesSegment);
if (releasesIndex >= 0) {
  const appDirectory = distPath.slice(0, releasesIndex);
  const releasePrefix = `${appDirectory}${releasesSegment}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  content = content.replace(new RegExp(`${releasePrefix}\\d{14}-\\d+(?=[/;\\s"'])`, "g"), distPath);
  const previousDistPath = `${appDirectory}${path.sep}dist`;
  const escapedPreviousDistPath = previousDistPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  content = content.replace(new RegExp(`${escapedPreviousDistPath}(?=[/;\\s"'])`, "g"), distPath);
}
const cspInclude = `include ${path.join(distPath, "csp-headers.conf")};`;
const locations = [
  { prefix: "location = /__site/app-shell", securityHeaders: false },
  { prefix: "location / {", securityHeaders: true },
  { prefix: "location ^~ /report/", securityHeaders: true },
];

const edits = locations.map(({ prefix, securityHeaders }) => {
  const block = locationBlock(content, prefix);
  const additions = [];
  if (!block.body.includes("csp-headers.conf")) additions.push(cspInclude);
  if (securityHeaders && !block.body.includes("security-headers.conf")) {
    additions.push("include /etc/nginx/schulsani/security-headers.conf;");
  }
  return additions.length ? { at: block.end, text: `\n    ${additions.join("\n    ")}\n` } : null;
}).filter(Boolean).sort((a, b) => b.at - a.at);

for (const edit of edits) content = content.slice(0, edit.at) + edit.text + content.slice(edit.at);
const temporaryPath = `${configPath}.new`;
fs.writeFileSync(temporaryPath, content, { mode: fs.statSync(configPath).mode });
fs.renameSync(temporaryPath, configPath);
