# FitCalc

FitCalc is a small BMI and daily-calorie calculator with a meal-photo scan and food log. The browser handles the interface and keeps your calculator details and estimates on your device. A zero-dependency Node.js service keeps API keys off the client and calls Gemini, USDA FoodData Central, and Open Food Facts where configured.

## What the server does

`server.mjs` (with helpers in `src/`) is a single Node.js process using only built-in modules, including SQLite via `node:sqlite`. Endpoints:

- `GET /api/health`, `GET /api/ready` — liveness and readiness checks.
- `POST /api/meal-scan` — Gemini photo analysis plus nutrition candidate matching.
- `GET /api/food-search`, `POST /api/product-lookup` — nutrition search and barcode lookup.
- Auth endpoints under `/api/auth/` — register, login, logout, me, password, and account deletion.
- Account endpoints under `/api/account/` — export your server-side data.
- Sync endpoints — push and pull weigh-ins and meal logs for signed-in accounts.

API keys (`GEMINI_API_KEY`, `FDC_API_KEY`) stay in server environment variables and are never sent to the browser.

## Run locally

1. Install Node.js 24 or newer (the server uses the built-in `node:sqlite` module).
2. Copy `.env.example` to `.env` and add your own API keys.
3. Start the app:

   ```powershell
   npm run start
   ```

4. Open `http://127.0.0.1:4173`.

Node prints an `ExperimentalWarning` for `node:sqlite` on startup; that is expected and harmless. `GEMINI_API_KEY` enables meal photo analysis. `FDC_API_KEY` is optional and adds broader nutrition matches. Do not commit `.env` or paste API keys into frontend files.

## Accounts and sync

Accounts are optional. Signed out, FitCalc works locally only: calculator details, meal estimates, and logs stay in your browser. Creating an account only syncs weigh-ins and meal logs to the server; calculator inputs and estimates remain on the device. Deleting your account removes your server data.

Auth is email and password. Passwords are hashed with scrypt, sessions use an HttpOnly cookie, and no third-party auth service is involved. There is no email verification and no password reset flow yet, because the app has no email provider configured.

## Security

What the server does today:

- Passwords are hashed with scrypt (N=131072, r=8, p=1, 16-byte salt, 64-byte key). Signing in upgrades a hash that was stored with an older work factor.
- Sessions are random 32-byte tokens; only their SHA-256 hash is stored. The cookie is `HttpOnly` and `SameSite=Lax`, and adds `Secure` when `TLS_TERMINATED=true`. Sessions expire after `SESSION_DAYS` and changing the password signs out every other device.
- Rate limits: 5 photo scans, 30 food searches, 20 barcode lookups and 60 syncs per minute; 30 auth actions per 15 minutes per IP; 5 failed logins per 15 minutes per email and IP combination (successful sign-in clears the count). Limits respond with `429` and `Retry-After`.
- A daily cap on Gemini meal scans (`MAX_DAILY_SCANS`) and a 256 KB sync body limit, 3 MB photo limit, and 10 s header / 30 s request timeouts.
- Origin and Content-Type checks on every state-changing request (`ALLOWED_ORIGINS`). No `Access-Control-Allow-Origin` header is ever sent, so other origins cannot read responses.
- A Content Security Policy with `script-src 'self'; style-src 'self'` (no inline script or style), plus `X-Frame-Options: DENY`, `nosniff`, a referrer policy, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and HSTS when `TLS_TERMINATED=true`.
- Every account and sync query is scoped by the session's user id, so a request cannot read or change another user's rows.
- Request logging includes a request id, path, status, duration and a hashed IP; never bodies, photos, emails or tokens.
- Graceful shutdown, SQLite in WAL mode with a 5 s busy timeout, and forward-only schema versioning (`PRAGMA user_version`).
- Brotli and gzip compression for text assets (negotiated via `Accept-Encoding`, `br` preferred), ETag revalidation, and immutable one-year caching for self-hosted fonts; HTML is sent `no-cache`. Static assets are cached in memory keyed by file and validated with `stat` (mtime/size), so edits on disk are picked up without a restart.

Backups and restores are described in [docs/OPERATIONS.md](docs/OPERATIONS.md). The full audit is in [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).

The server does not terminate TLS itself. Bind it to loopback and put a TLS proxy in front before exposing it publicly.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the production checklist: environment variables (`ALLOWED_ORIGINS`, `TLS_TERMINATED`, `TRUST_PROXY`, ...), reverse-proxy TLS and HSTS/cookie flags, `/api/ready` vs `/api/health`, scheduled backups and restore drills, single-process SQLite limits and the Postgres path for horizontal scale, in-memory rate-limit caveats, Docker build/run, rollback, smoke-test commands, and security header / `security.txt` verification. CI runs `node --check` over all JS/MJS files and `npm test` on Node 24 via `.github/workflows/ci.yml`.

## Docker

The image runs the app as the unprivileged `node` user and stores its SQLite database in `/app/var`.

```powershell
docker compose up --build
```

- `compose.yaml` publishes `127.0.0.1:4173:4173`, so the app is reachable only from the host by default. The `fitcalc-data` volume keeps `/app/var` (database) between rebuilds.
- Copy `.env.example` to `.env` first; Compose reads it as `env_file`.
- Behind an HTTPS proxy, set `ALLOWED_ORIGINS` to your public origin and set `TLS_TERMINATED=true`.
- Set `TRUST_PROXY=true` only when a trusted proxy sets `X-Forwarded-For`; otherwise clients could spoof their IP to the rate limiter.
- A commented-out Caddy service in `compose.yaml` shows how to add HTTPS in front. It is not enabled by default.

## Zero-dependency trade-offs

- SQLite is single-writer. That fits one app instance; running multiple instances would need a shared database such as Postgres and shared rate limiting, which are not included.
- Rate limits and daily scan counts live in memory and reset on restart. They are per process, so they do not span instances.
- There are no email flows (no verification, no password reset) because no email provider is wired in.
- Password hashing uses scrypt from Node's standard library rather than Argon2id, which would require a native dependency.

## Tests

`npm test` runs the browser-logic suite, the HTTP/API suite, and the database, auth and backup suites (159 checks in total: 101 browser-logic + 38 API + 10 database + 6 auth + 4 backup). They use in-memory or temporary databases and a fake provider layer, so no network calls and no real Gemini scans run. Browser suites for accessibility, sync, privacy and sessions live outside the repo and are run against a live instance; see [LOAD-TEST.md](docs/LOAD-TEST.md) for the stress methodology.

## Repository layout

```text
.
├── index.html, style.css, script.js, manifest.json   # Site and calculator
├── account.js, theme-boot.js                         # Account UI and theme bootstrap
├── server.mjs                                        # Node HTTP server and static serving
├── src/                                              # Config, routing, auth, DB, HTTP helpers
├── meal-scan.js, meal-scan.css                       # Meal scan UI
├── data/                                             # Licensed Indian recipe data + attribution
├── fonts/                                            # Self-hosted Archivo + Newsreader (SIL OFL)
├── training/                                         # Colab notebook and empty manifest template
├── docs/                                             # Research, benchmark, operations, and audit notes
├── scripts/                                          # Backup utility
├── test/                                             # Browser-logic, API, database, auth, and backup checks
├── Dockerfile, compose.yaml                          # Container deployment (loopback by default)
├── var/                                              # Runtime SQLite data (git-ignored)
├── .env.example                                      # Blank local configuration template
└── .gitignore                                        # Excludes secrets and private/generated files
```

The training folder contains no private photos or completed manifest. Add those in Google Drive for the Colab workflow; do not commit them unless you have permission to share every image and label.

## Documentation

- [Meal scan setup and limitations](docs/README-MEAL-SCAN.md)
- [Operations: backups, restore, rollback](docs/OPERATIONS.md)
- [Deployment checklist](docs/DEPLOYMENT.md)
- [Security audit and issue register](docs/SECURITY-AUDIT.md)
- [Red-team findings and web research](docs/REDTEAM-RESEARCH.md)
- [Load test and capacity report](docs/LOAD-TEST.md)
- [Indian nutrition data research and licensing](docs/INDIAN-NUTRITION-DATA-RESEARCH.md)
- [Website benchmark report](docs/BENCHMARK-REPORT.md)
- [Colab training setup](training/README.md)
- [Indian recipe data attribution](data/README.md)

## Nutrition data and licensing

The bundled Indian recipe CSV is the Katori Indian food nutrition dataset under CC BY 4.0. FitCalc includes its required attribution in `data/README.md`. It contains calories and macros for supported recipes, not micronutrients; unsupported values remain blank. Other data sources have separate terms described in the research report.

No top-level software license is included yet. Choose a code license before presenting this repository as open source. The bundled data keeps its own license and attribution.
