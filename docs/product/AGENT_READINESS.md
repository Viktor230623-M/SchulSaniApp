# SchulSaniApp Agent Readiness

Status: deployed to production on 2026-11-14. Production HTTPS checks passed after deployment.
The public site is installed at `/opt/schulsani/public-site`; legal pages remain in
`/opt/schulsani/landing-site`. No new score is claimed until production is rescanned.

## Baseline

Is Agentic scan of `https://schulsaniapp.com`: **55 / 100** (public website about 43 %, API 100 %,
crawler access passed).

Reported primary gaps:

1. Homepage content not available without JavaScript.
2. 404 responses not agent-friendly.
3. No Markdown content negotiation on the homepage.
4. Not enough JSON-LD structured data on the homepage.
5. Trust-anchor pages `/about`, `/contact`, `/privacy` missing or insufficient.

Measured on 2026-10-08 with read-only `curl` against production:

| Request | Status | Content-Type | Notes |
|---|---|---|---|
| `GET /` (any Accept) | 200 | `text/html` | Expo app shell. 14 characters of visible text ("SchulSaniApp"), `<meta name="robots" content="noindex, nofollow">`, no JSON-LD, no `Vary` |
| `GET /` `Accept: text/markdown` | 200 | `text/html` | same app shell |
| `GET /__agent-readiness-test-not-found` | **200** | `text/html` | app shell, for every unknown path (`try_files … /index.html`) |
| `GET /about`, `/contact`, `/privacy` | **200** | `text/html` | app shell, so these pages did not really exist |
| `GET /robots.txt` | 200 | `text/plain` | all crawlers allowed except `/api/`, `/admin/`; AI crawlers allowed by name |
| `GET /sitemap.xml` | 200 | `text/xml` | only `/login` and `/registrieren`, both of which are `noindex` |
| `GET /llms.txt` | 200 | `text/plain` (no charset) | existed. It claimed hosting in Frankfurt, "kostenlos" and `support@mail.schulsaniapp.com` (see below) |
| `GET /datenschutz.html`, `/impressum.html` | 200 | `text/html` | static legal pages from `landing-site/` |

How the site is served: production runs on the host behind the SSH alias `netcup`. nginx serves the Expo
static web export (`artifacts/paramedic-app/dist`, `web.output: "static"`, one HTML file per route).
`/etc/nginx/schulsani/locations.conf` is the rendered `ops/install/nginx-locations.conf` plus host extras.
There is no Vercel and no Next.js. The marketing page lives on `demo.schulsaniapp.com` and is not in git
(`landing-site/*` is ignored except the legal pages).

## Changes

| Area | Files |
|---|---|
| Public pages (one source, HTML and Markdown output) | `public-site/content.mjs`, `public-site/build.mjs`, `public-site/out/*` (checked in) |
| nginx for the main domain | `public-site/nginx/canonical-site.conf`, `public-site/nginx/security-headers.conf` |
| Discovery files | `artifacts/paramedic-app/public/llms.txt`, `artifacts/paramedic-app/public/sitemap.xml` |
| Tests | `public-site/test/site.test.mjs` (content), `public-site/test/http.test.mjs` + `public-site/test/local-nginx.mjs` (HTTP against a throwaway nginx) |
| Gate | `scripts/verify.sh` runs all of these. The HTTP part is skipped with a message when nginx is not installed |

The app shell and security headers were also hardened. Self-hosted school installs do not get the product
homepage, but the standalone legal page responses now carry the security headers as well.

### Why `/` is now a static page, with a cookie exception

Before this change `/` was the app's entry route, and every unknown URL got the same app shell. A
crawler could not see any content there, and a real 404 was not possible. Now nginx serves `/` as a
static page from `public-site/out/`. App routes still work because the Expo export already writes one
HTML file per route (`login.html`, `missions/index.html`, `report/[id].html`).

One exception: after an OAuth login the backend redirects to `/` (`artifacts/api-server/src/routes/auth.ts`,
`res.redirect(config.allowedOrigins[0])`). Signed-in users opening `schulsaniapp.com` should also land in
the app. So when a request carries the `sani-session` cookie, nginx serves the app shell for `/` instead
of the public page. Crawlers and anonymous visitors get the same public page, so this is not cloaking.
`Vary: Accept, Cookie` and `Cache-Control: no-cache` stop caches from mixing up the two.

## Raw HTML

`public-site/out/index.html` has no JavaScript at all. Its content:

- one `<h1>`, then only `<h2>` sections (what the app does, the problem, features, users and roles, privacy
  and security, how a school starts, technology, contact). About 4,000 characters of visible text.
- landmarks: skip link, `<header>` with `<nav aria-label="Hauptnavigation">`, one `<main>`, `<footer>` with
  a second labelled `<nav>`. `aria-current="page"` marks the active page.
- link colour `#15803D` on white, at least 4.5:1 contrast. The legal pages now use the same colour for links
  and the eyebrow label (was `#16A34A`, 3.3:1) and `#6B7280` for footer text (was `#9CA3AF`, 2.5:1);
  `site.test.mjs` computes the contrast. The legal pages have no dark mode (white background in both schemes). There is a dark-mode variant. The layout has no horizontal scroll at
  375 px; checked in a browser.

Every statement is taken from the product docs, the published privacy policy or the imprint. Left out on
purpose: prices, hosting location, retention and deletion periods, certifications, customers and user
numbers.

## Markdown Negotiation

`/`, `/about` and `/contact` return `text/markdown; charset=utf-8` when the `Accept` header asks for
`text/markdown`. Without that header they return HTML from the same URL. The Markdown files are internal
nginx targets (`/__site/*.md`); they have no URL of their own. Links inside the Markdown are absolute.

Rule (`canonical-site.conf`): Markdown when `Accept` contains `text/markdown` and does not give it `q=0`.
nginx compares no other q-values. So `text/html, text/markdown;q=0.5` returns Markdown. Browsers never send
`text/markdown`, so only clients that ask for Markdown get it.

`/privacy` stays HTML-only. A Markdown version would mean rewriting a legal text, which is out of scope.

## 404 Behavior

- An unknown path returns **404**, never 200 and never a redirect. Paths covered: anything that is not a
  file, not `<route>.html` and not `<route>/index.html`, plus missing assets and the export by-products
  `/_sitemap`, `/+not-found` and `/(tabs)/…`.
- HTML clients get `public-site/out/404.html` (`noindex`, links to start, about, contact, privacy, login,
  sitemap, llms.txt).
- `Accept: text/markdown` gets `404.md` with the same links as absolute URLs. Both send `Vary: Accept`.
- `/api/…` keeps the backend's JSON errors (no `proxy_intercept_errors`).
- `/report/<id>` (the app's only dynamic route) is served by `report/[id].html`.
- Side effect: the old directory redirect (`/missions` → 301 `/missions/`) is gone; `/missions` now
  returns 200 directly.

## Structured Data

The home page carries one JSON-LD block with two nodes:

- `WebSite` (`@id https://schulsaniapp.com/#website`, `inLanguage: de`)
- `WebApplication` (`@id …/#app`): `name`, `url`, `description`, `applicationCategory: EducationalApplication`
  (matches the App Store category in `docs/STORE_LISTING.md`), `operatingSystem: Web browser`,
  `browserRequirements` (from the compatibility check in `app/+html.tsx`), `inLanguage`, `audience`,
  `featureList`, `isPartOf`.

Left out on purpose:

- `offers`, `aggregateRating`, `review`, `award`, `sameAs`: none of these are public or verified. This means
  Google will not show a software rich result (it needs `offers` plus ratings or reviews). The markup is
  still valid schema.org and machine-readable.
- `Organization`: the provider is a private person ("bis Gewerbegründung", see `landing-site/impressum.html`
  and `scripts/check_identity_consistency.mjs`). There is no company that could be named. Once a business
  is registered, add `Organization` with `name`, `url`, `logo` and `contactPoint`, and link it via
  `provider`.

Checks: the test parses the JSON and asserts the required fields and the absence of the fields above.
Validation in Google's Rich Results Test or the schema.org validator needs a public URL, so it has to
happen after deployment.

## Trust Pages

| Path | Content | Source of truth |
|---|---|---|
| `/about` | What the app is, why it exists, who it is for, principles, who is behind it (links to the imprint) | `public-site/content.mjs` |
| `/contact` | Support `support@schulsaniapp.com`, school requests `team@schulsaniapp.com`, privacy requests via the privacy policy, imprint | Addresses from `landing-site/impressum.html` and `LICENSE_EMAIL` in `constants/appConfig.ts`. The phone number and home address are not repeated; the imprint has them |
| `/privacy` | **The existing `landing-site/datenschutz.html` byte for byte** (nginx `alias`), with `Link: <…/datenschutz.html>; rel="canonical"` | unchanged legal text |

Legal blocker (not resolved here, see `V2_RELEASE_READINESS.md`): BLOCKER-1 is the sign-off of the
retention and deletion wording in `datenschutz.html` §7 and `konto-loeschen.html`. HIGH-1 is the hosting
location: the privacy policy says Frankfurt, the DSFA says Netcup, Vienna. `/privacy` shows whatever
`datenschutz.html` is deployed. The new pages make no claims about either topic.

## llms.txt

Rewritten in the llmstxt.org format: H1, summary block, short context, then link sections for product,
legal and trust, and the app. Removed from the old version:

- "Hosting in der EU (Frankfurt am Main)": contested (HIGH-1).
- "Kostenlos nutzbar": contradicts the price list in `docs/demo/ablauf-20min.md`. Prices are not public.
- "DSGVO-konform": a legal claim. Replaced by the verifiable facts (school is the controller, data
  processing agreement under Art. 28).
- `support@mail.schulsaniapp.com`: the imprint names `support@schulsaniapp.com`.

## Sitemap / Robots

- `sitemap.xml` now lists `/`, `/about`, `/contact`, `/datenschutz.html` and `/impressum.html`, all
  absolute. `/login` and `/registrieren` were removed (they are `noindex`). `/privacy` is not listed
  because its canonical URL is `/datenschutz.html`. `konto-loeschen.html` is not listed while BLOCKER-1 is
  open. Validated with `xmllint --noout`.
- `robots.txt` is unchanged. All crawlers are allowed, AI crawlers are named, `/api/` and `/admin/` are
  disallowed. robots.txt is not access control; the app and API do their own authorization.
- nginx now sends `charset=utf-8` for `llms.txt`, `robots.txt` and `sitemap.xml`. Before, the umlauts in
  llms.txt came without a declared charset.

## Metadata

Every public page has `<html lang="de">`, a `<title>`, a description, `og:type`, `og:site_name`,
`og:locale`, `og:title`, `og:description`, an absolute `og:image` (`/icons/icon-512.png`, the only image
in the export) and `twitter:card=summary`. Pages with a canonical URL also get `canonical` and `og:url`;
the 404 page gets `noindex` instead. The home page additionally has
`<meta name="is-agentic-site-type" content="app">`. The app shell keeps `noindex, nofollow` on purpose.

## Verification

Automated (all green on 2026-10-08):

```bash
node public-site/build.mjs --check
```

```bash
node --test public-site/test/site.test.mjs
```

```bash
node public-site/test/local-nginx.mjs
```

The first two check content and discovery files (15 tests). The third starts a throwaway nginx with
`ops/install/nginx-locations.conf` plus `canonical-site.conf`, the same combination as on the server,
and runs the 12 HTTP tests. With `--dist <path>` it uses a real web export; it passed with the V2 export.

curl against the local nginx with the real V2 export (`local-nginx.mjs --dist … --serve`):

| Request | Status | Content-Type | Vary |
|---|---|---|---|
| `/` `Accept: text/html` | 200 | `text/html; charset=utf-8` | `Accept, Cookie` |
| `/` `Accept: text/markdown` | 200 | `text/markdown; charset=utf-8` | `Accept, Cookie` |
| `/this-page-definitely-does-not-exist` `Accept: text/html` | **404** | `text/html; charset=utf-8` | `Accept, Cookie` |
| `/this-page-definitely-does-not-exist` `Accept: text/markdown` | **404** | `text/markdown; charset=utf-8` | `Accept, Cookie` |
| `/about`, `/contact` | 200 | `text/html; charset=utf-8` | `Accept, Cookie` |
| `/privacy` | 200 | `text/html; charset=utf-8` | — (`Link: rel="canonical"`) |
| `/llms.txt`, `/robots.txt` | 200 | `text/plain; charset=utf-8` | — |
| `/sitemap.xml` | 200 | `text/xml; charset=utf-8` | — |
| `/login`, `/missions`, `/admin/members`, `/report/<id>` | 200 | `text/html` | — |

All site responses also carry HSTS, `X-Content-Type-Options: nosniff` and `Referrer-Policy`.

Browser check: the home page renders in light and dark mode and at 375 px. `/login` loads the real app.
`/` with a `sani-session` cookie loads the app, which runs its usual start redirect.

## Production Deployment

Production is the host behind `ssh netcup`. Paths below are the current ones on that host.

The 2026-11-14 release copied the built site and app export, the five legal pages, and the API build.
The API was restarted as the `sani-backend` PM2 process only. Its listener is bound to `127.0.0.1:3002`.
The separate review API was left untouched. The host firewall now defaults to drop and permits only
the configured SSH, web, mail, and proxy ports in `ops/netcup/schulsani-ingress.nft`; the persistent
systemd unit is `ops/netcup/schulsani-ingress-firewall.service`.

1. Copy `public-site/` to `/opt/schulsani/public-site/`, `landing-site/` to `/opt/schulsani/landing-site/`,
   and the changed `artifacts/paramedic-app/` source and public files into the app. Build the web export
   using its local `.env` values so `dist/` contains the new app shell and discovery files.
2. Render the snippets into `/etc/nginx/schulsani/`:
   ```bash
   sed -e 's#<DIST_PATH>#/opt/schulsani/artifacts/paramedic-app/dist#g' -e 's#<LANDING_PATH>#/opt/schulsani/landing-site#g' -e 's#<SITE_PATH>#/opt/schulsani/public-site/out#g' -e 's#<SITE_SOURCE_PATH>#/opt/schulsani/public-site#g' -e 's#<SNIPPET_DIR>#/etc/nginx/schulsani#g' /opt/schulsani/public-site/nginx/canonical-site.conf > /etc/nginx/schulsani/canonical-site.conf
   ```
   ```bash
   cp /opt/schulsani/public-site/nginx/security-headers.conf /etc/nginx/schulsani/security-headers.conf
   ```
3. Back up `/etc/nginx/schulsani/locations.conf`. Replace its block
   `location / { try_files $uri $uri/ /index.html; }` with `include /etc/nginx/schulsani/canonical-site.conf;`.
   Keep everything else, including the host extra `/freischalten/` for the sani-proxy. Include
   `security-headers.conf` at the main TLS server level, hide the seven upstream security headers in
   `/api/` with `proxy_hide_header` so nginx emits one canonical copy, and include the security snippet
   in the PAC location. Standalone legal page locations also need the snippet because their local
   `add_header` directives override inherited headers.
4. Run `nginx -t`, then `systemctl reload nginx`.
5. Run the curl checks from the Verification section against `https://schulsaniapp.com`.
   Rollback: restore the backed-up `locations.conf`, then `nginx -t && systemctl reload nginx`.

SPF and DMARC are managed at the DNS provider, not by nginx. Production currently publishes SPF for
the apex and the `send` subdomain. DMARC remains `p=none` with `rua=mailto:info@schulsaniapp.com`;
the DNS provider account was not available during this deployment. Confirm SPF, DKIM, and DMARC
alignment and mailbox monitoring before changing it to at least `p=quarantine`.

`demo.schulsaniapp.com` and `review.schulsaniapp.com` were not changed; they have their own location files.

## Remaining Issues

- **Release coupling:** production still runs pre-V2. This site describes the V2 flow in one sentence (teachers
  raise the alarm and see that someone is coming), so deploy it together with V2 (V3 release).
- **Legal (open):** BLOCKER-1 (retention and deletion wording). Hosting location is settled (Vienna).
- **Contact addresses — resolved:** one model. `support@schulsaniapp.com` for help and data-protection requests
  (as the imprint and privacy policy §1 already said), `team@schulsaniapp.com` for school/licence requests
  (`LICENSE_EMAIL`). Privacy policy §8, the footers and the in-app privacy request (`impressum@`) used
  `info@`/`impressum@` and now say `support@`. The owner should confirm that `support@` is monitored and decide
  whether `info@` should forward there. Both legal pages are part of the BLOCKER-1 review anyway.
- **Static-asset security headers — resolved:** the asset location in `locations.conf` sets
  `add_header Cache-Control`, so nginx dropped the server-level HSTS, `nosniff` and Referrer-Policy there
  (measured on production: the JS bundle had none of them). `canonical-site.conf` now has its own asset
  location with the same caching plus `security-headers.conf`. It comes first, so on the main domain it wins
  and the old block in `locations.conf` no longer matches. No CSP is set at server level, so none is lost.
  Covered by `http.test.mjs`. Self-hosted installs (`ops/install`) have no server-level headers and are unchanged.
- **Privacy page `og:url`** still points to `demo.schulsaniapp.com` (legal file, left for the BLOCKER-1 review).
- **No English public pages.** `inLanguage` lists `de` and `en` for the app UI only.
- **Rich results:** no software rich result without public pricing and ratings (see Structured Data).
- **Markdown q-values:** see the limitation under Markdown Negotiation.

## Expected Rescan Improvements

Once deployed and rescanned, these five gaps should pass: raw HTML content, Markdown negotiation on `/`,
Markdown 404 with a real 404 status, JSON-LD on the home page, and substantive `/about`, `/contact`,
`/privacy`. Crawler access should stay as it is. A checker that wants Markdown on `/privacy`, or an
`Organization` node, will still flag those; both are explained above. No number is predicted until the
production rescan.
