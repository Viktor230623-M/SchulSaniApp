const fs = require("node:fs");
const path = require("node:path");

const [sourcePath, targetPath, distPath, backendPort, landingPath] = process.argv.slice(2);
if (!sourcePath || !targetPath || !distPath || !backendPort || !landingPath) {
  throw new Error("Usage: merge-nginx-security.js <source> <target> <dist> <backend-port> <landing-path>");
}

function render(text) {
  return text
    .replaceAll("<DIST_PATH>", distPath)
    .replaceAll("<BACKEND_PORT>", backendPort)
    .replaceAll("<LANDING_PATH>", landingPath);
}

function blocks(text) {
  const results = [];
  const lines = text.split("\n");
  let offset = 0;
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith("location ")) {
      const open = text.indexOf("{", offset + line.indexOf(trimmed));
      if (open >= 0) {
        let depth = 0;
        let quote = null;
        let comment = false;
        let escaped = false;
        let end = -1;
        for (let index = open; index < text.length; index++) {
          const char = text[index];
          if (comment) { if (char === "\n") comment = false; continue; }
          if (quote) {
            if (escaped) escaped = false;
            else if (char === "\\") escaped = true;
            else if (char === quote) quote = null;
            continue;
          }
          if (char === "#") { comment = true; continue; }
          if (char === "'" || char === '"') { quote = char; continue; }
          if (char === "{") depth++;
          if (char === "}" && --depth === 0) { end = index; break; }
        }
        if (end < 0) throw new Error(`Unclosed nginx block: ${trimmed}`);
        results.push({ header: trimmed.slice(0, trimmed.indexOf("{" )).trim(), start: offset, open, end, body: text.slice(open + 1, end) });
      }
    }
    offset += line.length + 1;
  }
  return results;
}

const source = render(fs.readFileSync(sourcePath, "utf8"));
let target = fs.readFileSync(targetPath, "utf8");
const releasesSegment = `${path.sep}dist-releases${path.sep}`;
const releasesIndex = distPath.lastIndexOf(releasesSegment);
if (releasesIndex >= 0) {
  const appDirectory = distPath.slice(0, releasesIndex);
  const releasePrefix = `${appDirectory}${releasesSegment}`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  target = target.replace(new RegExp(`${releasePrefix}\\d{14}-\\d+(?=[/;\\s"'])`, "g"), distPath);
  const previousDistPath = `${appDirectory}${path.sep}dist`;
  const escapedPreviousDistPath = previousDistPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  target = target.replace(new RegExp(`${escapedPreviousDistPath}(?=[/;\\s"'])`, "g"), distPath);
}
const sourceBlocks = blocks(source);
const targetApi = blocks(target).find((block) => block.header === "location /api/");
const existingApiUpstream = targetApi?.body.split("\n").map((line) => line.trim()).find((line) => line.startsWith("proxy_pass "));
const managed = [
  "location = /email-bestaetigen",
  "location = /passwort-zuruecksetzen",
  "location = /schul-code",
  "location ^~ /api/auth/",
];

for (const prefix of managed) {
  const incoming = sourceBlocks.find((block) => block.header === prefix);
  if (!incoming) throw new Error(`Managed source location is missing: ${prefix}`);
  const existing = blocks(target).find((block) => block.header === prefix);
  if (!existing) {
    let incomingText = source.slice(incoming.start, incoming.end + 1);
    if (prefix === "location ^~ /api/auth/" && existingApiUpstream) {
      incomingText = incomingText.replace(/^\s*proxy_pass\s+[^;]+;/m, `    ${existingApiUpstream}`);
    }
    target = `${target.trimEnd()}\n\n${incomingText}\n`;
    continue;
  }
  const required = incoming.body.split("\n").map((line) => line.trim()).filter((line) =>
    line.startsWith("access_log off;")
    || line.startsWith("add_header ")
    || line.startsWith("include ")
    || line.startsWith("alias ")
    || line.startsWith("default_type ")
    || (prefix === "location ^~ /api/auth/" && line.startsWith("proxy_pass "))
  );
  if (prefix === "location ^~ /api/auth/" && existingApiUpstream) {
    const proxyIndex = required.findIndex((line) => line.startsWith("proxy_pass "));
    if (proxyIndex >= 0) required[proxyIndex] = existingApiUpstream;
  }
  let bodyLines = existing.body.split("\n");
  if (prefix !== "location ^~ /api/auth/") {
    bodyLines = bodyLines.filter((line) => !/^\s*(?:try_files|rewrite|return|root|proxy_pass|fastcgi_pass|uwsgi_pass|grpc_pass)\b/.test(line));
  }
  for (const directive of required) {
    const name = directive.slice(0, directive.indexOf(" "));
    const key = name === "add_header" ? directive.split(/\s+/)[1]
      : name === "include" ? "include .*csp-headers\.conf"
      : name;
    const matcher = name === "add_header"
      ? (line) => line.trim().startsWith(`add_header ${key} `)
      : name === "include"
        ? (line) => line.trim().startsWith("include ") && line.includes("csp-headers.conf")
        : (line) => line.trim().startsWith(`${key} `);
    const index = bodyLines.findIndex(matcher);
    if (index >= 0) bodyLines[index] = `    ${directive}`;
    else bodyLines.push(`    ${directive}`);
  }
  const rebuilt = target.slice(existing.start, existing.open + 1) + bodyLines.join("\n") + target.slice(existing.end, existing.end + 1);
  target = target.slice(0, existing.start) + rebuilt + target.slice(existing.end + 1);
}

const rootSource = sourceBlocks.find((block) => block.header === "location /");
const rootTarget = blocks(target).find((block) => block.header === "location /");
if (rootTarget) {
  const securityLines = rootSource.body
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("add_header ") || line.includes("csp-headers.conf"));
  const additions = securityLines.filter((line) => {
    const headerName = line.match(/^add_header\s+([^\s]+)/)?.[1];
    if (headerName) return !rootTarget.body.match(new RegExp(`add_header\\s+${headerName}\\s`));
    return !rootTarget.body.includes("csp-headers.conf");
  });
  if (additions.length) {
    target = target.slice(0, rootTarget.end) + `\n    ${additions.join("\n    ")}\n` + target.slice(rootTarget.end);
  }
} else if (!target.includes("canonical-site.conf")) {
  throw new Error("Managed SPA location is missing; refusing to guess where to add CSP headers");
}

const temporaryPath = `${targetPath}.new`;
fs.writeFileSync(temporaryPath, target, { mode: fs.statSync(targetPath).mode });
fs.renameSync(temporaryPath, targetPath);
