# FitCalc deployment

Production checklist for running FitCalc (single Node 24 process + SQLite) behind a TLS reverse proxy. Pair this with [OPERATIONS.md](OPERATIONS.md) for backups, restores and rollback mechanics.

## Environment variables

Set these in the process environment or `.env` (never commit `.env`, never bake it into an image). `.env.example` is the template.

| Variable | Production value | Notes |
| --- | --- | --- |
| `HOST` | `127.0.0.1` on a host, `0.0.0.0` only inside a container with a published port | Default is loopback; container compose overrides to `0.0.0.0`. |
| `PORT` | `4173` (or your chosen port) | Whole number 1–65535. |
| `DB_PATH` | Absolute container path or `var/fitcalc.sqlite` | Resolved from the project root when relative; mount its directory as a persistent volume. |
| `ALLOWED_ORIGINS` | `https://fitcalc.example.com` | Comma-separated exact origins (scheme + host + optional port, no path, no wildcard). Every mutating request must send one of these `Origin` values. |
| `TLS_TERMINATED` | `true` behind HTTPS proxy | Required if any `ALLOWED_ORIGINS` entry is `https://` (startup fails otherwise). Adds `Secure` on the session cookie and `Strict-Transport-Security`. |
| `TRUST_PROXY` | `true` only when a trusted proxy sets `X-Forwarded-For` | If false (default), the socket address is used and spoofed `X-Forwarded-For` headers are ignored. Never set true when clients can reach the app directly. |
| `MAX_DAILY_SCANS` | `100` (or your budget) | Global daily Gemini photo-scan cap; `0` disables scanning. |
| `SESSION_DAYS` | `30` | Session and cookie lifetime in days (1–365). |
| `GEMINI_API_KEY` | secret | Enables meal photo scanning; leave empty to disable. |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Non-secret model id. |
| `FDC_API_KEY` | secret | Optional USDA FoodData Central search. |
| `SITE_CONTACT` | real contact email/URL | Sent in the Open Food Facts User-Agent. |
| `NODE_ENV` | `production` | Set by the Dockerfile. |

Startup fails loudly on invalid config (bad port, wildcard/invalid origin, missing TLS flag for https origins, future schema version).

## Reverse proxy and TLS

The Node process does not terminate TLS. Put a reverse proxy (Caddy, nginx, a cloud load balancer) in front and keep the app bound to loopback or the private compose network. The proxy should:

- Terminate HTTPS with a valid certificate and redirect HTTP to HTTPS.
- Forward `X-Forwarded-For` and overwrite (not append untrusted) client headers; set `TRUST_PROXY=true` only then.
- Preserve response headers (including `Strict-Transport-Security`, `Content-Security-Policy`, `x-request-id`) and pass through request bodies up to at least 3 MB for `/api/meal-scan` (the app enforces its own smaller limits elsewhere: 256 KB sync, 8 KB auth, 8 KB product lookup).
- Not cache `/api/*` responses (they send `Cache-Control: no-store`); static assets are safe to cache (`Vary: Accept-Encoding`, strong ETag).

Set `ALLOWED_ORIGINS` to the exact public origin (e.g. `https://fitcalc.example.com`) and `TLS_TERMINATED=true`. Verify the session cookie has `Secure; HttpOnly; SameSite=Lax` and responses include `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

## Health endpoints

- `GET /api/health` — liveness plus configuration flags (`geminiConfigured`, `nutritionConfigured`, `fdcConfigured`, `model`). Always 200 while the process is up; never contains key values. Use for liveness probes and dashboards.
- `GET /api/ready` — readiness; runs a database `SELECT 1`. Returns 200 with `"database": true` when the DB is usable, 503 when not. Use for load-balancer readiness and Docker health checks (the Dockerfile/compose health check uses this).

## Single-process SQLite limits and scaling

SQLite is single-writer and FitCalc's sessions, sync, cache and rate limits assume one app process sharing one local database file (`PRAGMA journal_mode = WAL`, `synchronous = NORMAL`, `wal_autocheckpoint = 1000`, `busy_timeout = 5000`, foreign keys on).

- Run **one** instance per database file. Do not point multiple replicas at the same SQLite file over network storage, and do not run a second process against the same file (backups use `VACUUM INTO` and are safe while the app runs).
- Scale vertically first (more CPU for scrypt, more RAM for the static-asset cache and rate-limit buckets).
- For horizontal scale, replace SQLite with a shared Postgres (or similar) database behind a repository layer, move session storage and rate limiting to shared stores (e.g. Redis/Postgres), and place multiple stateless app replicas behind the proxy. That path is not included in this zero-dependency build; the DB statements in `src/db/sqlite.mjs` are the port boundary.

## Rate limits and in-memory caveats

- Limits (per process, in memory): 5 meal scans, 30 food searches, 20 barcode lookups and 60 syncs per minute; 30 auth actions per 15 minutes per IP; 5 failed logins per 15 minutes per email+IP. Daily scan cap `MAX_DAILY_SCANS`.
- Rate-limit counters and the daily scan cap reset on restart and are not shared across instances. The auth lockout is an application-level throttle, not a substitute for a proxy/WAF rate limit.
- Each limiter caps its bucket map at 50,000 keys (oldest entries evicted under an IP flood); with `TRUST_PROXY=true` make sure your proxy overwrites `X-Forwarded-For` so attackers cannot rotate keys.
- Add proxy-level rate limiting for `/api/auth/*` and `/api/*` as defence in depth.

## Backups, restore drill, and rollback

- Schedule `npm run backup` (or `node --disable-warning=ExperimentalWarning scripts/backup.mjs --db <path> --out <dir> --keep 7`) daily; see [OPERATIONS.md](OPERATIONS.md) for cron/Task Scheduler examples. Backups contain account emails and password hashes; encrypt at rest and restrict permissions.
- Run a restore drill periodically: stop the app, copy a backup over `DB_PATH` (not over a running instance), remove stale `-wal`/`-shm` files, start, check `GET /api/ready` returns 200, and sign in to read a record. Record the date and restore duration.
- Rollback: deploy the previous container image or `git revert` the last commit and restart. Schema changes are forward-only (`PRAGMA user_version`; the app refuses to open a newer database), so rolling back across a schema change requires restoring a backup taken with the older schema.

## Docker build and run

```sh
docker build -t fitcalc:latest .
docker run -d --name fitcalc --restart unless-stopped \
  -p 127.0.0.1:4173:4173 \
  --env-file .env \
  -e HOST=0.0.0.0 \
  -v fitcalc-data:/app/var \
  fitcalc:latest
```

Or with Compose (reads `.env` via `env_file`, loopback-only port by default, `fitcalc-data` volume for `/app/var`):

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f fitcalc
docker compose down
```

The image runs as the unprivileged `node` user, includes no dependencies (`npm install` is not needed), and has a built-in `HEALTHCHECK` against `/api/ready`. A commented Caddy service in `compose.yaml` shows the HTTPS proxy setup. Remember to set `ALLOWED_ORIGINS` and `TLS_TERMINATED=true` in `.env` when serving over HTTPS.

## Smoke test after deploy

```sh
# Liveness and readiness (expect 200, "ok": true, "database": true)
curl -fsS https://fitcalc.example.com/api/health
curl -fsS https://fitcalc.example.com/api/ready

# Security headers and request id on the app shell
curl -fsSI https://fitcalc.example.com/
# Expect: content-security-policy, x-content-type-options: nosniff,
# x-frame-options: DENY, strict-transport-security, x-request-id

# Static compression negotiation and ETag/304
curl -fsSI -H 'Accept-Encoding: br,gzip' https://fitcalc.example.com/style.css
# Expect: content-encoding: br, vary: Accept-Encoding, etag
curl -fsSI -H 'Accept-Encoding: gzip' https://fitcalc.example.com/style.css
# Expect: content-encoding: gzip
ETAG=$(curl -fsSI https://fitcalc.example.com/style.css | tr -d '\r' | awk 'tolower($1)=="etag:"{print $2}')
curl -s -o /dev/null -w '%{http_code}\n' -H "If-None-Match: $ETAG" https://fitcalc.example.com/style.css
# Expect: 304

# Origin/content-type enforcement and request id in error bodies
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://fitcalc.example.com/api/auth/login -H 'Content-Type: application/json' -d '{}'
# Expect: 403 (no Origin)
curl -s -X POST https://fitcalc.example.com/api/auth/login -H 'Origin: https://fitcalc.example.com' -H 'Content-Type: text/plain' -d '{}'
# Expect: 415 JSON with error, code, requestId

# Static 404 carries requestId and x-request-id
curl -s -D - https://fitcalc.example.com/does-not-exist | head -n 20

# Session cookie flags (use a test account; avoid real user data)
curl -s -D - -o /dev/null -X POST https://fitcalc.example.com/api/auth/register \
  -H 'Origin: https://fitcalc.example.com' -H 'Content-Type: application/json' \
  -d '{"email":"smoke-test@example.com","password":"a-long-enough-password"}' | grep -i '^set-cookie'
# Expect HttpOnly, SameSite=Lax, Secure; delete the smoke-test account afterwards.
```

## security.txt and header verification

- Table stakes headers are set by the app (`src/http/respond.mjs`): CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, plus HSTS when `TLS_TERMINATED=true`. Verify with `curl -fsSI https://fitcalc.example.com/` and an external scanner such as Mozilla Observatory or securityheaders.com.
- `/.well-known/security.txt` is **not** served by the app: the static allowlist only serves the frontend assets and fonts, and this build has no `security.txt`. If you publish one (RFC 9116), serve it from the reverse proxy or add it to the static allowlist and copy it in the Dockerfile; verify with `curl -fsS https://fitcalc.example.com/.well-known/security.txt`. Until then expect 404.
- Check `/api/health` and every error body contain no secrets or stack traces, and that logs (request logs plus structured `level: "warn"` security events such as `auth.login_failed`, `auth.login_locked`, `http.origin_rejected`, `http.content_type_rejected`, `rate_limit.*`, `auth.password_changed`, `account.deleted`) contain no emails, passwords, tokens or clear-text IPs. Both request logs and security events carry the `requestId` also returned in the `x-request-id` header.
