const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const distPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(projectRoot, "dist");
const outputPath = path.join(distPath, "csp-headers.conf");

function hashInline(value) {
  return `'sha256-${crypto.createHash("sha256").update(value, "utf8").digest("base64")}'`;
}

function htmlFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(fullPath);
    return entry.isFile() && entry.name.endsWith(".html") ? [fullPath] : [];
  });
}

function main() {
  if (!fs.existsSync(path.join(distPath, "index.html"))) throw new Error(`Web export is missing: ${distPath}`);
  const scriptHashes = new Set();
  for (const file of htmlFiles(distPath)) {
    const html = fs.readFileSync(file, "utf8");
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (/(?:^|\s)src\s*=/i.test(match[1])) continue;
      if (match[2].trim()) scriptHashes.add(hashInline(match[2]));
    }
    if (/\son[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*javascript:/i.test(html)) {
      throw new Error(`HTML export contains inline event handlers or javascript URLs: ${path.relative(distPath, file)}`);
    }
  }
  if (scriptHashes.size === 0) throw new Error("Web export has no inline scripts to hash; refusing to emit an incomplete CSP");

  const scriptSources = ["'self'", ...[...scriptHashes].sort()].join(" ");
  const policy = [
    "default-src 'self'",
    `script-src ${scriptSources} 'wasm-unsafe-eval'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' https: wss:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

  fs.writeFileSync(outputPath, `add_header Content-Security-Policy "${policy}" always;\n`, { mode: 0o644 });
  console.log(`Generated CSP headers with ${scriptHashes.size} inline script hash(es).`);
}

main();
