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

- Per-IP rate limits on API endpoints (in memory, so they reset when the process restarts).
- A daily cap on Gemini meal scans (`MAX_DAILY_SCANS`).
- Origin and Content-Type checks on state-changing requests (`ALLOWED_ORIGINS`).
- A Content Security Policy and standard security headers (nosniff, referrer policy, permissions policy, frame-ancestors none, and HSTS when `TLS_TERMINATED=true`).
- Request logging without request bodies or photos.
- Graceful shutdown, and SQLite in WAL mode.
- Gzip compression for text assets and immutable one-year caching for self-hosted fonts; HTML is sent `no-cache`.

The server does not terminate TLS itself. Bind it to loopback and put a TLS proxy in front before exposing it publicly.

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
- Rate limits and daily scan counts live in memory and reset on restart.
- There are no email flows (no verification, no password reset) because no email provider is wired in.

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
├── docs/                                             # Research, benchmark, and meal-scan notes
├── test/                                             # Existing project checks
├── Dockerfile, compose.yaml                          # Container deployment (loopback by default)
├── var/                                              # Runtime SQLite data (git-ignored)
├── .env.example                                      # Blank local configuration template
└── .gitignore                                        # Excludes secrets and private/generated files
```

The training folder contains no private photos or completed manifest. Add those in Google Drive for the Colab workflow; do not commit them unless you have permission to share every image and label.

## Documentation

- [Meal scan setup and limitations](docs/README-MEAL-SCAN.md)
- [Indian nutrition data research and licensing](docs/INDIAN-NUTRITION-DATA-RESEARCH.md)
- [Website benchmark report](docs/BENCHMARK-REPORT.md)
- [Colab training setup](training/README.md)
- [Indian recipe data attribution](data/README.md)

## Nutrition data and licensing

The bundled Indian recipe CSV is the Katori Indian food nutrition dataset under CC BY 4.0. FitCalc includes its required attribution in `data/README.md`. It contains calories and macros for supported recipes, not micronutrients; unsupported values remain blank. Other data sources have separate terms described in the research report.

No top-level software license is included yet. Choose a code license before presenting this repository as open source. The bundled data keeps its own license and attribution.
