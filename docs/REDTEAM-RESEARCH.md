# FitCalc — Red-team review, live probes and market/UX research

**Date:** 2026-12-18
**Scope:** repository at `C:\Antigravity\newproject-1` (commit `0288429`), live instance at `http://127.0.0.1:4173`.
**Method:** full read of `server.mjs`, `src/**`, `index.html`, `script.js`, `meal-scan.js`, `account.js`, `theme-boot.js`, `scripts/backup.mjs`, `compose.yaml`, `Dockerfile`, `.env.example`, `README.md`, `docs/SECURITY-AUDIT.md`, and grep of `test/**`; safe non-destructive HTTP probes against the running server; web research fetched on 2026-12-18 (URLs and statuses in §1).
**Constraints honoured:** no project file changed except this report; no database or process restart; no `.env` values read or printed; no accounts created; no paid provider calls (Gemini/POST scans) made.

---

## 1. Sources (all fetched 2026-12-18 unless noted)

| # | Source | URL | Fetch status | Used for |
|---|---|---|---|---|
| S1 | OWASP Top 10:2025 list | https://owasp.org/Top10/2025/ | 200; `/Top10/` and `/Top10/2025/en/` are redirect stubs, `/Top10/2025/` is the content page | Current category names: A01 Broken Access Control, A02 Security Misconfiguration, A03 Software Supply Chain Failures, A04 Cryptographic Failures, A05 Injection, A06 Insecure Design, A07 Authentication Failures, A08 Software or Data Integrity Failures, A09 Security Logging and Alerting Failures, A10 Mishandling of Exceptional Conditions |
| S2 | OWASP ASVS project page (ASVS 5.0.0, published 30 May 2025) | https://owasp.org/www-project-application-security-verification-standard/ | 200 | Version confirmation, requirement ID format `v5.0.0-<chapter>.<section>.<requirement>` |
| S3 | OWASP ASVS 5.0.0 requirements CSV | https://raw.githubusercontent.com/OWASP/ASVS/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv | 200, 345 requirements, 17 chapters | Requirement text quoted below (V2.4.1, V3.3.1–V3.3.4, V3.4.1–V3.4.8, V3.5.1–V3.5.3, V4.1.3, V5.2.1–V5.2.2, V6.2.x, V7.2.3–V7.5.2) |
| S4 | OWASP Session Management Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html | 200 | Token entropy ≥128 bits, one-way token hashing, `Secure`/`HttpOnly`/`SameSite`, `__Host-` prefix recommendation, revoke server-side on logout, absolute idle/expiry timeouts |
| S5 | OWASP Content Security Policy Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html | 200 | Header on all responses, `frame-ancestors 'none'`, `form-action 'self'`, `object-src 'none'`, `base-uri 'none'`; strict CSP vs basic allow-list policy; reporting via `report-to` |
| S6 | OWASP Cross-Site Request Forgery Prevention Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html | 200 | "Do not use GET requests for state changing operations", "Consider verifying the origin with standard headers", SameSite as defense-in-depth not a token replacement, do not set cookie `Domain` |
| S7 | OWASP File Upload Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html | 200 | Size limit, extension/content validation after decoding, store outside webroot, do not serve user files from the app origin under a handler that executes/renders them |
| S8 | OWASP Password Storage Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html | 200 | Argon2id minimum 19 MiB / t=2 / p=1; "If Argon2id is not available, use scrypt with a minimum CPU/memory cost parameter of (2^17), a minimum block size of 8 (1024 bytes), and a parallelization parameter of 1" |
| S9 | OWASP Logging Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html | 200 | Events to include (who/when/where/what, status, request id) and data to exclude (tokens, passwords, PII such as email, request bodies) |
| S10 | OWASP Credential Stuffing Prevention Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html | 200 | MFA as strongest defence; multi-layered anti-automation; lockout trade-offs |
| S11 | OWASP Node.js Security Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Nodejs_Security_Cheat_Sheet.html | 200 | Input validation allow-lists, avoid `eval`/dynamic code, security headers, uncaught-exception handling |
| S12 | OWASP Denial of Service Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/Denial_of_Service_Cheat_Sheet.html | 200 | Rate limiting at application/infrastructure level, minimum ingress rate + request-read timeouts for slow HTTP attacks |
| S13 | OWASP HTTP Security Response Headers Cheat Sheet | https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html | 200 | Recommended header set (X-Frame-Options, HSTS, X-Content-Type-Options, Referrer-Policy, CSP, Permissions-Policy) |
| S14 | MDN — Content-Security-Policy header | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy | 200 | Header definition (controls resources a page may load; guards against XSS) |
| S15 | MDN — Permissions-Policy header | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy | 200 | Definition: allow/deny browser features in document or iframes |
| S16 | MDN — Cross-Origin-Opener-Policy | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Opener-Policy | 200 | Definition: controls browsing-context-group isolation |
| S17 | MDN — Cross-Origin-Resource-Policy | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Resource-Policy | 200 | Definition: blocks no-cors cross-origin/cross-site reads |
| S18 | MDN — Strict-Transport-Security | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security | 200 | Definition: HTTPS-only for host, IDE upgrades, no bypass of certificate errors |
| S19 | MDN — Referrer-Policy | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy | 200 | Definition: controls how much referrer information is sent |
| S20 | MDN — X-Content-Type-Options | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Content-Type-Options | 200 | Definition: MIME sniffing prevention |
| S21 | Node.js — Security best practices | https://nodejs.org/en/learn/getting-started/security-best-practices | 200 | Sections on DoS of HTTP server (CWE-400), HTTP request smuggling (CWE-444), timing attacks (CWE-208), prototype pollution (CWE-1321); `headersTimeout`/`requestTimeout`/`keepAliveTimeout`, open-socket limits |
| S22 | Caddy `reverse_proxy` docs | https://caddyserver.com/docs/caddyfile/directives/reverse_proxy | 200 | "By default … the proxy will ignore their values from incoming requests, to prevent spoofing" for `X-Forwarded-*` (it sets or augments X-Forwarded-For with the client IP) |
| S23 | nginx `ngx_http_proxy_module` docs | https://nginx.org/en/docs/http/ngx_http_proxy_module.html | 200 | `$proxy_add_x_forwarded_for` = client-supplied `X-Forwarded-For` with `$remote_addr` appended (not overwritten) |
| S24 | calculator.net BMI calculator | https://www.calculator.net/bmi-calculator.html | 200 | Competitor observation C1 |
| S25 | Omni Calculator BMI | https://www.omnicalculator.com/health/bmi | 200 | Competitor observation C2 |
| S26 | MyFitnessPal Premium | https://www.myfitnesspal.com/premium | 200 | Competitor observation C3 (currency glyphs garbled in text extraction; only the digits "13,099.00 / year" and "7 days, risk-free!" were legible) |
| S27 | MacroFactor home | https://macrofactorapp.com/ | 200 | Competitor observation C4 |
| S28 | NHS — Calculate your body mass index (BMI) | https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/ | 200 | Public-health reference: short page splitting "adults (18 and over)" and "children and teenagers (2–17)" |

**Blocked / failed sources (not relied on):**
- Web search tool returned `HTTP 402` for every query; no search results were used.
- `https://cronometer.com/pricing/` returned `404`; Cronometer was excluded from competitor observations.
- `https://owasp.org/Top10/` and `https://owasp.org/Top10/2025/en/` returned redirect pages only (287 bytes); the content was read from `https://owasp.org/Top10/2025/`.
- No headless browser was available to this subagent; browser-only behaviour (JSON-LD under CSP, camera, mobile rendering) was not exercised.

---

## 2. Competitor observations (only what was fetched; max 4)

| ID | Product | URL (fetched 2026-12-18) | Pricing model observed | One concrete observation |
|---|---|---|---|---|
| C1 | calculator.net BMI | https://www.calculator.net/bmi-calculator.html | Free, ad/sign-in chrome present ("sign in" link, no price shown) | The result block is a dense text cluster in one place: `BMI = 23 kg/m2 (Normal)`, a category scale (16/17/18.5/25/30/35/40), "Healthy BMI range 18.5–25", "Healthy weight for the height 128.9–174.2 lbs", BMI Prime 0.92, Ponderal Index 12.9, then a WHO reference table below. No personalised plan or next action. |
| C2 | Omni Calculator BMI | https://www.omnicalculator.com/health/bmi | Free, with on-page promotions ("Turn any medical or wellness calculation into an interactive tool…", related BMI calculators) | Trust cues are editorial: each calculator is bylined with named authors/reviewers (MD) and links to an "editorial policy". Engagement controls sit with the result: "Share result", "Reload calculator", "Clear all changes" and a "Did we solve your problem today? Yes/No" feedback prompt. Outputs shown: BMI and BMI Prime. |
| C3 | MyFitnessPal Premium | https://www.myfitnesspal.com/premium | Freemium; "Premium pass. 7 days, risk-free!", Annual Plan shown as "13,099.00 / year" with "58% savings over the Monthly Plan" (currency glyph unreadable in extraction) | The page is a conversion page: Free vs Premium comparison table (barcode scan, meal scan, voice log, AI Coach, ad-free, custom macro goals), a "8/10 Premium members have made progress toward their goals" claim, and user testimonials. Barcode and meal-photo logging are listed as Premium features. |
| C4 | MacroFactor | https://macrofactorapp.com/ | Not shown in the fetched page text (no price observed) | Content-led funnel: free tools in the nav (Calorie Calculator, BMR Calculator, "Bulk or Cut Quiz", Cutting/Bulking calculators), dated success stories ("How Scott Lost 65lb… August 17, 2026"), and in-depth articles listed with dates. |

**Reading against FitCalc (insights, not features copied):**
- C1 shows that a "premium-feeling" result screen puts the headline answer, its category, and 2–4 immediately useful derived reference numbers together. FitCalc already has the stronger core (daily plan hero, macros, gauge, healthy range, safety note, print/share); the gap is not more numbers, it is a calmer hierarchy and a credibility line beside them.
- C2 shows editorial trust signals that FitCalc currently lacks on-page: named reviewer/author, "how we check this", last-reviewed date. FitCalc already cites WHO/NICE/NHS/CDC/Katori/USDA/OFF inside "How the numbers work"; surfacing "Methodology · Sources · Last reviewed 2026-12" next to the results would borrow C2's trust pattern without adding claims.
- C3 gates barcode/meal scan behind a paid tier; FitCalc's differentiator is the opposite. The "Free · no account · no ads · photo not stored" line belongs in the result/scan surface, not only in meta tags and the privacy table.
- C4 shows dated evidence content as a trust device. FitCalc has the "How the numbers work" disclosure; adding a visible "last reviewed" date and linking each formula/source inline would match that pattern.
- C2's "Did we solve your problem? Yes/No" single-tap feedback is a lightweight UX signal; it would need a decision about collecting any analytics, which currently FitCalc explicitly says it does not do — leave it local or skip.

---

## 3. Attack-surface map (verified against the running build)

| Route | Method(s) | Auth | Pre-body checks | Body limit | Limiter | Input → sink / verdict |
|---|---|---|---|---|---|---|
| `/api/health`, `/api/ready` | GET | none | security headers | — | none | Static JSON; exposes provider-configured booleans + model name (RT-8). No user input. |
| `/api/meal-scan` | POST | none | Origin allow-list, `application/json`, per-IP 5/min, **global daily cap** | 3 MB | per-IP + global | `image` must match `data:image/(jpeg\|png\|webp);base64,` then ≤2 MB decoded; `notes` trimmed to 280 chars; model string sanitised at config. Limiter + daily cap charged before validation (RT-3). No SSRF: host pinned to `generativelanguage.googleapis.com`, model `encodeURIComponent`. |
| `/api/food-search` | GET | none | per-IP 30/min | query ≤60 chars | per-IP | Query goes to Katori in-memory search and (if key set) USDA FDC as JSON body; FDC URL and key fixed. Cache key normalised. No reflection. |
| `/api/product-lookup` | POST | none | Origin, JSON, per-IP 20/min | 8 KB | per-IP | Barcode stripped of whitespace and required `^\d{8,14}$`; URL `https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(barcode)}.json`. Host pinned. Live: bad/proto/object barcode → 400. |
| `/api/auth/register` | POST | none | Origin, JSON, per-IP 30/15 min | 8 KB | per-IP | Email regex + ≤254; password string 10–200; scrypt N=32768; duplicate → 409 (known R11/R15). |
| `/api/auth/login` | POST | none | Origin, JSON, per-IP 30/15 min + per `email\|ip` 5/15 min | 8 KB | per-IP + email+IP | Unknown email burns one dummy scrypt; new token per login; limiter reset on success. |
| `/api/auth/logout` | POST | cookie (optional) | Origin, JSON | 8 KB | none | Deletes server session by token hash, clears cookie. GET → 405 (no logout CSRF). |
| `/api/auth/me` | GET | cookie (optional) | — | — | none | Returns `{email, createdAt}` or `null`. |
| `/api/auth/password` | POST | session | 401 before limiter; Origin, JSON | 8 KB | per-IP 30/15 min | Requires `currentPassword`; deletes all sessions then issues a new one. |
| `/api/auth/account/delete` | POST | session | 401 before limiter; Origin, JSON | 8 KB | per-IP 30/15 min | Requires `password`; deletes sessions then user (FK cascade). |
| `/api/account/export` | GET | session | 401 if no session | — | **none** | Returns account + all weigh-ins + all meals for `userId`. No limiter, full `JSON.stringify` (RT-4). |
| `/api/sync` | POST | session | 401 before limiter; Origin, JSON | 256 KB | per-user 60/min | ≤500 weigh-ins + ≤500 meals/request; dates `^\d{4}-\d{2}-\d{2}$`, ids `^[A-Za-z0-9_-]{1,80}$`, kg 20–500 finite, updatedAt positive int clamped to serverTime+5 min. `items` unvalidated (RT-5). Every call loads all stored meals (RT-4). |
| Static allow-list | GET, HEAD | none | — | — | none | Exact set of 11 files + `fonts/<name>.woff2` regex. Traversal attempts return 404. `Content-Length` never sent (RT-7). |
| Anything else | — | — | non-GET/HEAD still requires Origin+JSON | — | — | `/api/*` → 404; other non-GET → 405; unknown GET → 404. |

### Checklist answers (code evidence + live probe)

| Question | Verdict | Evidence |
|---|---|---|
| Session fixation | Not present | New random 32-byte token on register, login and password change (`auth.mjs:95-102,157,184`). No session accepted from URL/body. |
| Cookie scope/flags | OK, one hardening gap | `HttpOnly; Path=/; SameSite=Lax; Max-Age`; `Secure` only when `TLS_TERMINATED=true` (`respond.mjs:79-89`); no `Domain`. No `__Host-` prefix (RT-11). |
| Logout CSRF | Not possible | POST-only + Origin + JSON + SameSite=Lax; GET logout → 405 (probed). |
| Password change / delete without current password | No | `auth.mjs:179-180, 191-192`; both return 401 on wrong password. |
| Timing / enumeration | Known only | Register 409 + timing (R11/R15); login dummy scrypt uses N=32768 while legacy hashes may be N=16384 (RT-12). |
| Account takeover via sync merge/tombstone | Not found | All sync SQL is keyed by session `user_id`; client-side meta is per-email with confirmation (except RT-9 edge). |
| Mass assignment in sync rows | No | Row readers pick explicit fields only (`sync.mjs:48-78`); `serverSeq`/`userId` cannot be supplied. `items` content is the only free-form part (RT-5). |
| Oversized / deep JSON | Bounded | Limits per route; deeper nesting only parsed by `JSON.parse` up to the body cap; no recursive walker over user JSON server-side. |
| Prototype pollution keys | Not exploitable found | `JSON.parse` keeps `__proto__` as an own property; server uses spreads/Maps/fixed keys. Client null-prototype maps for `seen` (`account.js:61-62,121`). Live: `__proto__` barcode → 400; cookie `__proto__=x; constructor=y` → 401. |
| Integer overflow / NaN / negative in weigh-ins / meals | Validated server-side | `Number.isInteger(updatedAt) && >0` then clamped; `Number.isFinite(kg) && 20..500`; `since` integer ≥0 (`sync.mjs:21-59`). Consequence: delete-only weigh-in for an unknown date writes placeholder `kg: 0` with `deleted: true` (not readable as a weight). |
| ReDoS | None found | Regexes on user input are linear: email `^[^\s@]+@[^\s@]+\.[^\s@]+$`, base64 data-URL, `DATE_PATTERN`, `ID_PATTERN`, `^\d{8,14}$`, `fontFile`, normalisation `replace`s. No nested quantifiers. |
| IDOR | None found | Every account/sync/export query filters by `userId` derived from the hashed session token (`app.mjs:101-103,201-216`; `sqlite.mjs` statements). Live: export and sync without session → 401. |
| Method confusion | Handled | `routeMethods` rejects wrong verbs with 405; live HEAD `/api/health` 405, PUT `/api/sync` 405, DELETE `/api/auth/logout` 405, GET `/api/auth/logout` 405; OPTIONS → 415 (non-GET requires Origin + JSON; no CORS headers returned). |
| Path traversal / static | Blocked | Allow-list + normalise + strip + 404 (probed `/.env`, `/..%2f.env`, `/%2e%2e%2f.env`, `/fonts/..%2f..%2f.env`, `/fonts/Archivo-OFL.txt`, `//api/health` → 404). Font regex cannot escape `fonts/`. |
| Cache poisoning | Low residue | No shared cache in the app; `Host` never reflected into bodies/headers/links; JSON is `no-store`; 404 has no cache header. Static identity responses omit `Vary` and share the gzip ETag (folded into RT-7). |
| Request smuggling / framing | Node defaults | `readJson` pre-checks declared size then enforces streamed size; Node rejects conflicting CL/TE; 20 KB header → 431; timeouts 10 s headers / 30 s request / 5 s keep-alive (`server.mjs:30-33`). No proxy in the app. |
| Proxy trust | Config-dependent findings | Live probe shows `TRUST_PROXY=false` today (XFF ignored: 5×401 then 429 on same email; different XFF still 429). Code takes the **first** XFF hop when enabled (RT-1, RT-2). |
| SQL injection | None found | Every statement is prepared; the only interpolation is the fixed `CACHE_TABLES` map and integer schema version (`sqlite.mjs:65-69,126,215-223`). |
| Header injection / open redirect | None found | `x-request-id` is a UUID; no `Location` header or redirect anywhere; `Origin` and `Host` never echoed. |
| SSRF | None found | Fixed HTTPS hosts; barcode regex-guarded and `encodeURIComponent`; FDC query in JSON body not URL; Gemini model sanitised. |
| XSS sinks (frontend) | None found | No `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/`new Function` in shipped JS; DOM built with `createElement`/`textContent`/`.value`; one static JSON-LD data block; no third-party scripts or styles. `img-src 'self' data: blob:` only loads blob previews of chosen files into `<img>` (SVG scripts do not run in `<img>`), and no user file is ever stored or re-served by the server. |
| Export data | Own data only | `{app, version, exportedAt, account:{email,createdAt}, weighIns, meals}` incl. tombstones; `no-store`; requires session. |
| Error messages / stacks | Clean | One catch block; ≥500 without code → generic message; provider messages are static. Operator hints leak `.env`/API-key wording (RT-8). Server-level catch logs the full error locally only. |
| Logs | Clean | JSON line: time, requestId, method, pathname, status, ms, hashed IP, signedIn, error code; no bodies, emails, tokens, photos. |
| Secrets in repo/history | Clean | `git log --all --name-only` path grep matched only `.env.example` and `src/db/sqlite.mjs`; `git log --all -p -S 'AIza'` matched only `docs/SECURITY-AUDIT.md`; `.env.example` values blank; 17 commits; `.env` untracked and ignored; `.dockerignore` excludes it. |
| Dependency surface | Zero | `package.json` has no dependencies; Node v24.13.1; supply chain is the runtime + stdlib only. |

---

## 4. Findings

Severity key: Critical / High / Medium / Low / Info. "Known?" references `docs/SECURITY-AUDIT.md` §E (R1–R18) and the AUD register.

| ID | Sev | Location | Attack scenario | Evidence | Minimal fix | Known? |
|---|---|---|---|---|---|---|
| RT-1 | Medium | `src/http/respond.mjs:97-103` | With `TRUST_PROXY=true` behind an append-style proxy (e.g. nginx `$proxy_add_x_forwarded_for`, per S23), the client-supplied left prefix of `X-Forwarded-For` is used as the rate-limit key. An attacker rotates it to bypass scan/search/barcode/auth limits, the per-email+IP 5/15 min login brake, and to insert unlimited distinct keys into the limiter Maps (15-minute window) for memory growth. | Code takes `.split(',')[0]`; Caddy overwrites `X-Forwarded-*` by default (S22) so the repo's Caddy recipe is safe, nginx-style proxies append. ASVS V4.1.3 (S3): intermediary-set headers must not be end-user overridable. | Take the right-most entry (single trusted proxy) or a configured hop count, validate with `net.isIP`, cap XFF length; document that the proxy must overwrite XFF. Add a unit test for `clientIp`. | No (AUD-23 only notes the flag exists) |
| RT-2 | Medium | `src/http/respond.mjs:97-103`, `src/app.mjs:29-36,160-171` | Deployment behind a TLS proxy with `TRUST_PROXY` left `false` (the default; a very plausible launch config since `compose.yaml` puts Caddy in front) makes every client share the proxy's socket address. Then `authLimiter` (30/15 min) is a global cap on register/login/password/delete, and 5 bad logins for a victim's email from anyone lock that email for **all** users for 15 min (the per-`email\|ip` key collapses to `email\|<proxy-ip>`). | Live probe (server today): 5 failed logins for a non-existent email → 6th `429 RATE_LIMITED`, and a 7th with a different `X-Forwarded-For` still `429`, confirming `TRUST_PROXY=false` and XFF ignored. Code: `clientIp` falls back to `request.socket.remoteAddress`. | Fail loudly or warn at startup when an `https` origin (or non-loopback bind) is combined with `trustProxy=false`; add a `TRUST_PROXY_HOPS`/trusted-peer check; document the pair `TLS_TERMINATED=true` + `TRUST_PROXY=true` as one switch in `.env.example`, README and `compose.yaml`. | No |
| RT-3 | Medium | `src/app.mjs:129-136` | Anyone (curl, not just a browser; `Origin` is a self-set header outside browsers) sends `POST /api/meal-scan` with `{"image":"x"}`. The per-IP limiter and the **global** `dailyScans` counter are charged before JSON parsing, image validation or the Gemini call. 5 invalid calls/min per IP burn the global daily quota (default 100) in ~20 min from one IP, turning the photo feature off for every user until midnight, with no Gemini spend. | Code order: `guard(scanLimiter)` → `dailyScans.take()` → `readJson` → `providers.scanMeal` validation. Live: `{"image":"not-a-data-url"}` → `400 "Choose a JPG, PNG, or WebP food photo."` (returned after both counters were incremented). | Move cheap validation (image is a string matching the data-URL prefix and base64 length cap) before `dailyScans.take()`, or charge the daily cap only after validation succeeds; make the cap per-IP (e.g. `maxDailyScans` per IP plus a larger global ceiling). | Partly (R13 covers global cap, not pre-validation charging) |
| RT-4 | Medium | `src/services/sync.mjs:116-117, 143-154`; `src/db/sqlite.mjs:185-192, 294-300`; `src/app.mjs:201-210` | A self-registered user fills one account toward the allowed 5,000 meals × 32 KB payload (~160 MB; 256 KB/request at 60 syncs/min ≈ 640 requests, ~11 min). Every later `/api/sync` calls `db.meals.list(userId)` and `JSON.parse`s every payload synchronously inside `BEGIN IMMEDIATE`, and `/api/account/export` (no limiter) `JSON.stringify`s the whole account. Repeated calls stall the single event loop / block SQLite writes for all users; 2 concurrent syncs also queue on the single writer. | `MAX_MEALS = 5000`, `MAX_MEAL_BYTES = 32 * 1024` (`sync.mjs:4-6`); `mealList` selects `payload` for all rows, `toMeal` parses each (`sqlite.mjs:94-103,185-188`); export has no `guard(...)`. ASVS V2.4.1: anti-automation against costly calls / quota exhaustion. | Add a per-user total-bytes cap (e.g. 5 MB) checked in the sync transaction; lower `MAX_MEALS`/`MAX_MEAL_BYTES` if product allows; rate-limit `/api/account/export`; in sync compare incoming rows against SQL-side `updated_at` instead of parsing all payloads. | No |
| RT-5 | Low | `src/services/sync.mjs:61-78` | Synced meal `items` are stored and fanned out to every signed-in device of the account with no shape validation (any JSON value or nesting up to 50 entries / 32 KB). Not an XSS as the code stands (renderers use `textContent`/`.value`/`setAttribute`, `account.js` uses null-prototype maps), but arbitrary objects are persisted and re-rendered; non-numeric fields can yield `NaN` totals or odd rows on other devices. | `readMeal` checks only `Array.isArray`, length ≤50 and byte size; `payload` is `JSON.stringify(items)` verbatim. | Validate each item as a plain object: `name`/`foodSearch` strings (≤120), finite bounds for grams/kcal/macros, `id` pattern; reject or drop unknown keys. | No |
| RT-6 | Low | `src/services/auth.mjs:13-17, 57-61` | Password hashes use scrypt N=32768 (2^15). Offline cracking of a leaked DB/backup is ~4× cheaper than the OWASP Cheat Sheet scrypt minimum (S8: N≥2^17, r=8, p=1). Online guessing is dominated by the throttle, not N. | `SCRYPT_N = 32768`; OWASP S8 text quoted in §1; verify already accepts up to `MAX_SCRYPT_N = 131072` and rehashes at login (`auth.mjs:77-80,150-156`). | Raise `SCRYPT_N` to 65536 (≈64 MiB per hash) or 131072 (≈128 MiB; with libuv's default 4-thread pool could transiently use ~512 MiB, check the host memory budget), keep verify bounds and online rehash. | No (R8 only covers scrypt vs Argon2id) |
| RT-7 | Low | `src/http/static.mjs:37-52` | (a) `content-length` is written to the `headers` object **after** `response.writeHead(200, headers)`, so it is never sent; every 200 asset is chunked (no length, weaker for download/progress and caching). (b) `vary: accept-encoding` is set only on gzip responses and the strong ETag is the same for identity and gzip bodies, so a shared cache/CDN placed in front could mis-revalidate. | Live `HEAD /` → 200 with CSP/ETag/`cache-control: no-cache` and no `content-length`; `GET /index.html` → `Transfer-Encoding: chunked`. Code lines 45-52. | Set `content-length` before `writeHead`; always set `Vary: Accept-Encoding` on compressible assets or use a weak/encoding-specific ETag (e.g. append `-gzip`). | No |
| RT-8 | Low | `src/providers/fdc.mjs:46`, `src/providers/gemini.mjs:51`, `src/app.mjs:109-127` | Unauthenticated `/api/health` and `/api/ready` disclose which providers are configured and the Gemini model name (fingers a staging/new deployment and its AI stack). Provider failures echo operator hints to end users ("Check the key in .env", "Check the API key"). No secret value is exposed. | Live `/api/health` → `{"ok":true,"geminiConfigured":true,"nutritionConfigured":true,"fdcConfigured":true,"model":"gemini-3.8-flash"}`. | Keep public responses to `{ok}` / `{ok, database}` (the frontend only needs `ok`, `geminiConfigured`, `nutritionConfigured` for the scanner UI; a boolean is acceptable, the model name is not needed); move key/config hints into server logs and keep client messages generic with the existing error codes. | No (AUD-01..23 do not mention `/api/health` fields) |
| RT-9 | Low | `account.js:255-266` | Edge case of AUD-07: if `fitcalc-sync-meta` is missing/lost while local weigh-ins or meals remain (e.g. only that key is evicted or removed by hand), the next sign-in by a **different** account takes the `else baseline(user.email, true)` branch and uploads the leftover records with no confirmation. | `startSession`: confirmation branch requires `stored && (...)`; the fallback always sets `upload = true`. | Prompt whenever `readArray(weightKey).length || readArray(mealKey).length` is non-zero and `stored?.user !== user.email`; only auto-upload when there is nothing local to leak. | Partly (AUD-07 fixed the normal path) |
| RT-10 | Low | `src/db/sqlite.mjs:225-230, 333-349` | `barcode_cache` and `search_cache` are pruned only once at process open. In a long-running deployment with varied barcodes/queries (up to 20 + 30 unique lookups/min per IP), the SQLite file grows without a runtime TTL sweep; each row carries the full provider payload. | Comment line 225: "One-time prune at open; no timer"; `cache.set` always inserts/replaces without pruning. | Prune opportunistically (e.g. when `Date.now() - lastPrune > 60 min` inside `cache.set`, using the existing `PRUNE_MS` cutoffs). | No |
| RT-11 | Info | `src/http/respond.mjs:79-95` | Session cookie name lacks a `__Host-`/`__Secure-` prefix; not exploitable as configured (host-only cookie, no `Domain`, no subdomains assumed, no HTTP/HTTPS mix when `TLS_TERMINATED=true`). Not a finding against current behaviour, a hardening gap against ASVS 5.0 V3.3.1/V3.3.3 (S3) and the Session Management Cheat Sheet `__Host-` recommendation (S4). | Cookie is `fitcalc_session=…; HttpOnly; Path=/; SameSite=Lax[; Secure]`. | When `tlsTerminated`, set `__Host-fitcalc_session` with `Secure; Path=/` (clear both names on logout for a transition); optionally add `Clear-Site-Data: "cache"` on logout. | No |
| RT-12 | Info | `src/services/auth.mjs:122-137, 139-149`; `src/app.mjs:152-171` | Account-existence enumeration: register returns 409 for an existing email before hashing (fast), new email runs scrypt (slow); login with an unknown email runs the dummy hash at N=32768 while a legacy stored hash at N=16384 verifies ~2× faster on first hit. | Code as cited; live `register` not exercised (no accounts created). | Already documented; close with email verification/generic responses (R1/R11) and, if desired, a dummy hash matching the incoming stored cost or immediate rehash. | Yes (R11, R15) |

**Checked and found not exploitable (no finding):** CSRF tokens not needed for the current cookie policy (Origin allow-list + JSON-only + SameSite=Lax + no GET state change, consistent with S6 and ASVS V3.5.1–V3.5.3; keep R4 as is); session fixation; logout CSRF; IDOR; SQL injection; SSRF; static path traversal on Windows incl. backslash/encoded/double-slash forms; ReDoS; header injection; open redirect; CORS (no `Access-Control-Allow-Origin` ever sent); XSS sinks; secrets in git history; dependency surface. Dead code noticed but untouched: `sessions.deleteOthers` / `sessionDeleteOthers` (`sqlite.mjs:160-162,271-273`) is unused; only the current user's session is kept via delete-all + new session.

### Live probe log (2026-12-18, ~13:32 UTC, `http://127.0.0.1:4173`)

| Probe | Result |
|---|---|
| `GET /api/health` | 200; CSP, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(self), microphone=(), geolocation=()`, `cross-origin-opener-policy: same-origin`, `cross-origin-resource-policy: same-origin`, `x-request-id`; body `{"ok":true,"geminiConfigured":true,"nutritionConfigured":true,"fdcConfigured":true,"model":"gemini-3.8-flash"}` |
| `GET /api/ready` | 200 `{"ok":true,"database":true,"geminiConfigured":true,"fdcConfigured":true}` |
| `GET /.env`, `/..%2f.env`, `/%2e%2e%2f.env`, `/fonts/..%2f..%2f.env`, `/fonts/Archivo-OFL.txt`, `//api/health`, `/api/nope` | 404 `{"error":"Not found."}` (first four with full security headers) |
| `HEAD /` | 200; security headers, `etag`, `cache-control: no-cache`; **no `content-length`** |
| `GET /index.html?x=1` | 200; `transfer-encoding: chunked`; no `content-length` |
| `GET /fonts/archivo-latin.woff2` | 200, 25,660 bytes |
| `POST /api/product-lookup` without `Origin` | 403 `ORIGIN_NOT_ALLOWED` |
| same with `Origin: https://evil.example` | 403 `ORIGIN_NOT_ALLOWED` |
| same with `Origin: http://127.0.0.1:4173/` (trailing slash) | 403 `ORIGIN_NOT_ALLOWED` |
| `POST /api/product-lookup` `Origin` ok + `content-type: text/plain` / `application/jsonx` | 415 `UNSUPPORTED_MEDIA_TYPE` |
| `POST /api/product-lookup` bodies `[]`, `null`, `{bad` | 400 (`Send a JSON object.` / `Send a JSON object.` / `Send a valid JSON request.`) |
| `POST /api/product-lookup` `{"barcode":{"__proto__":{"x":1}},"__proto__":{"polluted":true}}` | 400 `Enter a valid 8–14 digit barcode.` |
| `POST /api/product-lookup` `{"barcode":"abc/../../x?y=1"}` | 400 `Enter a valid 8–14 digit barcode.` |
| `POST /api/product-lookup` 9 KB body | 413 |
| `POST /api/meal-scan` `{"image":"not-a-data-url","notes":"x"}` with allow-listed Origin | 400 `Choose a JPG, PNG, or WebP food photo.` (after limiter + daily cap) |
| `OPTIONS /api/sync` with Origin + `Access-Control-Request-Method: POST` | 415, no CORS headers |
| `HEAD /api/health`, `GET /api/auth/logout`, `DELETE /api/auth/logout`, `PUT /api/sync` | 405 |
| `GET /api/account/export` (no session) | 401 `UNAUTHENTICATED` |
| `POST /api/sync` (no session / fake cookie `fitcalc_session=abc; __proto__=x; constructor=y`) | 401 `UNAUTHENTICATED` |
| `POST /api/auth/logout` with `content-type: application/json; charset=utf-8` | 200 `{"ok":true}` + `set-cookie: fitcalc_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0` (no `Secure`, because TLS flag is off) |
| `GET /api/food-search?q=a` / 61-char `q` | 400 `Search needs 2–60 characters.` |
| `GET /api/food-search?q=dosa` | 200 with 2 Katori + 2 USDA candidates (normal provider response; cached `search_cache` row created) |
| Header `X-Pad` 20 KB | 431 (Node default header limit) |
| 5× failed login for a non-existent email, `X-Forwarded-For: 10.9.9.1` | 5×401, 6th → 429 `RATE_LIMITED`; 7th with `X-Forwarded-For: 10.9.9.2` → 429 (XFF ignored → `TRUST_PROXY=false` live) |

Side effects of probing: one in-memory daily-scan slot consumed (invalid-image probe), one cached FDC search row ("dosa"), a 15-minute login-attempt bucket for a non-existent `@example.invalid` address. No accounts, rows or files were created or modified otherwise.

---

## 5. Top 10 prioritized fixes for a public launch

1. **Make proxy trust explicit and safe** (RT-1, RT-2): parse the right-most XFF hop or configured hop count, validate with `net.isIP`; emit a startup warning when an `https`/non-loopback deployment runs with `TRUST_PROXY=false`; document `TLS_TERMINATED=true` + `TRUST_PROXY=true` as a pair in `.env.example`, README and `compose.yaml`. Add tests for both proxy modes.
2. **Bound per-account sync storage and rate-limit export** (RT-4): total-bytes cap per user, limiter on `/api/account/export`, stop loading/parsing all meal payloads on every sync (SQL-side `updated_at` comparison or content hash).
3. **Validate before charging the scan quota; de-globalise the daily cap** (RT-3): cheap image-prefix/size check before `dailyScans.take()`; per-IP daily quota with a separate global ceiling.
4. **Raise scrypt work factor toward OWASP minimum** (RT-6): N=65536 (or 131072 if host RAM allows), keep verify bounds + login rehash; measure login latency before and after.
5. **Validate synced meal `items`** (RT-5): bounded plain-object schema server-side; keeps cross-device data predictable and shrinks RT-4's worst case.
6. **Prune provider caches at runtime** (RT-10): opportunistic prune inside `cache.set` using existing `PRUNE_MS`.
7. **Fix static response headers** (RT-7): `content-length` before `writeHead`, `Vary: Accept-Encoding` on every compressible asset, encoding-specific ETag.
8. **Reduce unauthenticated fingerprinting** (RT-8): drop the model name (and unnecessary config booleans) from `/api/health` / `/api/ready`; replace "Check the key in .env"/"Check the API key" with generic client messages.
9. **Close the client sync edge case** (RT-9): prompt whenever local records exist and the stored sync meta belongs to another user or is absent.
10. **Operational items already listed as residual but launch-blocking** (R1/R2/R5/R6/R7): email verification + password reset provider, verified TLS termination with `Secure` cookie and HSTS, built-and-tested container, scheduled backups with one restore drill, plus CI running `npm test`. Use `__Host-` cookie prefix once TLS is on (RT-11).

---

## 6. Not verified / limits of this review

- No accounts were created, so authenticated routes (`/api/sync` limits, export size, sync pagination over real rows, IDOR between two live accounts, register 409 timing) were verified by code reading only, not live. The prior audit's tests cover these paths with in-memory databases.
- Real Gemini, USDA and Open Food Facts responses were not exercised beyond one cached `food-search` call; provider-side behaviours (e.g. oversized OFF `product_name`, upstream latency) were not tested live.
- `TRUST_PROXY=true` behaviour was not run against the live server (it runs with the flag off); RT-1 is derived from the code path plus proxy documentation (S22, S23).
- No load/soak test was run; RT-4's storage and timing figures are arithmetic from the configured caps, not measured.
- Docker build, TLS termination, HSTS emission, `Secure` cookie under TLS, and backup restore were not executed here.
- Browser-only behaviours (strict-CSP handling of the inline `application/ld+json` data block, camera capture flow, localStorage quotas, print layout) were not run in a browser by this subagent.
- Web search was unavailable (HTTP 402) and `cronometer.com/pricing/` returned 404; competitor observations are limited to the four pages fetched and to the text visible in their HTML without JavaScript execution (C3's prices may be localised/rendered dynamically).
- `.env` was deliberately not read; live config facts (`TRUST_PROXY=false`, `TLS_TERMINATED` off, keys configured) come from response behaviour only.

---

## 7. Resolution status (added after the hardening pass, 2026-12-18)

Every finding above was re-checked against the current tree. Tests referenced are in `test/` or the browser suites listed in `docs/LOAD-TEST.md` / README.

| ID | Status | What changed | Verification |
|---|---|---|---|
| RT-1 | **Fixed** | `clientIp` now takes the right-most valid `X-Forwarded-For` hop and validates with `net.isIP` (`src/http/respond.mjs`). | New API test: spoofed left entries still hit 429 on the 6th scan with `TRUST_PROXY=true`. |
| RT-2 | **Mitigated** | Startup warning when `TLS_TERMINATED=true` and `TRUST_PROXY=false`; `docs/DEPLOYMENT.md` documents the pair as mandatory behind a proxy. | Startup code + deployment doc. Not a hard failure (a proxy that overwrites XFF is the operator's contract). |
| RT-3 | **Fixed** | Per-IP daily scan limiter (20/day) added; daily global cap and per-IP scan quota are **refunded** if the provider rejects the request (invalid image, upstream error). | New API test: failed scan refunds the cap slot (`MAX_DAILY_SCANS=1`: 400 → 200 → 429). |
| RT-4 | **Partially fixed** | Export is rate-limited (10/min per account). Meals capped at 2,000 rows, 8 KB each, 8 MB per account. Sync still loads a user's meals per call (architecture limit; see `docs/DEPLOYMENT.md` Postgres path). | New export 429 test; sync tests pass. |
| RT-5 | **Mitigated** | Meal payload bounded to 50 items / 8 KB and stored as JSON; all renderers use `textContent` and null-prototype maps. No strict per-field item schema was added (would risk breaking existing saved meals). | Existing oversized-meal test; client-side validation from earlier audit. |
| RT-6 | **Fixed** | New hashes use scrypt **N=131072** (2^17); verification accepts 16k–131k and upgrades legacy hashes on login. | Auth tests (6/6) updated; measured ~0.28 s and ~128 MiB per hash in `docs/LOAD-TEST.md`. |
| RT-7 | **Fixed** (by backend pass) | `content-length` is set before `writeHead`, `vary: accept-encoding` is on 200 and 304, ETag is content-based. | API static negotiation/304 tests. |
| RT-8 | **Fixed** | Provider errors no longer mention `.env` or API keys; errors are generic. `/api/health` still reports configuration booleans and non-secret model id. | Provider code review; health test. |
| RT-9 | **Fixed** | `startSession` asks before uploading local records whenever local data exists, even if `fitcalc-sync-meta` is missing. | `e2e-sessions.mjs`: dialog appears, dismissed upload stays at 0 cloud rows. |
| RT-10 | **Fixed** | Provider caches are pruned opportunistically (hourly) on writes, not only at process open. | DB tests 10/10. |
| RT-11 | **Accepted** | Cookie name has no `__Host-` prefix because `Secure` is conditional on `TLS_TERMINATED`; revisit when TLS is always on. | Documented. |
| RT-12 | **Accepted** | Register 409 and timing differences remain (known R11/R15); requires email verification to close. | Documented. |

Additional hardening landed with this pass: session list / revoke-others APIs + account UI (`e2e-sessions.mjs` 10/10), request-id and security-event logging, static cache off the libuv threadpool (see `docs/LOAD-TEST.md` §3), CI workflow, deployment runbook. The 200-user login load test and its findings (per-IP NAT ceiling, distributed-guess trade-off, memory sizing) are in `docs/LOAD-TEST.md`.
