# FitCalc — Technical, Security, Performance & Accessibility Audit

**Date:** 17 Dec 2026 · **Scope:** local checkout at `18611c4` plus working tree · **Server:** `127.0.0.1:4173` (Node 24.13.1) · **Browser:** headless Chrome via CDP.

**Method:** full source read (`server.mjs`, `script.js`, `meal-scan.js`, `index.html`, `style.css`, `meal-scan.css`); scripted Chrome flows with API responses mocked (no Gemini spend); direct HTTP probes; computed-style/contrast/DOM checks; Lighthouse 13.8.0 desktop and mobile runs; `npm test`.

**Limitations:** one Lighthouse run per device, local server without compression or CDN, no real photo scan, no hardware/screen-reader testing, no `axe` run. Contrast findings from two different methods disagree where alpha/opacity is involved (see §5). Scores describe this machine, not production.

---

## 1. Architecture (verified)

- Six static files served from an explicit allowlist: `index.html`, `style.css`, `meal-scan.css`, `script.js`, `meal-scan.js`, `manifest.json` (`server.mjs:7`). Everything else → JSON 404.
- Two POST APIs: `/api/meal-scan` (Gemini identify → Katori/USDA match → totals computed from records) and `/api/product-lookup` (Open Food Facts). One GET `/api/health` (`server.mjs:298-311`).
- Client state: `localStorage` only. Verified keys: `fitcalc-theme`, `fitcalc-weight-history`, `fitcalc-meal-log-v1`, saved results record. No cookies, no analytics, no third-party JS. Google Fonts is the only third-party *request* on page load; Gemini/Open Food Facts/USDA are called only on action.
- Body limits: default JSON 3 MB; barcode 8 KB; decoded photo 2 MB (`server.mjs:28,177,309`). Outbound timeouts: Gemini 60 s, FDC 18 s, Open Food Facts 16 s.
- Server binds `127.0.0.1` by default (`server.mjs:327`), HTTP only.

## 2. What holds up

| Check | Result |
|---|---|
| `npm test` | 87/87 pass (logic + static markup/CSS assertions) |
| Console errors / failed requests / 4xx on normal load | none |
| Calculation spot check (30 M, 70 kg, 175 cm, ×1.55, −500) | BMI 22.9 · BMR 1,649 · TDEE 2,556 · target 2,056 — matches formulas |
| Metric/imperial weight conversion | 70 kg ↔ 154.3 lb; BMI 22.9 ↔ 22.8 (rounding) |
| Theme toggle + persistence | works; `aria-pressed` flips; survives reload |
| Responsive | no horizontal overflow at 1440, 390, or 320 px |
| API input validation | malformed JSON 400, empty image 400, bad barcode 400, oversized body 413, wrong method 405 |
| Static exposure | `/server.mjs`, `/.env`, `/test/...`, `/docs/...`, `/data/...` all 404; `..` traversal 404 |
| Lighthouse desktop (single run) | Performance **100**, Accessibility 100, Best Practices 100, SEO 100; FCP/LCP 529 ms; CLS 0.003; TBT 0 |
| Lighthouse mobile (single run) | Performance **99**, Accessibility 100, Best Practices 100, SEO 100; FCP/LCP 1,653 ms; CLS 0; TBT 0 |
| CDP local load | responseStart 39 ms, FCP=LCP 488 ms, DOM 375 nodes, no long tasks, CLS 0.003 |

This is a genuinely fast, low-dependency page. The problems below are correctness, trust, and edge-state problems — not a slow stack.

## 3. Server & security findings

| ID | Finding | Evidence | Severity |
|---|---|---|---|
| S1 | **No rate limit or quota on `/api/meal-scan`.** Every accepted request can spend Gemini tokens. A public deploy is an open wallet. | Absent from `server.mjs`; no per-IP/day counter, no cap | High if deployed publicly |
| S2 | **No `Origin` or `Content-Type` check.** `curl`-style `text/plain` POST with a JSON body was accepted and executed a real lookup. Any web page can POST to `http://127.0.0.1:4173` while the local server runs (response unreadable cross-origin, but the request executes). | Probe: `text/plain` POST → OFF lookup ran; `readJson` never checks headers (`server.mjs:28-40`) | Medium (local), High (if bound publicly) |
| S3 | **Missing security headers:** no `Content-Security-Policy`, `frame-ancestors`/`X-Frame-Options`, `Referrer-Policy`, or `Permissions-Policy`. Only `x-content-type-options: nosniff` is set (`server.mjs:24,318`). | HTTP probe headers | Medium |
| S4 | **No compression and short asset caching.** HTML 31 KB, CSS 35 KB, JS 53 KB all sent uncompressed; CSS/JS cached 300 s, HTML `no-cache`. | Probe: no `content-encoding`; Lighthouse `cache-insight`, `document-latency-insight` half-score | Low (local), Medium (production) |
| S5 | `/api/health` discloses which keys are configured and the model name. | `server.mjs:298-305`; live body verified | Low |
| S6 | **FDC key travels in the query string** because the USDA API requires `api_key`. Not a code flaw, but proxies/logs must not record full URLs. | `server.mjs:133` | Low |
| S7 | No request logging or audit trail; only 5xx errors log a code, no path/ID. Debugging production failures will be guesswork. | `server.mjs:329-334` | Low |
| S8 | Client hint says “up to 12 MB”, server caps the decoded photo at 2 MB. The client resizes before upload, so the user-facing promise is effectively “we shrink it”; the wording still mismatches the enforced limit. | `index.html:210` vs `server.mjs:177`; `meal-scan.js:104-127` | Low (copy accuracy) |
| S9 | Photo/notes are sent to Gemini; barcode to Open Food Facts; fonts to Google. The hero claim “everything stays on this device” is factually wrong. | `server.mjs:181-188,251`; `index.html:19-21,46` | High (trust) |

No SQL/NoSQL injection surface, no shell execution, no user-supplied filesystem paths reachable, no `eval` of API content. The static allowlist and `.env` exclusion are correct.

## 4. Client defects reproduced live

Each item below was reproduced in a scripted Chrome session, not inferred.

| ID | Defect | Reproduction / measured result | Cause |
|---|---|---|---|
| F1 | **Empty submit gives a misleading error and no field guidance.** Error reads “This adult calculator is for ages 18 to 100.” even with every field empty. Zero inline field errors, zero `aria-invalid`, focus stays on `<body>`, selected fields not marked. | Submit empty form → `error-text` age message; `.field-error.visible` = 0; `aria-invalid` = 0; `activeElement` = BODY | `validate()` returns first problem only; `showError()` writes banner and scrolls (`script.js:81-104,200-204`); no JS ever adds `.visible` |
| F2 | **“Goal pace” is shown and enabled for Maintenance**, defaulting to 500 kcal/day, although maintenance ignores it. | Goal = Maintenance → `#adjustment-group` display `flex`, value `500`, not disabled | `index.html:151-158`; no toggle in `script.js`; change forced to 0 (`script.js:122`) |
| F3 | **Results stay in the old units after switching units.** With results shown, switching to Imperial leaves the reference weight range as “56.7 kg–76.3 kg”; only a re-submit updates it to “125.3 lb–168.6 lb”. | Toggle then read `#healthy-weight-range` | `setUnit()` converts inputs only (`script.js:42-77`); no re-render |
| F4 | **5 ft 12 in is accepted** even though the input says max 11. | Set 5 ft 12 in → valid result, BMI 20.9 (i.e. 6 ft) | Validation checks only total cm (`script.js:97,109`); converter can also emit 12 in via `Math.round(total % 12)` (`script.js:52`) |
| F5 | **“Clear scan” replaces the status line with `[object PointerEvent]`.** | Click `#meal-clear-draft` → `#meal-service-status` text = `[object PointerEvent]` | Listener passes the click event as `message` (`meal-scan.js:395` → `310-324`) |
| F6 | **Share text and title say “FitCalc Pro”**, a name that appears nowhere in the UI. | Source read; share payload `My FitCalc Pro estimate…`, title `My FitCalc Pro estimate` | `script.js:230-233` |
| F7 | **Print prints the whole page, not the summary.** In print emulation with results shown: hero H1, calculator form (`display:grid`), meal section + status + daily log, progress, calibration panel and footer are all visible; printed height 2,759 px. | CDP `Emulation.setEmulatedMedia({media:'print'})` + computed display | Print block hides only selected rows (`style.css:686-694`) |
| F8 | **Printing while in dark theme loses contrast.** `--ink-faint` is not reset for print: `.data-label` renders `#9aa294` on white ≈ **2.64:1**. Light-theme print (`#5f6a60` on white ≈ 5.6:1) passes. | Compute contrast from measured computed colours | Print sets `body` colours but not custom properties (`style.css:686-694`) |
| F9 | **System dark mode is ignored.** With `prefers-color-scheme: dark` emulated, the page stays light (`data-theme="light"`). Theme is manual + `localStorage` only. | CDP media feature emulation | No `prefers-color-scheme` rule; hard-coded `data-theme` (`index.html:2`) |
| F10 | **Calibration silently reverts.** After “Use this for my targets”, logging any weight discards the calibrated TDEE and returns to formula, with no prompt. | Source read: submit handler resets `tdeeSource`, deletes `calibration`, re-renders (`script.js:345-365`) | Deliberate but undisclosed behaviour |
| F11 | **Meal log is today-only** while entries persist with dates forever; no history, edit-after-add, undo, or clear-all. Empty state calls a today view “history”. | Source read (`meal-scan.js:40-46,274-299`); live add-to-today works | Rendering filters `date === today` |
| F12 | **Weight history shows only the last 7 entries** but the summary counts all. Measured: summary “8 weigh-ins”, 7 rows. | Seeded 8 entries across 16 days, reloaded | `history.slice(-7)` (`script.js:330`) with no “latest 7” label |
| F13 | **The calorie range stops matching the total after editing grams.** Range still read “Likely 352–528 kcal” when the total had changed to 500. | Mocked meal, edit item grams 150→200 | Range derives from the original Gemini portion range (`meal-scan.js:232-240`) |
| F14 | **Editing a food name does not change the nutrition match.** “Food in frame” edits only the display name; candidates stay from the server response. | Source read (`meal-scan.js:146-149`); live candidate select unchanged | No re-query or “change match” control |
| F15 | **Invalid weight submit gives only a transient toast.** No inline error, no field state, and the previous toast (“Your estimate is ready.”) is what a screen reader may still read. | Mocked flow: rows unchanged, no inline alert; toast text stale within 3.5 s window | `toast()` + `return` (`script.js:349`); no `aria-invalid` |

## 5. Accessibility

| Check | Result |
|---|---|
| Lighthouse accessibility | **100** desktop and mobile |
| Lighthouse binary failure | `label-content-name-mismatch`: the theme toggle’s accessible name (“Switch to dark theme”) does not contain its visible label (“Dark”); same pattern on Print/Share (`aria-label="Print results"` vs visible “Print”) |
| Landmarks / headings | 1 `header`, `nav`, `main`, `footer`; exactly one H1; no heading-level skips |
| Labels | every `input/select/textarea` has a `<label>` or accessible name; all `aria-*` references resolve |
| Duplicate IDs | none |
| Skip link | **missing** (page is 6,352 px tall on mobile) |
| Radio group | `role="radiogroup"` with two `role="radio"` buttons; both `tabIndex=0`; **ArrowRight does not move selection** (measured) — native radio keyboard pattern not implemented |
| Touch targets (measured) | Print/Share/Export CSV/Clear history are **22 px high**; disclosure summaries **19–21 px**; inline links 14 px; “Remove” meal control 11 px text. WCAG 2.2 AA minimum is 24×24 (inline links in prose are exempt; buttons are not) |
| Contrast — computed text-node scan (alpha-unaware) | 0 failures in light results and dark results |
| Contrast — independent CSS computation (alpha-aware) | `::placeholder` (`--ink-faint` at .8) ≈ 3.43:1 light; target-row small/note (`--accent` at .82) ≈ 3.97:1 light, 4.42:1 dark — all below 4.5:1. **Needs an axe/colour-picker confirmation before being treated as fact.** |
| Focus indicator | `:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px }` exists (`style.css:626`); programmatic focus does not trigger it (expected). Keyboard path not screen-reader tested. |
| Reduced motion | CSS honours it (`scroll-behavior:auto`, transitions .01ms), **but `showError()` passes `behavior:'smooth'` from JS**, overriding it (`script.js:84`); the results scroll does check reduced motion (`script.js:208`) |
| Field errors | structurally present but never shown/associated (F1); `role="alert"` banner exists, `aria-live="polite"` |
| Print | dark-theme colour contrast failure (F8); other content prints correctly |

**Verdict:** automated score 100 is real but not the whole story. The error-recovery path (F1), keyboard radio pattern, 22 px text buttons, missing skip link, and label/name mismatches are the gaps that matter to actual users.

## 6. Performance

- **Transfer:** HTML 31,461 B · `style.css` 24,241 B · `meal-scan.css` 11,148 B · `script.js` 29,019 B · `meal-scan.js` 24,250 B · `manifest.json` 1,077 B ≈ **121 KB uncompressed** plus Google Fonts CSS and font binaries.
- **Fonts:** Newsreader (400, 400 italic, 500) + Archivo (400, 500, 600); 5 faces loaded. Render-blocking stylesheet from `fonts.googleapis.com` is the largest remaining external dependency and the only third-party request on load.
- **Local CDP:** FCP/LCP 488 ms, CLS 0.003, no long tasks, fonts resolved before first paint completion.
- **Lighthouse:** desktop 100 (FCP/LCP 529 ms), mobile 99 (FCP/LCP 1,653 ms). Remaining audit deductions: unminified CSS/JS, unused CSS, cache policy, render-blocking resources, network dependency tree.
- **Not measured:** real 4G/3G cold load, INP during scan flows (mocked responses return instantly), Gemini latency (60 s timeout, no loading state in UI — see UX-21), memory on low-end phones.

Performance is not the redesign lever. **Do not add a framework, animation library, or icon package.**

## 7. Data flow truth (what a privacy statement may say)

| Action | What leaves the device | Where |
|---|---|---|
| Page load | IP, user agent, referrer (default) | FitCalc server; Google Fonts |
| Calculate | nothing | browser only |
| Weight log / meals after save | nothing | `localStorage` on this device |
| Photo scan | compressed photo + note + food-search terms | FitCalc server → Google Gemini; terms → USDA FDC (if keyed) |
| Barcode lookup | 8–14 digit barcode | FitCalc server → Open Food Facts (with UA string) |
| Theme toggle | nothing | `localStorage` |
| `/api/health` | nothing | config booleans + model name returned |

No analytics, ads, fingerprinting, or accounts exist. That is a real, defensible advantage — but only if the copy states it accurately.

## 8. Prioritised technical actions (no code changed in this audit)

**P0 — correctness and trust**
1. F1: validate all fields, show inline errors, set `aria-invalid`, focus first invalid field, linked error summary, reduced-motion scroll.
2. F3/F4/F2: re-render or mark results stale on unit change; reject inches ≥12; hide pace unless a directional goal is selected.
3. F5/F6: fix the Clear-scan event argument; unify “FitCalc” brand in share.
4. F7/F8: print-only summary node; reset tokens for print; verify dark print.
5. S9: rewrite privacy claims to match §7, at the point of upload.

**P1 — hardening and reach**
6. S1/S2/S3: per-IP scan cap, `Origin` + `Content-Type` checks, CSP/frame/referrer/permissions headers.
7. Self-host or subset fonts; enable gzip/brotli and long-cache hashed assets in production.
8. Skip link, 24 px minimum targets (44 px for destructive actions), radio arrow keys, fix label/name mismatch, honour system theme, aria-live error announcements.

**P2 — product depth**
9. Meal history with edit/delete/undo and recents (today-only is the retention ceiling).
10. Calibration: progress meter, intake helper, explicit re-apply after new weigh-in, import as well as export.
11. PWA: real 192/512 icons + service worker, or remove install expectations.
12. Add `axe` + Lighthouse CI and a small DOM smoke test; the current 87 tests pass while F1–F15 exist.

**P3 — polish**
13. Minify/prune unused CSS; request logging with request IDs; optional self-hosted analytics counters (privacy-safe, aggregate only).

## 9. Evidence log

- `node test/fitcalc.test.js` → 87 passed, 0 failed.
- HTTP probes (`/`, `/api/health`, static allowlist, malformed JSON, wrong method, oversized body, `text/plain` POST, traversal) → results in §2/§3.
- CDP flows at 1440/390/320 px: empty and invalid submits, valid calculation, maintenance pace, unit switches, reset, radio keyboard, weight log + seeded 8-entry calibration, theme persistence, mocked meal scan + barcode, mobile overflow, print emulation (light/dark).
- Lighthouse 13.8.0, desktop and mobile, single run each; JSON kept in the local temp folder, not committed.
- All findings are reproducible against the current working tree; line numbers refer to that tree.
