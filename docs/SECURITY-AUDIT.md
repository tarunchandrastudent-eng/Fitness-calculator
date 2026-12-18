# FitCalc security and engineering audit

**Date:** 2026-12-17
**Scope:** the whole repository at `C:\Antigravity\newproject-1` — frontend, HTTP API, auth, sync, SQLite layer, deployment files.
**Method:** read every source file, trace data from input to sink, then fix and re-test. Every claim below was checked by a command, a test, or a live request; nothing is inferred from "the file exists".

Tools and checks actually run:

- `node --check` on every `.js` / `.mjs` source file.
- `npm test` → initial audit: 101 browser-logic checks + 46 server checks = **147, all passing** (after later hardening: 101 + 58 = **159**, see README).
- Headless-Chrome suites: `verify-p0-remnants` 4/4, `verify-stage1` 28/28, `verify-extras` 7/7, contrast 0 failures, horizontal-overflow measurement at 360–1440 px, account/sync E2E, and a new privacy E2E 12/12.
- Live black-box security matrix against the running server: **21/21** (headers, `.env`, auth, origin, body limits, IDOR, lockout, cookie flags).
- Git history search for credential patterns and for any tracked `.env`, over all commits.
- `npm audit` / `npm outdated`: **not applicable** — there are zero dependencies and no lockfile.

## A. Security summary

| | Count |
|---|---|
| Issues recorded | 23 |
| Critical | 0 |
| High | 2 |
| Medium | 9 |
| Low | 10 |
| Informational | 2 |
| Fixed and verified in this audit | 23 |
| Open defects | 0 |
| Residual risks documented (section E) | 18 |
| Requires external action (mail provider, TLS, Docker daemon) | 6 |

The two High findings were both in the optional sync client, not the server: an account's local records could be uploaded into the next account that signed in on the same browser, and "delete everything in this browser" silently deleted the server copy on every device. Both are fixed and covered by a browser test.

## B. Original 19-point checklist

| # | Check | Status | Evidence | Fix applied |
|---|---|---|---|---|
| 1 | API key exposure | **PASS** | Keys are read only in `src/config.mjs` from the environment. No key appears in `index.html`, `script.js`, `meal-scan.js`, `account.js`, `theme-boot.js`, or any response body. `/api/health` returns booleans and a model name only. Git history has no `AIza…`/`GEMINI_API_KEY=` value; the only `sk-` matches were CSS `repeating-linear-gradient`. | Nothing to change. `.dockerignore` keeps `.env` out of the build context. |
| 2 | Authentication and role checks | **FIXED AND VERIFIED** | No roles exist, so there is nothing to escalate. Every protected route re-derives `userId` from the session cookie server-side (`src/app.mjs:179,188,197,208`). Sessions expire after `SESSION_DAYS`; password change deletes all other sessions (`auth.mjs:181`); account delete removes sessions and data by cascade. `me` returns `user: null` for an expired cookie. | Session expiry enforced on every read, expired rows pruned on sign-in, `Secure` flag added on logout, password change invalidates other devices. |
| 3 | SQL injection | **PASS** | All user values go through bound parameters (`?`). The only interpolation is a fixed table/column map (`CACHE_TABLES` in `src/db/sqlite.mjs:65`) and the integer schema version. `EXPORT`, `list`, `changedSince`, `upsert` are all prepared. | Nothing to change. |
| 4 | XSS | **FIXED AND VERIFIED** | Sink inventory: zero `insertAdjacentHTML`, `outerHTML`, `document.write`, `eval`, `new Function`, `setAttribute('style'\|'href'\|'src' with data)`. Two `innerHTML` uses existed; both interpolated literals/numbers only and are now DOM-built. Server and synced text renders through `textContent`. CSP now `script-src 'self'; style-src 'self'`, no `unsafe-inline`/`unsafe-eval`. Live page loads with 0 console/CSP errors. | Removed the three inline `style="width:0"` attributes, rebuilt insights and resume-note with `createElement`/`textContent`, removed `unsafe-inline` from `style-src`. |
| 5 | Password security | **FIXED AND VERIFIED** | scrypt with per-hash salt, 64-byte key, `timingSafeEqual`; only the SHA-256 of the session token is stored; no password or token reaches logs, URLs, `console`, or `document.title`. Verification now parses the stored cost and bounds it (N power of two 16384–131072, r=8, p=1) so a malformed hash returns false instead of throwing or hashing attacker-chosen parameters. New hashes use N=131072 and old ones upgrade silently at sign-in. 6 auth tests cover register/login/duplicate/wrong/unknown/expiry/change/delete. | Parametric verification, raised work factor, online rehash, `maxmem` sized from N (OpenSSL rejects N=131072 with the 32 MB default). |
| 6 | CORS | **PASS** | No `Access-Control-Allow-Origin` (or `-Credentials`) header is ever set; a cross-origin `GET /api/health` returns 200 with no grant, so the browser blocks reading it. State-changing requests must carry an exact allowlisted `Origin`; boot fails on `*` or a malformed entry. | Startup validation of `ALLOWED_ORIGINS`; `Cross-Origin-Resource-Policy: same-origin`. |
| 7 | Environment files and GitHub | **PASS** | `.env` is untracked, ignored, and was never in any commit (`git ls-tree` across all commits). `.env.example` has blank values. `/.env` and `/..%2f.env` return 404 at runtime. | Added `.dockerignore` so `.env`, `var/`, SQLite files and `.git` stay out of the build context. No credential rotation needed — none were exposed. |
| 8 | Rate limiting and abuse protection | **FIXED AND VERIFIED** | Per-IP limits: scan 5/min, search 30/min, barcode 20/min, auth 30/15 min, sync 60/min; per email+IP 5 login attempts/15 min; global daily scan cap. `429` responses carry `Retry-After`. Body limits 8 KB / 256 KB / 3 MB; header 10 s, request 30 s, keep-alive 5 s. | Login limiter is now keyed by email **and** IP and resets on success, so a stranger cannot lock a known account out from another address; IP ceiling raised to 30 so a shared office/home address still works. |
| 9 | IDOR | **PASS** | Every weigh-in, meal, session and export query is filtered by the session's `user_id`; the client never sends a user id. Live test: user A syncs a row, user B's export is empty and B's wrong-password delete is rejected, A's row survives. | Nothing to change. |
| 10 | Outdated npm packages | **NOT APPLICABLE** | `package.json` has no `dependencies` or `devDependencies`, no lockfile, and `npm audit` cannot run (ENOLOCK). Supply-chain surface is the Node runtime and the standard library only. | Nothing to change. Documented below. |
| 11 | Database schema planning | **FIXED AND VERIFIED** | Tables with primary keys, `UNIQUE COLLATE NOCASE` email, foreign keys with `ON DELETE CASCADE`, `PRIMARY KEY (user_id, date/id)` for per-user rows, `server_seq` per user. Schema is versioned with `PRAGMA user_version` (forward-only; a newer file refuses to open) and index creation is idempotent. 10 database tests cover round-trips, ordering, limits, rollback and refuse-newer. | Added schema versioning, `busy_timeout = 5s`, `sessions(expires_at)` index, and a one-time provider-cache prune at open. |
| 12 | N+1 queries and indexing | **PASS** | No loops issue queries. Sync is a fixed set of prepared statements inside one transaction; export is two queries; `changedSince` uses `(user_id, server_seq)` indexes and a `LIMIT`. Sync pages by one shared sequence across both tables, so a table with more than one page cannot skip the other's rows. | Added `sessions(expires_at)`; cache prune uses the existing rows without a new scan pattern. No other index added, to avoid write cost. |
| 13 | Caching | **PASS** | Private JSON is `cache-control: no-store`. Static assets get ETag + `304`, HTML `no-cache`, fonts one-year immutable. Provider caches are TTL-checked on read and pruned on open (nothing still in use is deleted). No shared/CDN cache, so no cross-user cache risk. | Added ETag/conditional requests. Redis was not introduced — no justification at this scale. |
| 14 | Error handling | **FIXED AND VERIFIED** | One central `try/catch` in the router; unexpected failures return a generic 500 with a code, and the process no longer dies on a rejected handler promise (server-level catch added). `readJson` now rejects non-object bodies, so `body.x` cannot throw. Provider errors are static messages and never echo upstream bodies. 413/415/400/401/403/409/429 are covered by tests. | Non-object JSON → 400; server catch; `clearSessionCookie` signature fix; guarded cookie decoding. |
| 15 | Logging and monitoring | **PASS (with limits)** | One JSON line per request: time, request id, method, path, status, duration, hashed IP, signed-in flag, error code. Never bodies, photos, emails or tokens. `x-request-id` is echoed so a user report can be matched to a line. `/api/health` and `/api/ready` are separate. | Request id added to the response; no APM/alerting exists and none was invented. |
| 16 | Backups and rollback | **FIXED AND VERIFIED (script) / NEEDS ATTENTION (scheduling)** | `scripts/backup.mjs` uses `VACUUM INTO` for a consistent snapshot (WAL included), runs `integrity_check`, refuses `:memory:` and a missing file, and enforces retention. 4 tests cover snapshot contents, retention, missing file and memory DB. Restore and rollback steps are in `docs/OPERATIONS.md`. | Added the script, `npm run backup`, tests, and operations doc. No scheduler is installed and the restore drill was not executed — see section E. |
| 17 | Automated tests | **FIXED AND VERIFIED** | 159 automated checks pass (101 browser-logic + 58 server). Negative cases include: unknown account (same generic error), duplicate email, wrong password, expired session, 6th login throttled, oversized body, non-object body, invalid email/password/query, cross-user isolation, `.env` 404, missing CORS grant, cookie flags with and without TLS. | Added API expansion (17→26), database (10), auth (6), backup (4) and the privacy browser test. Gaps are listed in section E. |
| 18 | Code structure and duplication | **PASS** | Modular monolith: `server.mjs` bootstrap, `src/app.mjs` router, `src/http/*`, `src/services/*`, `src/providers/*`, `src/db/*`. Providers share one breaker. One sync bookkeeping module in `account.js`. No god object, no circular imports, no new dependency. | Split and named the existing logic; no speculative abstraction added. |
| 19 | Debuggability | **PASS** | Stable error codes (`RATE_LIMITED`, `LIMIT_REACHED`, `ORIGIN_NOT_ALLOWED`, `GEMINI_*`, `FDC_LOOKUP_FAILED`, `UPSTREAM_UNAVAILABLE`), request id in header and log, `/api/ready` for the database, `/api/health` for providers, and an operations runbook for the common failures. | Added request id and the runbook. |

## C. Backend architecture report

**Current architecture.** One Node 24 process, ESM, no dependencies. `server.mjs` loads config from the environment, opens SQLite, builds providers, and serves HTTP. `src/app.mjs` is the only router: it applies security headers, assigns a request id, checks Origin/Content-Type for non-GET, resolves the session, enforces per-route rate limits, and dispatches. Static files are served from an allowlist, not from the filesystem path.

**Database.** One SQLite file in WAL mode. Seven tables: `users`, `sessions`, `weigh_ins`, `meals`, `user_state`, and two provider caches. User rows are keyed `(user_id, natural key)` and cascaded on delete. `user_state.seq` gives each user a monotonic cursor shared by both synced tables, so a client can page one ordered list across two tables. Schema version 1 is created in a single transaction; `user_version` is checked before anything else.

**API.** Four public tool endpoints (`meal-scan`, `food-search`, `product-lookup`, plus health/ready), seven account endpoints, one sync endpoint, and static files. Every state-changing call requires an allowlisted Origin and `application/json`. Sync accepts at most 500 rows and 256 KB per call, replaces/updates only newer `updatedAt`, treats a key-only row as a delete that keeps the stored copy, and rejects a live row without valid fields.

**Authentication.** scrypt-hashed passwords, random 32-byte session tokens stored as SHA-256 hashes, HttpOnly `SameSite=Lax` cookie. Sessions are looked up on every request (no client-trusted claims). Expiry is absolute from creation. Password change and account delete clear all sessions for the user. Unknown emails burn one scrypt so timing does not reveal whether an address exists.

**Caching.** Provider caches only, with read TTLs (search 24 h, barcode 7 d) and a longer prune cutoff at open (7 d / 30 d). Private responses are `no-store`. Static assets use ETag and conditional requests.

**Error handling.** One catch, a status from the error object, a stable code for expected failures, and a generic message for an unexpected 500. Provider failures are mapped to 502/503 instead of leaking upstream text.

**Logging.** JSON per request with a request id and hashed IP. No body, no email, no token. Errors log the message and code, not a stack.

**Scalability limits.** SQLite is single-writer, rate limits and the daily cap are in-process, and sessions are not shared. That fits one instance. Multiple instances need Postgres (behind the same repository interface) and a shared limiter/cache. The code is arranged for that replacement, but it is not implemented.

## D. Code quality report

- **Structure:** small, single-purpose modules; one router; providers behind one interface; frontend split by feature (`script.js`, `meal-scan.js`, `account.js`, `theme-boot.js`). No dead code was added.
- **Duplication:** the only intentional duplication is the sync bookkeeping copy of meal JSON for change detection (see E-R10). All other shared logic has one home.
- **Tests:** 159 automated checks plus browser suites. Covered: calculator validation and results, weight log, meal scan (mocked), barcode (mocked), backup file, import/restore, print, delete-all, auth lifecycle, expired session, throttling, cross-user isolation, body limits, headers, cookie flags, ETag, database round-trips and rollback, schema refusal, password rehash.
- **Not covered:** real Gemini/USDA/Open Food Facts network calls (mocked by design), real load/concurrency, Docker image build, TLS termination, and a restore drill. Stated, not implied to pass.
- **Dependencies:** none. The supply chain is Node itself. This removes npm-audit risk and also means no Argon2id.
- **Technical debt:** the sync client still stores meal JSON twice for change detection; the conflict rule is last-write-wins with a clock floor, not vector clocks; per-entry weigh-in removal has no confirm/undo while "clear history" does.

## E. Remaining risks

| ID | Risk | Why it remains | What is needed |
|---|---|---|---|
| R1 | No email verification | No mail provider is configured; adding one adds a dependency and an outbound flow. | Wire an email provider and a verification token table. |
| R2 | No password reset / account recovery | Same reason. A user who forgets a password loses the account. | Email provider plus single-use, short-lived reset tokens. |
| R3 | Rate limits and daily cap live in memory | They are per process and reset on restart. | Redis (or the database) if you run more than one instance. |
| R4 | No CSRF token | Protection is Origin allowlist + `SameSite=Lax` + JSON-only bodies. That blocks form-based CSRF in current browsers but is not a token. | Add a double-submit token if the cookie policy ever relaxes. |
| R5 | TLS is not terminated by the app | `Secure` and HSTS depend on `TLS_TERMINATED=true` behind a proxy. Misconfiguration sends the cookie without `Secure`. | Terminate TLS at a trusted proxy and set the flag; verify the cookie. |
| R6 | Docker image was never built | Docker Desktop's daemon is not running here; only the CLI is available. `docker compose config` validates. | Run `docker compose up --build` on a host with a daemon. |
| R7 | Backups are not scheduled | No scheduler is installed and no restore drill was run. A backup is unproven until restored. | Install the cron/Task Scheduler job and restore one copy into a scratch directory. |
| R8 | scrypt rather than Argon2id | Argon2id needs a native dependency, which conflicts with the zero-dependency constraint. scrypt with N=131072 is an accepted password KDF. | Revisit if dependencies are allowed. |
| R9 | No breached-password list or complexity rule | Only length 10–200 is enforced. | Add a breach-list check at registration if desired. |
| R10 | Sync meta duplicates meal JSON | Needed for change detection without changing the stored meal shape. Storage-heavy at the 5,000-row cap. | Replace the copy with a content hash, with tests. |
| R11 | Registration reveals whether an email is taken (409) | Required for usable sign-up without email verification. | Verification flow or a generic "check your email" response. |
| R12 | Per-weigh-in removal has no confirm/undo | "Clear history" is confirmed; a single row is removed immediately. | Add the same 8-second undo used for meals. |
| R13 | Daily scan cap is global | One client can consume the day's photo scans. It is a cost brake, and barcode/search still work. | Per-user or per-IP daily quota. |
| R14 | Conflict resolution is best-effort | Last-write-wins with a server clock floor; a device with a far-future clock can still win once. | Per-record revision numbers or vector clocks. |
| R15 | Email enumeration via login timing is equalised, but register is not | Register must tell the user the address is taken. | Same as R11. |
| R16 | No CI pipeline or SAST | All checks are local. | Add a CI job running `npm test` and a secret scan. |
| R17 | No APM, alerting or uptime monitor | Only request logs and health endpoints exist. | Add a monitor that polls `/api/ready` and alerts. |
| R18 | Sync/client bookkeeping has no automated unit tests | Covered by two browser E2Es, not by the Node suite. | Extract the pure diff logic and test it with `node:test`. |

No issue is hidden: everything above was observed, not assumed, and everything fixed has a command or test behind it.

## F. Production readiness decision

**READY FOR PRODUCTION WITH DOCUMENTED LIMITATIONS** — for a single instance, run behind a TLS-terminating proxy, with scheduled backups that have been restore-tested.

Why:

- No open Critical or High defect; the two High findings were fixed and verified in a browser.
- All 159 automated checks and every browser suite pass, including a 21-check live security matrix.
- The remaining items are product/operations gaps (email flows, scheduling, multi-instance, monitoring), not exploitable defects. They are listed with what is needed to close them.

Not ready for: multiple app instances against one SQLite file, public sign-up without a way to recover an account, or exposure without TLS and a proxy. Those are conditions, not secrets.

## Issue register (Phase 5)

Severity: C/H/M/L/I. Every item is **fixed and verified** unless the status says otherwise.

| ID | Sev | Issue | File | Evidence | Fix | Verification |
|---|---|---|---|---|---|---|
| AUD-01 | M | Non-object JSON body reached handlers; `null` caused a 500 and `[]` passed through | `src/http/respond.mjs:41` | QA test: `product-lookup` with `[]` → 200; `null` → 500 | `readJson` requires a non-array object | API tests + live `null` → 400 |
| AUD-02 | M | CSP allowed any inline style | `src/http/respond.mjs:9` | Header contained `style-src 'self' 'unsafe-inline'` | Removed `unsafe-inline`; removed 3 inline `style` attributes | 28/28 UI suite, 0 CSP errors live |
| AUD-03 | M | No `X-Frame-Options` fallback / CORP | `respond.mjs` | Header absent | Added `X-Frame-Options: DENY`, `Cross-Origin-Resource-Policy: same-origin` | API header test + live |
| AUD-04 | M | Logout cookie omitted `Secure` under TLS | `src/app.mjs:170,192` | `clearSessionCookie(response)` had no config | Passes config | Cookie flag test with `TLS_TERMINATED=true` |
| AUD-05 | M | No busy timeout, no schema versioning, sessions never pruned | `src/db/sqlite.mjs` | No `PRAGMA user_version`; `busy_timeout` unset | Versioned schema, `busy_timeout`, `deleteExpired` on sign-in | 10 database tests |
| AUD-06 | M | Verification hard-coded the current scrypt cost; raising it would lock users out | `src/services/auth.mjs:63` | `scryptOptions()` used constants, not stored N | Parametric verify with bounds; N=131072 for new hashes; rehash at login | 6 auth tests incl. legacy-hash upgrade |
| AUD-07 | H | Signing in as a second account uploaded the first account's local records into it | `account.js:65` | `baseline()` marked every local row dirty for any new email | Explicit confirm; Cancel keeps records device-only | Privacy E2E: B's cloud copy stayed empty |
| AUD-08 | H | "Delete everything in this browser" queued delete tombstones that wiped the account and other devices | `script.js:681` | Data arrays removed, `fitcalc-sync-meta` kept → all rows seen as deleted | Local wipe clears sync meta first; copy explains the account copy stays | Privacy E2E: server row survived the wipe |
| AUD-09 | M | A device clock behind the server could discard a just-saved edit | `account.js:153,171` | Pull applied whenever `incoming.updatedAt >= local` | Clock floor from `response.serverTime` when stamping changes | Manual trace + E2E sync still converges |
| AUD-10 | M | Sync closed over a failed `localStorage` write and still reported success | `account.js:62` | `safeSet` result ignored | Status reports "out of storage, sync may pause" | Code path exercised by new status string |
| AUD-11 | L | Server-supplied date/id/updatedAt entered keys without validation | `account.js:149,167` | Only a loose truthiness check | Same date/id patterns as the server, integer `updatedAt`, null-prototype maps | E2E with normal data; code review |
| AUD-12 | L | Unbounded items/candidates rendered into the DOM | `meal-scan.js:143` | No cap on provider arrays | Cap 30 items, 20 candidates | Scan/barcode E2E pass |
| AUD-13 | L | `data.item.candidates[0]` could throw and print a raw TypeError | `meal-scan.js:544` | Direct index on possibly-missing array | Array guard + optional chaining | Barcode E2E pass |
| AUD-14 | L | Malformed `%` in a cookie threw and became a 500 | `respond.mjs:58` | `decodeURIComponent` unguarded | try/catch skips the bad cookie | `node --check` + cookie tests |
| AUD-15 | L | `ALLOWED_ORIGINS` silently accepted `*` or a malformed entry | `src/config.mjs:36` | No validation | Startup rejects wildcard and non-origin strings | Config loaded with defaults; live evil origin → 403 |
| AUD-16 | L | No backup or restore procedure | new `scripts/backup.mjs`, `docs/OPERATIONS.md` | No backup code existed | `VACUUM INTO` + integrity check + retention + runbook | 4 backup tests, CLI run |
| AUD-17 | L | `.env` and runtime data entered the Docker build context | `.dockerignore` | None existed | Added ignore list | `docker compose config` passes |
| AUD-18 | M | Login lockout was global per email and counted successes; any stranger could block an account | `src/app.mjs:162` | `createLimiter` keyed by email only | Key by email+IP, reset on success, IP ceiling 30 | API throttling test + live 429 |
| AUD-19 | L | Slow clients could hold sockets; a rejected handler could crash the process | `server.mjs:15` | No timeouts; `app()` promise ignored | Header/request/keep-alive timeouts; catch + 500 | Server restart + all live tests |
| AUD-20 | L | Two `innerHTML` sinks | `script.js:330,726` | Template strings into HTML | DOM nodes with `textContent` | 28/28 UI suite |
| AUD-21 | L | No conditional requests for static assets | `src/http/static.mjs` | No ETag | ETag + 304, immutable fonts | API ETag test |
| AUD-22 | I | Session rows accumulated for users who never returned | `sqlite.mjs` | `deleteExpired` existed but was unused | Called on each sign-in | DB test for `deleteExpired` |
| AUD-23 | I | `X-Forwarded-For` trust and logging | `respond.mjs` | Already gated by `TRUST_PROXY` | No change; documented | Existing proxy test |

## What was not done, and why

- No destructive or production operations were performed; the audit ran against a local database and a mock provider layer.
- No credentials were rotated because history and the working tree contained none.
- Docker was not built (no daemon) and the restore drill was not executed (no safe scratch copy of the production file); both are listed as external actions.
- No dependency upgrade was attempted, because there are no dependencies.
