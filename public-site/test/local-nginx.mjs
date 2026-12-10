#!/usr/bin/env node
// Startet ein Wegwerf-nginx mit der echten Konfiguration (ops/install/nginx-locations.conf
// + public-site/nginx/canonical-site.conf, so wie auf dem Server zusammengesetzt) und
// laesst http.test.mjs dagegen laufen.
//
//   node public-site/test/local-nginx.mjs                 Fixture-Export, Tests, Ende
//   node public-site/test/local-nginx.mjs --dist <pfad>   echter Web-Export statt Fixture
//   node public-site/test/local-nginx.mjs --serve         laufen lassen (fuer curl), Strg+C beendet
//
// Braucht ein nginx im PATH (oder NGINX=/pfad/zu/nginx).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "../..");
const nginx = process.env.NGINX ?? "nginx";
const args = process.argv.slice(2);
const distArg = args.includes("--dist") ? path.resolve(args[args.indexOf("--dist") + 1]) : null;
const serve = args.includes("--serve");

if (spawnSync(nginx, ["-v"]).error) {
  console.error(`nginx nicht gefunden (${nginx}). Installieren oder NGINX=/pfad setzen.`);
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "public-site-nginx-"));
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

// Minimaler Export mit derselben Dateistruktur wie `expo export --platform web`.
function fixtureDist() {
  const dist = path.join(tmp, "dist");
  const shell = '<!doctype html><html lang="de"><head><meta name="robots" content="noindex, nofollow"></head><body><div id="root"></div></body></html>';
  for (const file of ["index.html", "login.html", "missions/index.html", "admin/members.html", "report/[id].html", "_sitemap.html", "+not-found.html", "(tabs)/missions/index.html"]) {
    write(path.join(dist, file), shell);
  }
  for (const file of ["_expo/static/js/web/entry-0c48b0be.js", "_expo/static/css/web-1a2b3c.css", "favicon.ico", "assets/icon.png", "assets/logo.svg"]) {
    write(path.join(dist, file), "x");
  }
  write(path.join(dist, "csp-headers.conf"), "add_header Content-Security-Policy \"default-src 'self'; script-src 'self'\" always;\n");
  for (const file of ["robots.txt", "sitemap.xml", "llms.txt"]) {
    fs.copyFileSync(path.join(repo, "artifacts/paramedic-app/public", file), path.join(dist, file));
  }
  return dist;
}

const freePort = () =>
  new Promise((resolve) => {
    const srv = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const dist = distArg ?? fixtureDist();
const snippets = path.join(tmp, "snippets");
const port = await freePort();

const render = (text) =>
  text
    .replaceAll("<DIST_PATH>", dist)
    .replaceAll("<LANDING_PATH>", path.join(repo, "landing-site"))
    .replaceAll("<SITE_PATH>", path.join(repo, "public-site/out"))
    .replaceAll("<SNIPPET_DIR>", snippets)
    .replaceAll("<BACKEND_PORT>", "9");

for (const file of ["canonical-site.conf", "security-headers.conf"]) {
  write(path.join(snippets, file), render(fs.readFileSync(path.join(repo, "public-site/nginx", file), "utf8")));
}

// Genau der Eingriff aus der Deploy-Anleitung: SPA-Fallback raus, Include rein.
const spaFallback = /^location \/ \{[\s\S]*?^\}/m;
const installLocations = fs.readFileSync(path.join(repo, "ops/install/nginx-locations.conf"), "utf8");
if (!spaFallback.test(installLocations)) throw new Error("SPA-Fallback in ops/install/nginx-locations.conf nicht gefunden");
write(
  path.join(tmp, "locations.conf"),
  render(installLocations.replace(spaFallback, `include ${snippets}/canonical-site.conf;`)),
);

const mimeTypes = path.join(path.dirname(spawnSync(nginx, ["-V"], { encoding: "utf8" }).stderr.match(/--conf-path=(\S+)/)?.[1] ?? "/etc/nginx/nginx.conf"), "mime.types");
write(
  path.join(tmp, "nginx.conf"),
  `daemon off;
worker_processes 1;
pid ${tmp}/nginx.pid;
error_log ${tmp}/error.log;
events { worker_connections 64; }
http {
  include ${mimeTypes};
  default_type application/octet-stream;
  access_log off;
  client_body_temp_path ${tmp}/body;
  proxy_temp_path ${tmp}/proxy;
  fastcgi_temp_path ${tmp}/fastcgi;
  uwsgi_temp_path ${tmp}/uwsgi;
  scgi_temp_path ${tmp}/scgi;
  server {
    listen 127.0.0.1:${port};
    server_name localhost;
    include ${tmp}/locations.conf;
    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
  }
}
`,
);

const check = spawnSync(nginx, ["-t", "-p", tmp, "-c", path.join(tmp, "nginx.conf")], { encoding: "utf8" });
if (check.status !== 0) {
  console.error(check.stderr);
  process.exit(1);
}

const server = spawn(nginx, ["-p", tmp, "-c", path.join(tmp, "nginx.conf")], { stdio: "inherit" });
const stop = () => {
  server.kill("SIGQUIT");
  fs.rmSync(tmp, { recursive: true, force: true });
};
const url = `http://127.0.0.1:${port}`;
await new Promise((r) => setTimeout(r, 300));

if (serve) {
  console.log(`nginx laeuft auf ${url} (Export: ${dist}). Strg+C beendet.`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { stop(); process.exit(0); });
} else {
  const result = spawnSync(process.execPath, ["--test", path.join(repo, "public-site/test/http.test.mjs")], {
    stdio: "inherit",
    env: { ...process.env, SITE_URL: url },
  });
  stop();
  process.exit(result.status ?? 1);
}
