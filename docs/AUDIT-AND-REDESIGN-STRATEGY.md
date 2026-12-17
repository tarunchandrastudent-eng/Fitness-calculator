# FitCalc — Master Audit & Redesign Strategy

**Audit date:** 16–17 Dec 2026 · **Build audited:** local `18611c4` + working tree, served at `127.0.0.1:4173`
**Evidence base:** [`docs/research/competitors.md`](research/competitors.md) · [`docs/research/pain-points.md`](research/pain-points.md) · [`docs/research/ux-content-audit.md`](research/ux-content-audit.md) · [`docs/research/technical-audit.md`](research/technical-audit.md) · live Chrome/CDP measurements · Lighthouse 13.8.0 · `npm test` (87/87)

**Status:** research and audit complete. **No site code has been changed.** Implementation waits for approval.

---

## 1. Executive summary

FitCalc is no longer a generic calculator. The "Training Almanac" interface (warm paper, oxide accent, Newsreader/Archivo, hairline ledgers) is distinctive, the nutrition model is unusually honest (the model identifies food; databases supply nutrients; the user confirms grams), and the page is fast: **Lighthouse 100 desktop / 99 mobile, LCP 529 / 1,653 ms, CLS ≤0.003, zero console errors**. The 87-test suite passes.

The product is nevertheless undermined by five things, all fixable without a new visual concept:

1. **The privacy promise is false.** The hero says "everything stays on this device", but meal photos and notes go to Gemini, barcodes to Open Food Facts, and the page requests Google Fonts. The correction sits below the upload in dense 12 px text.
2. **Error recovery is broken.** An empty submit shows an age error, no inline field messages, no `aria-invalid`, and leaves focus on `<body>`. Every `.field-error` in the markup is dead code.
3. **The scan can mislead after correction.** Editing a food name does not change its nutrition match, and the calorie range keeps describing the original portion after grams are edited.
4. **Print and share are not usable artefacts.** Print outputs the whole page (hero, forms, meal section, calibration, footer; 2,759 px tall), dark-theme printing drops label contrast to ≈2.64:1, and share text says "FitCalc Pro", a brand that does not exist.
5. **The tool lacks the safety context its audience needs.** BMI uses generic cutoffs with labels like "Normal range" and "Obesity range" for an India-first product; low targets get a passive note (1200/1500 kcal) but no real guardrail; pregnancy/eating-disorder/condition exclusions live only in the footer.

The strategic answer is **not** to chase MyFitnessPal on features. It is to be the **honest, free, no-account nutrition calculator that shows its work and can be corrected** — the exact things competitors are criticised for (paywalls on logging, ads mid-entry, uncorrectable scans, opaque goals, lost data). That position is already latent in the code; the work is to make it true.

**Recommended scope before any feature work:** P0 trust-and-correctness fixes (§19), then the core-loop improvements (results placement, live BMI, meal history/edit, calibration UX), then depth (Indian search, print summary, safety review). Do **not** add accounts, AI chat, streaks, social proof, meal plans, or a framework.

---

## 2. Existing-site audit

### 2.1 What exists

- One page, four jobs: adult BMI / BMR / TDEE / macro targets; a meal-photo scan with editable matches and a daily log; a local weight log with trend and a "calibrated maintenance" estimate; print/share.
- Static HTML/CSS/JS (≈121 KB uncompressed) plus a small Node server for Gemini, USDA FDC and Open Food Facts. No account, no cookies, no analytics, no third-party JS, no ad tech.
- Data: Katori Indian recipe dataset (63 dishes / 128 preparations, calories + macros only, CC BY 4.0), USDA FDC when keyed, Open Food Facts for barcodes.
- Brand: FitCalc; masthead sub-line "The Training Almanac · Adult nutrition estimates".
- Dark theme, reduced-motion support, visible focus style, `aria-live` status regions, semantic landmarks.

### 2.2 Measured state (17 Dec 2026)

| Dimension | Result |
|---|---|
| Tests | 87/87 pass |
| Lighthouse desktop (single run) | 100 / 100 / 100 / 100 (Perf/A11y/BP/SEO); FCP=LCP 529 ms; CLS 0.003; TBT 0 |
| Lighthouse mobile (single run) | 99 / 100 / 100 / 100; FCP=LCP 1,653 ms; CLS 0; TBT 0 |
| Console / network | no errors, no failed requests, 200s on all six assets + health |
| Responsive | no horizontal overflow at 1440 / 390 / 320 px |
| Mobile first screen | hero 59–802 px; calculator starts at 803 px; first input ≈1,030 px; submit ≈2,092 px at 390×844 |
| Page height (390 px) | 6,352 px |
| Calculation spot check | 30 M, 70 kg, 175 cm, ×1.55, −500 → BMI 22.9, BMR 1,649, TDEE 2,556, target 2,056 |
| API validation | 400 on malformed/empty input, 413 on oversize, 405 on wrong method |
| Static exposure | `.env`, `server.mjs`, `docs/`, `data/`, `test/` all 404 |

### 2.3 What to keep

- The editorial system: paper `#f6f3ea`, ink `#1a211b`, oxide `#b23a1f`, Newsreader display + Archivo UI, 1 px rules, square controls, dial + ledger results. It does not look like an AI-generated SaaS template and it should not be replaced.
- The nutrition integrity model (identification vs. data vs. confirmation) and missing-value honesty ("—" not 0).
- No account, no ads, local storage, free scan/barcode — if stated accurately.
- Plain-language labels ("Daily energy use" for TDEE; "Calories burned at rest").
- Waist-to-height thresholds (0.40–0.49 / 0.50–0.59 / 0.60+) with the BMI-under-35 caveat.
- Performance discipline: static page, no framework, no icon library.

### 2.4 What is actually broken

See §3 and §17. The highest-severity items are the false privacy claim, dead field-level validation, misleading post-edit scan state, uncorrectable name edits, whole-page print, stale units after a unit switch, and missing safety context.

---

## 3. UX/UI problems (ranked, evidence-linked)

Full findings: [`ux-content-audit.md`](research/ux-content-audit.md) (UX-01…UX-25), [`technical-audit.md`](research/technical-audit.md) (F1–F15, S1–S9). This is the working list.

| # | Problem | Evidence | Severity |
|---|---|---|---|
| 1 | Privacy claim contradicts the data flow | hero `index.html:46`; uploads `index.html:232`; Gemini/OFF/fonts in code | **Critical (trust)** |
| 2 | Field errors never shown; no focus/`aria-invalid`; wrong first message | empty submit → "ages 18–100", 0 field errors, focus BODY (CDP) | **Critical (funnel)** |
| 3 | Scan corrections can mislead: name edit doesn't rematch; range ignores edited grams | `meal-scan.js:146-149,232-240`; measured | **Critical (accuracy)** |
| 4 | Print outputs the whole page; dark print fails contrast | CDP print emulation: form/hero/meal/log/footer visible, 2,759 px; 2.64:1 label | High |
| 5 | Safety context is weak and mis-aimed: generic BMI labels, no exclusions at decision points, passive low-calorie note, dead carb warning | `script.js:87-92,182,186,195`; `index.html:418` | High |
| 6 | Section order contradicts the journey: 01 Calculator → 02 Plate → 03 Numbers; submit scrolls past the plate | `index.html:59,194,268`; measured scroll | High |
| 7 | Mobile hero fills the first screen; first input ≈1,030 px | measured 390×844 | High |
| 8 | Ten controls before the first payoff; BMI needs two | `index.html:76-191`; submit at 2,092 px | High |
| 9 | Returning users see prefilled inputs but no cue that results exist 3,300 px below; edits leave stale targets | `script.js:386-415`; measured | High |
| 10 | Meal log is today-only (stored forever); no history, edit, undo, clear-all | `meal-scan.js:40-46,274-299` | High |
| 11 | Calibration asks for average intake the app cannot provide, then silently reverts on next weigh-in | `index.html:392`; `script.js:345-365` | High |
| 12 | Goal pace visible and defaulted to 500 with Maintenance (no-op) | measured; `index.html:151-158` | High |
| 13 | Unit switch leaves rendered results in old units; 5 ft 12 in accepted | measured; `script.js:42-77,109` | High |
| 14 | Share says "FitCalc Pro"; print/share are not a usable summary | `script.js:230-233` | High |
| 15 | Brand fragments: FitCalc / "The Training Almanac" / "FitCalc Pro"; "Issue 01" implies a series that doesn't exist | `index.html:33,42`; `script.js:1,230` | Medium |
| 16 | "Clear scan" writes `[object PointerEvent]` into the status line | `meal-scan.js:395,310-324`; measured | Medium |
| 17 | 22 px text buttons, 19–21 px disclosures, 11 px "Remove"; no skip link; radio group has no arrow keys; label/name mismatch | measured; Lighthouse `label-content-name-mismatch` | Medium |
| 18 | Placeholder ≈3.43:1 and target-note ≈3.97:1 light (alpha-aware computation) | `style.css:309,479-480`; needs axe confirmation | Medium |
| 19 | System dark preference ignored; dark values leak into print | measured | Medium |
| 20 | 12 MB upload promise vs 2 MB server cap; developer-facing error copy ("Add GEMINI_API_KEY to .env") | `index.html:210`; `meal-scan.js:94-100,344` | Medium |
| 21 | Weight history silently shows only the last 7; calibration asks for 14+ days but history is today-only | `script.js:330`; measured 8 vs 7 rows | Medium |
| 22 | No About/Privacy/Contact, no licence, Katori attribution missing from footer while unused ICMR-NIN is cited | `index.html:417-425`; `README.md:48` | Medium |
| 23 | CSS duplication: five primary-button implementations, two text-button styles, split print rules, `--accent`/`--color-primary` alias | `style.css:368-391,524-533,555-564`; `meal-scan.css:59-77` | Low |
| 24 | Dead UI: `#carbs-warning`, `.btn-spinner`, `.insight-item` static strings | `script.js:182,195`; `index.html:188,361` | Low |
| 25 | PWA manifest has one 100×100 icon, no service worker → not reliably installable | `manifest.json`; `index.html:428-429` | Low |

---

## 4. Competitor shortlist and matrix

Full profiles, prices, sources and caveats: [`competitors.md`](research/competitors.md). Prices below were visible on official pages on 16 Dec 2026 unless marked unverified; **do not treat any cells as measured benchmarks** — the 1–5 scores are analyst judgments.

**Shortlist that matters:** MyFitnessPal (scale + paywall model), Cronometer (nutrition depth), Lose It! (simple tracker), Cal AI (photo-first cautionary tale), HealthifyMe (India-specific, pain-point evidence), plus indirects NHS / CDC / Calculator.net / WHO (authority calculators).

| Criterion | FitCalc | MyFitnessPal | Cronometer | Lose It! | Cal AI | HealthifyMe |
|---|---|---|---|---|---|---|
| Free at the logging moment | **Yes** (scan + barcode free) | No (scan/barcode/voice Premium) | Barcode free; photo/voice Gold | Barcode/photo Premium | Subscription for results | Paid plans |
| Account required | **No** | Yes | Yes | Yes | Yes | Yes |
| Price transparency | Free | ₹619/mo, ₹3,099/yr (seen) | $10.99/mo or $59.99/yr (seen) | Not verified | Not verified | Not verified |
| Indian food coverage | 63 dishes / 128 preps (macros only) | Large user DB; Indian depth unverified | Large DB; Indian depth unverified | Large DB; Indian depth unverified | Not verified | Indian-first (claim) |
| Scan correction | Editable matches + grams; name edit doesn't rematch | Paid; correction unverified | Paid; correction unverified | Paid; correction unverified | Correction unverified; FAQ admits wrong scans | Reviewers report uncorrectable mis-IDs |
| Data stays on device | Weight/meals yes; photo sent | No | No | No | No | No |
| Print / export | Print (broken) + weight CSV | Premium/limits | Print Report Gold; export limits | Reports Premium | PDF export (FAQ issues) | Export complaint |
| Performance / a11y measured | 99–100 Lighthouse / 100 a11y | Not measured | Not measured | Not measured | Not measured | Not measured |

**Where FitCalc is behind:** food breadth, general search, micronutrients, recipes/meal plans, device sync, native apps, community, support, brand trust, and any clinical validation.
**Where it can win:** free scan/barcode, no account, local logs, honest sources, editable portions, trend calibration, speed, and an identity that does not look like every other tracker.

---

## 5. Design references (patterns, not skins)

| Reference | Study | Do not copy |
|---|---|---|
| [Linear](https://linear.app/) | Staged workflow, outcome-first headings, restrained CTAs | Enterprise menus and feature sprawl |
| [Stripe Pricing](https://stripe.com/pricing) | Model shown plainly, progressive detail, FAQ | Dense multi-product tables |
| [Apple Health](https://www.apple.com/health/) | Privacy framing near the action, anchor nav, footnotes | Heavy media, long scroll |
| [Notion Product](https://www.notion.com/product) | One H1, consistent CTA, proof only where relevant | Logo walls as substitute for proof |
| [NHS adult BMI](https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults/) | Eligibility, "what you need", result meaning | Clinical density, consent steps |
| [CDC BMI](https://www.cdc.gov/bmi/adult-calculator/index.html) | Unit toggle, validation, print/share | Table-heavy page, dated styling |

The Almanac's own reference points are print almanacs and lab ledgers: folio numbers, rules, tabular figures, marginal notes. Keep those; drop the fake "Issue 01" series signal.

---

## 6. User pain-point research (evidence + URLs)

Full report with 120 dated App Store reviews and verbatim quotes: [`pain-points.md`](research/pain-points.md). No quote below is invented; all were retrieved 16 Dec 2026.

1. **Core logging is paywalled.** MyFitnessPal Premium lists "barcode scan, meal scan & voice logging"; Lose It! Premium lists "Barcode Scanner"/"Photo Meal Logging"; Cal AI states "FOOD SCANNING ANALYSIS RESULTS REQUIRE A SUBSCRIPTION". Sources: [MFP Premium](https://www.myfitnesspal.com/premium), [Lose It!](https://www.loseit.com/how-it-works/), [Cal AI listing](https://apps.apple.com/us/app/cal-ai-calorie-tracker/id6480417616), [Cronometer Gold](https://cronometer.com/gold/).
2. **Ads interrupt logging.** Cronometer reviews: "the next letter you type is actually a tap on the ad" (Bob with a Bob, 9 Dec 2026); "ads pop up in the middle of entering food" (B00mSt1ck22!, 13 Dec 2026). Source: [Cronometer review feed](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1145935738/sortby=mostrecent/json).
3. **Photo scans are wrong and hard to fix.** HealthifyMe: "you not able to correct name or macros if it is identified wrongly… the ai picks the same wrong one" (Sreeblr, 7 Oct 2026); "there is no option to adjust manually" (AppleuserGan, 3 Nov 2026). Source: [HealthifyMe India reviews](https://itunes.apple.com/in/rss/customerreviews/page=1/id=943712366/sortby=mostrecent/json).
4. **Search fails on near-matches.** "When I searched for 'Madeleine cookies Entenmann's,' nothing came up because the exact listing is 'Entenmann's, Ultimate Madeleines.' It needs better elastic search." (Bluedalmatian1, Cronometer, 30 Nov 2026).
5. **Clutter and hidden data.** "I can't find the daily log. App changed and it is not intuitive." (EBBIGPOPPA, MFP, 13 Dec 2026); "can't see your total log unless you click on another screen, multiple clicks for all info" (Slickreview, MFP, 13 Dec 2026). Source: [MFP review feed](https://itunes.apple.com/us/rss/customerreviews/page=1/id=341232718/sortby=mostrecent/json).
6. **Privacy and forced AI.** "I just want a food diary, not AI slop with no way to turn it off" (ray51538, MFP, 10 Dec 2026); "a data mining platform in a fancy costume, with no way to opt out" (ChaoticFeylock, MFP, 10 Dec 2026).
7. **India-specific gap.** Local dishes drive choice ("has wide range of Indian dishes as options which are missing elsewhere", e₹S, HealthifyMe, 23 Nov 2026), but branded/healthy foods can't be added and label data is wrong (Country Delight 25 g protein milk, Qwerty1_user, 28 Sep 2026). Practitioner evidence: [MyoSphere issue #3](https://github.com/CodingBunny06/MyoSphere/issues/3) on IFCT licensing, raw/cooked ambiguity and Open Food Facts provenance.
8. **Public-health caveat.** CDC: "BMI does not distinguish between fat, muscle, and bone mass" and should be read with other factors. Source: [CDC About BMI](https://www.cdc.gov/bmi/about/index.html). NICE NG246 recommends lower BMI thresholds for South Asian and other groups — exact cutoffs need clinical sign-off before display in this product: [NICE NG246](https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity).

**What this means for FitCalc:** the market has validated the demand for photo logging and simultaneously devalued it through paywalls, ads and uncorrectable guesses. The differentiators users describe wanting are free access, fast logging, editable results, understandable numbers and control over their data. FitCalc can supply all five at low cost — provided the scan is honest and correctable.

**Confidence:** pain points A1–D4 are repeated user feedback (multiple apps/reviewers); privacy demand and trend-calibration demand are **interpretation/hypothesis**, not verified requests. Reddit, Trustpilot, G2, Google Play and web search were inaccessible; the sample is 120 recent reviews, not representative.

---

## 7. Opportunity analysis

| Opportunity | Why it is real | Cost | Risk |
|---|---|---|---|
| **Own "free at the logging moment"** | Every major competitor gates barcode/photo; verified listings | Copy + discipline | API spend if abused → cap scans, never barcodes |
| **Own "correctable scan"** | Users report uncorrectable mis-IDs; FitCalc already has editable grams/candidates | Medium: rematch search, add-food, undo | Needs a small search layer; don't fake precision |
| **Own "show your work"** | Provenance and ranges are rare; Katori/USDA/OFF already carry sources | Low–medium | Ranges must be explained, not decorative |
| **Own "no account, local logs"** | Privacy backlash is explicit; no direct competitor verified with local-only mode | Low; export/import needed for backup | Data loss on cleared storage must be stated |
| **Own India-first plates** | Local-dish coverage is a stated reason to choose HealthifyMe; Katori is bundled | Medium: aliases, packaged foods | 63 dishes is narrow; don't claim "Indian food database" |
| **Own speed and calm** | Competitors are criticised for lag and clutter; this page is 99–100 Lighthouse | Protect it | No frameworks, fonts must be tamed |
| **Clinician-friendly printout** | Logs are trapped and printouts are paywalled/limited | Low; print CSS + summary | Must not imply clinical validation |

**Not opportunities (for this product, now):** 95-nutrient tracking, meal plans, fasting timers, device sync, coaching, social feeds, gamified streaks. Each requires data, support and trust FitCalc does not have.

---

## 8. Differentiation strategy

**Positioning:** *FitCalc is the free, no-account nutrition calculator that shows its work — built for plates, not for profiles.*

**Proof points (must all be true):**
1. Free scan and barcode, no account, no ads.
2. Every number has a source and a method; missing data is blank, not zero.
3. You can correct every scan before it is logged.
4. Your details, weight log and meals stay in this browser; only the photo you scan is sent, and we say so before you send it.
5. Adults 18+ only, with explicit exclusions and clinician signposting.
6. Fast on a mid-range phone; no app install.

**Defensible moat:** the combination of local-first storage, Indian recipe coverage, database-backed nutrient math and correction UX. A competitor can copy any one; copying all four while keeping subscriptions and accounts is strategically awkward.

**Voice:** plain, specific, unhurried. No "crush your goals", no "AI-powered", no fake urgency, no invented testimonials. Numbers are estimates; say so.

**Anti-scope:** no accounts, cloud sync, AI chat, streaks, leaderboards, meal plans, micronutrient expansion, native app, ads, affiliate links, or paid tier in this phase.

---

## 9. User journey maps

### 9.1 First-time visitor (current, measured)

| Stage | What they face | Risk |
|---|---|---|
| Land | Abstract H1, full-screen hero, no "free"/"Indian plate" signal | High bounce |
| Orient | Non-clickable contents; sections numbered 01 → 02 → 03 but 03 is hidden | Confusion |
| Calculate | 10 controls, 6 required; no result until submit at ≈2,092 px | High abandonment |
| Error | One banner; wrong first message; field off-screen; focus lost | Very high |
| Result | Scroll jumps past section 02; single integers; generic labels | Medium–high |
| Save/share | Print prints whole page; share says "FitCalc Pro" | Trust loss |
| Return | Inputs prefilled; saved results 3,300 px below; no cue | Recalculation missed |

### 9.2 Target journey

| Stage | Target experience | Success signal |
|---|---|---|
| Land | H1 names the job; deck states free/no-account/Indian plates; one primary CTA; hero ≤560 px on mobile | ≥4/5 testers can say what it does in 5 s |
| Orient | Clickable 01–04 contents; skip link; nav includes "Numbers" when results exist | Anchor clicks; low scroll-back |
| Calculate | Required fields first; live provisional BMI after height + weight; optional precision collapsed; inline errors with ranges and focus | Time to first result <90 s (BMI <20 s); error recovery ≥80% in 30 s |
| Result | Results directly below calculator; method + multiplier + estimate band; safety note at the number; neutral category labels | Users can name one assumption behind the target |
| Meal | Privacy line before upload; camera or gallery; "Reading plate…" + cancel; editable matches, rematch, add food; ledger of remaining macros | Scans added after correction; low abandonment >15 s |
| Trend | Separate section; unlock progress meter; sentence-form calibration; explicit re-apply after new weigh-in; export/import | ≥15% of result completers reach 7 weigh-ins |
| Return | Resume strip ("Saved 2 days ago · View targets"); stale-input notice; update button | Saved-result views; recalculation after edit |
| Share/print | One-page FitCalc summary with date, inputs, method, ranges, trend, sources, disclaimer | Print-preview pass; share rate 3–8% |

---

## 10. Sitemap / information architecture

Single page is correct for this tool. Change the order and give stateful sections stable anchors.

```
/  (single page)
├─ #top            Masthead: wordmark · Details · Numbers* · Plate · Trend · Theme
├─ #calculator     01 Your details      (required fields → optional precision)
├─ #your-numbers   02 Your numbers      (results; *nav link appears after first calculation)
├─ #meal-scan      03 The plate         (scan, barcode, draft, today's log)
├─ #trend          04 Your trend        (weight log, calibration, export/import)
├─ #data           Privacy & data       (what leaves the device; delete/export controls)
└─ footer          Sources, medical note, licence, contact
```

- Move `#results-section` above `#meal-scan`; move the weight/calibration block out of results into `#trend`.
- Renumber sections 01–04; update the contents list to real anchor links.
- Future (only if content grows): `/about.html`, `/privacy.html`; add to the server allowlist. Don't create them as decoration now.

---

## 11. Visual direction

**Keep the Almanac; sharpen it.** This is a refinement brief, not a new theme.

- **Concept:** a working field almanac — paper, rules, folio numbers, tabular figures, marginal notes. It should feel printed and deliberate, not "editorial template".
- **Palette:** paper `#f6f3ea`, deep paper `#efece0`, ink `#1a211b`, soft ink `#4f5a50`, faint ink `#5f6a60`, rule `#d6d2c4`, oxide `#b23a1f`; dark equivalents already defined. Oxide is for one live number or action per view, not for decoration.
- **Type:** Newsreader for display and numerals where appropriate; Archivo for UI and body. Tabular numerals for ledgers (`font-variant-numeric: tabular-nums`). No more than three sizes per block.
- **Layout:** 12-column grid on desktop; form in two columns with a persistent side note for method/privacy; results as a ledger, not cards. On mobile, single column with the first input visible before the fold.
- **Rules, not boxes:** 1 px hairlines; no cards, glass, shadows, gradients, glow, pill badges, fake browser chrome, generic icon sets, background grids.
- **Density:** reduce hero height on mobile; collapse "Issue 01"/contents to a compact inline strip; let the first section heading peek above the fold.
- **Illustration/photography:** none required. If an image is ever added, it must be a real product artefact (a printed summary, a plate photo with provenance), not stock lifestyle imagery.
- **Dark theme:** a true inversion, not neon; keep the oxide warm; verify every text token.
- **Print:** a separate visual mode: white paper, black ink, one accent, no navigation, no forms, no dark-theme variables.

---

## 12. Design system

### 12.1 Tokens (existing, to consolidate)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#f6f3ea` | `#151914` | page ground |
| `--paper-deep` | `#efece0` | `#1b201a` | inset bands |
| `--ink` | `#1a211b` | `#ece9dc` | primary text |
| `--ink-soft` | `#4f5a50` | `#c2c4b5` | secondary text |
| `--ink-faint` | `#5f6a60` | `#9aa294` | labels, notes |
| `--rule` | `#d6d2c4` | `#333a31` | hairlines |
| `--rule-strong` | `#b3ae9e` | `#4a5347` | emphasis rules |
| `--accent` | `#b23a1f` | `#e07a52` | live value/action |
| `--accent-ink` | `#fff8ef` | `#1a130f` | text on accent |
| `--tone-low/normal/high/obese` | blue/green/ochre/oxide | lightened equivalents | BMI context only |

Add: spacing scale `4, 8, 12, 16, 24, 32, 48, 64, 96`; radii `0` (this system is square); border width `1px`; focus ring `2px` accent + 3px offset; measure `62–72ch`; control height `44px` primary/secondary, `32px` visual / `44px` hit area for text buttons.

### 12.2 Type scale

| Role | Font | Size / line |
|---|---|---|
| Display H1 | Newsreader 400 | `clamp(2.4rem, 6vw, 4.2rem)` / 1.05 |
| Section H2 | Newsreader 400 | `clamp(1.9rem, 3.5vw, 2.6rem)` / 1.15 |
| Subhead H3 | Archivo 600 | `1rem–1.25rem`, uppercase tracking .08em optional |
| Body | Archivo 400 | `16px` / 1.6 |
| Small | Archivo 400 | `13px` / 1.5 |
| Micro/label | Archivo 500 | `11–12px`, tracking .06em, uppercase |
| Numerals | Newsreader/Archivo tabular | as ledger |

### 12.3 Components

- `.btn-primary` (oxide fill, `--accent-ink` text), `.btn-secondary` (1 px rule, ink text), `.btn-text` (underline on hover, 44 px hit area), `.btn-destructive-text` (oxide, confirmation required).
- `.field` (label, control, hint, error); `.field[data-invalid]` sets `aria-invalid` and a persistent error line.
- `.notice` variants: `info` (rule + ink-soft), `caution` (oxide rule), `danger` (oxide fill for blocking), `success` (green tone, used sparingly).
- `.ledger` (definition rows with rules), `.macro-row` (label, grams, share), `.data-table` (dates, weights, source), `.disclosure` (native `<details>`), `.status` (aria-live).
- **States:** default, hover, active, focus-visible, disabled, loading (`aria-busy`, label change), invalid, saved.
- **Print component:** `.print-summary` only; hide everything else.

### 12.4 Rules

- One primary action per view; destructive actions never styled as primary.
- Never rely on colour alone: pair category colour with a word.
- Every number that can be an estimate carries "(est.)" or a range; no false precision.
- Every source badge uses text (Katori / USDA / Open Food Facts / You), not an icon.

---

## 13. Navigation

- **Masthead:** wordmark (FitCalc), four text anchors (Details, Numbers*, Plate, Trend), theme toggle with a visible text label ("Dark"/"Light") and no conflicting `aria-label`.
- **Skip link** as the first focusable element: "Skip to calculator".
- **Stateful "Numbers" link** appears after the first calculation; clicking scrolls to results. A returning user sees a resume strip in the hero: "Saved 2 days ago · View your targets".
- **Mobile:** same links, wrap onto two lines, ≥44 px hit areas; no hamburger (four links do not need one); no sticky header (it would eat scarce height).
- **Theme:** follow `prefers-color-scheme` on first visit; manual choice stored; toggle announces pressed state.
- **Footer:** anchors to Sources, Privacy & data, About/Contact.

---

## 14. Buttons and interactions

| Action | Behaviour |
|---|---|
| Calculate / Update targets | Label changes to "Update my targets" when results exist; on submit, validate all fields, focus first invalid, scroll results with reduced-motion check, announce via toast/status. |
| Unit toggle | Immediately convert inputs **and** mark rendered results stale or re-render them; persist unit immediately; implement arrow-key radio pattern with roving `tabindex`. |
| Goal pace | Hidden unless Fat Loss / Muscle Gain; options state the weekly implication ("≈0.25 kg/week") with a caveat; never default to 500 before a goal is chosen. |
| Meal scan | "Reading plate…" with `aria-busy`, elapsed hint after 8 s, cancel after 15 s; no infinite spinner. On failure, actionable message with barcode fallback. |
| Barcode | Digits helper, inline loading, inline error, never clears the status with an event object. |
| Add meal | Disabled until every item has a match and energy + macros; confirmation states what was added and what remains. |
| Remove meal / clear history | Undo toast (5 s) for a meal; confirmation dialog/text for all history; never silent. |
| Calibration apply | After a new weigh-in, show "New weigh-in — recalculate trend?" rather than silently reverting. |
| Print | Prints only `.print-summary`; preview verified in light and dark. |
| Share | `navigator.share` when available; fallback label "Copy summary"; payload includes BMI, category, maintenance/target, macros, date, and "estimate, not medical advice". |
| Text buttons | 44 px hit area; keyboard operable; focus visible. |

---

## 15. Motion

- Purpose: confirm a state change, never entertain.
- Durations: 120 ms (small state), 180 ms (panel/ledger reveal), 300 ms (single chart draw). Easing: ease-out. No bounce, spring, parallax, counters, confetti, or shimmer skeletons.
- Results reveal: opacity + 4 px translate, once; scroll into view with `auto` under reduced motion.
- Chart: draw the polyline once on render; respect reduced motion; no looping animation.
- Scan: text status + spinner; no animated illustration.
- Toasts: appear without movement beyond 4 px; auto-dismiss 3.5 s; pause on hover/focus where feasible.
- Print: all animation off.

---

## 16. Page-by-page plan (single page)

### 16.1 Masthead + hero

- Copy: "Your BMI, calories and protein targets — built around your plate." Deck: "Free, no account. Photo estimates recognise Indian dishes; you check every match before it is logged. Details and logs stay in this browser; only a photo you choose is sent for analysis."
- One CTA: "Build my plan" → `#calculator`; secondary text link "See how the estimate works" → sources.
- Contents becomes four clickable rows; remove "Issue 01" or turn it into a small folio mark without implying a series.
- Mobile: hero ≤560 px; H1 clamp; contents inline; first section heading visible.
- Acceptance: 5-second comprehension test ≥4/5; no privacy contradiction anywhere.

### 16.2 01 Your details

- Required: age, sex used by formula, weight, height, activity, goal. Optional precision in a collapsed `<details>`: body fat %, waist, macro split.
- Pace hidden unless Fat Loss/Muscle Gain; activity examples ("desk job, no workouts"; "desk job + 3 gym sessions"); sex wording consistent everywhere.
- Live provisional BMI after height + weight, labelled "Provisional — finish the form for targets".
- Inline errors with ranges; summary at top of form; `aria-invalid`; focus first invalid; unit choice persisted; inches restricted 0–11; no drift on toggle.
- Acceptance: empty submit points to Age with a specific message; keyboard-only completion; no stale results after unit/goal change.

### 16.3 02 Your numbers

- Directly after the calculator. Ledger: BMI + neutral category + reference range + waist context; BMR, maintenance (TDEE), target; method line ("Mifflin–St Jeor × 1.55"); estimate band as a sentence, not a fake decimal.
- Macros with split percentages; no "Essential for muscle repair" generic filler beyond one short line each.
- Safety note adjacent to the target: low-target warning, pregnancy/eating-disorder/condition exclusions, "screening not diagnosis".
- Actions: Print, Share/Copy; "Start over" renamed "Clear estimate" with scope stated.
- BMI context: display WHO cutoffs as now; add a plain note that South Asian and other groups may use lower thresholds per NICE, and **do not ship alternate cutoffs until a clinician signs off the wording**.
- Acceptance: no result appears without method + source + caveat; print preview is one page.

### 16.4 03 The plate

- Privacy line **before** the upload: "The photo and note are sent to Google Gemini to identify foods. Don't include faces, documents or people. FitCalc doesn't save the photo."
- Separate "Take photo" (capture) and "Choose photo" actions; helper "Digits under the barcode" for lookup; remove developer instructions from UI.
- Loading state + cancel; file hint matches the real limit after resizing ("We shrink it before sending").
- Draft: editable name + **Change match** search + **Add food** (marked "You"); grams inline with errors; range labelled "Visual portion range" and recalculated or explicitly frozen after edits; source badge per row.
- Remove item → undo; Add to today → confirmation with remaining macros; today's log as a macro ledger with edit/delete/undo and a date heading; empty state "No meals logged today."
- Acceptance: editing a name can change the match; total and range agree; no `[object PointerEvent]`; keyboard and screen-reader complete.

### 16.5 04 Your trend

- Separate section (nav anchor), visible without results.
- Weight log with date, unit, inline errors; history grouped by date (not silently capped at 7); delete individual entry with undo; "Clear weight history" requires confirmation.
- Calibration: progress meter ("4/7 weigh-ins · 9/14 days"), 28-day window explained, average-intake helper (uses meal history when available; otherwise explains why it can't), output as a sentence with a range, explicit re-apply after a new weigh-in.
- Export CSV **and** import JSON; "Delete all local data" with confirmation; state exactly what is stored.
- Acceptance: a user can explain why the panel is locked and what to do next; applied calibration survives a weigh-in until they choose to update.

### 16.6 Privacy & data + footer

- A short `#data` section/table: what stays local, what is sent, to whom, why, and how to delete it.
- Sources: Katori (CC BY 4.0, link), USDA FDC, Open Food Facts, Gemini; ICMR-NIN as context only, not a bundled source; licence/contact status.
- Medical note: 18+, not diagnosis, pregnancy/eating disorder/condition guidance, clinician signposting.

---

## 17. Technical audit (summary)

Full detail: [`technical-audit.md`](research/technical-audit.md).

**Strengths:** static stack, explicit file allowlist, `.env` never served, no injection/exec surface, clean console, no failed requests, 87/87 tests, 99–100 Lighthouse.

**Must fix (P0):** rate limiting + origin/content-type checks before any public deploy; CSP/frame/referrer/permissions headers; field-level validation and focus; unit/stale-result handling; inches validation; pace visibility; Clear-scan event bug; share brand; print isolation and dark-print tokens; truthful privacy copy.

**Performance debt:** external Google Fonts, unminified CSS/JS, unused CSS, no compression/caching in production. Not urgent locally; must be fixed before claiming "fast anywhere".

**Test gap:** the suite is logic/static only; it passes while F1–F15 exist. Add a small CDP smoke test and `axe`/Lighthouse CI.

---

## 18. Accessibility and performance plan

### 18.1 Accessibility targets

- WCAG 2.2 **AA** as the floor: all text ≥4.5:1 (≥3:1 large); visible focus; 24×24 minimum targets (44×44 for primary/destructive); no keyboard traps; error identification; labels/instructions; resize to 320 px; reduced motion honoured.
- Fix: inline errors + `aria-invalid` + focus; radio arrow keys; skip link; label/name mismatch; target sizes; placeholder/target-note contrast (verify with axe); dark print; system theme.
- Test manually with NVDA (Windows) and VoiceOver (iOS/Safari); automated scores alone are not acceptance.
- Do not claim "WCAG compliant" until a manual audit is documented.

### 18.2 Performance budget

| Metric | Budget | Current (local) |
|---|---|---|
| Initial HTML+CSS+JS | ≤120 KB uncompressed | ≈121 KB (at limit) |
| Requests on load | ≤8 | 6 assets + fonts + health |
| LCP (mobile, 4G) | <2.5 s | 1.65 s Lighthouse mobile |
| CLS | <0.1 | 0–0.003 |
| INP | <200 ms | not measured under real interaction |
| Third-party JS | 0 | 0 |

Actions: self-host/subset the two fonts (or use system fallbacks), preload the display face, enable Brotli/gzip and long-cache hashed assets in production, minify/prune CSS, lazy-init the meal scan handlers, and keep the page free of frameworks.

---

## 19. Roadmap

Sequenced; do not start P1 before P0 is verified.

### P0 — Trust and correctness (1–2 days)

| Item | Fix | Verify |
|---|---|---|
| P0.1 | Truthful privacy copy in hero, upload and footer; data-flow table | Copy audit against §7; no contradictory claim |
| P0.2 | Inline validation for every field; `aria-invalid`; focus first invalid; summary with links; reduced-motion scroll | CDP empty/invalid submits; keyboard-only |
| P0.3 | Hide Goal pace unless directional; reject inches ≥12; re-render/mark stale on unit change | Scripted flow assertions |
| P0.4 | Fix Clear-scan event bug; unify FitCalc share text/title | Manual + source assertion |
| P0.5 | Print-only summary; reset print tokens; verify dark print | Print preview light/dark; one page |
| P0.6 | System theme support; honour reduced motion in error scroll | Emulation checks |
| P0.7 | Add regression tests for each P0 fix | `npm test` + smoke |

### P1 — Core loop and funnel (3–5 days)

| Item | Change | Verify |
|---|---|---|
| P1.1 | Move results directly below calculator; renumber; contents anchors; separate trend section | DOM/a11y order; tests updated |
| P1.2 | Hero copy + height reduction; free/Indian/no-account signal; resume strip | 5-second test; mobile fold |
| P1.3 | Live provisional BMI; optional precision disclosure; activity examples | Time-to-first-result |
| P1.4 | Skip link; 44 px targets; radio keyboard; label/name fixes; contrast tokens | axe/Lighthouse + keyboard |
| P1.5 | Loading/cancel for scan; camera/gallery split; user-facing error copy | Mocked slow/failed scan |
| P1.6 | Self-host fonts; compression/caching config documented | Lighthouse + transfer log |

### P2 — Product depth (1–2 weeks)

| Item | Change | Verify |
|---|---|---|
| P2.1 | Meal history by date; edit/delete/undo; recents strip | 7-day retention behaviour |
| P2.2 | Change-match search + Add food (user-entered); range/portion consistency | Correction flows |
| P2.3 | Calibration progress, intake helper, explicit re-apply; import JSON | Unlock/apply/re-apply flows |
| P2.4 | One-page clinician-friendly print/share summary | Print QA checklist |
| P2.5 | Safety review: BMI context wording, calorie floor presentation, exclusions | Clinical/editor sign-off |
| P2.6 | Privacy & data section; About/Contact; Katori attribution; licence decision | Content audit |

### P3 — Hardening and polish

Rate limiting, security headers, origin checks, request logging; PWA icons/service worker or remove install expectations; CSS consolidation; minification; axe/Lighthouse CI; privacy-safe aggregate counters if wanted.

**Effort assumptions:** one developer, existing stack, no new runtime dependencies. Any item that requires a clinician, lawyer or designer review is flagged and not guessed.

---

## 20. QA plan

### 20.1 Automated

- `npm test` remains the baseline; add static assertions for privacy copy, share brand, pace visibility, print rules, error markup and no-dead-UI.
- Add `test/browser-smoke.mjs`: Node + Chrome CDP (no new dependency) covering empty submit → inline error/focus, valid calculation, unit switch, maintenance pace, 5 ft 12 in rejection, clear scan status, mocked meal scan edit/rematch, print visibility. Run locally/CI.
- Add `axe-core` (dev dependency) or Lighthouse CI for a11y/contrast; keep the raw reports out of git.
- Server test: ephemeral port, no keys; assert 404 allowlist, 400/413/405, headers, and that `/api/health` does not leak secrets.

### 20.2 Manual matrix

| Dimension | Cases |
|---|---|
| Browsers | Chrome, Firefox, Safari (macOS/iOS) |
| Sizes | 320, 390, 768, 1024, 1440 |
| Input | keyboard only, screen reader (NVDA, VoiceOver), 200% zoom, reduced motion |
| Theme | light, dark, system preference, print in both |
| Data | fresh storage, saved results, 8 weigh-ins, 30+ day old results, cleared storage |
| API | no keys, bad key, timeout, 429, oversized photo, wrong file type, offline |
| Print/share | light/dark preview, one page, no forms/hero, complete summary; share fallback |
| Edge | maintenance + no pace; muscle gain; body fat extreme; waist blank; 5 ft 11 in; 6 ft; 100 kg; 300 kg |

### 20.3 Release gates

1. `npm test` green; smoke green.
2. Lighthouse mobile ≥95 performance, 100 a11y/BP/SEO locally (or documented exceptions).
3. No console errors; no horizontal overflow at 320 px.
4. Every form field can be completed and corrected by keyboard only.
5. Print preview is one page and legible in both themes.
6. Privacy copy matches the data-flow table; no "FitCalc Pro".
7. Scan cap and headers verified before any public deployment.

---

## 21. Expected outcomes and metrics

No analytics exist, so all targets are **hypotheses** to calibrate, not promises. Use aggregate, no-cookie counters (no values, weights, dates of birth or free text) or scripted usability tests.

| Outcome | Metric | Baseline | Target (hypothesis) |
|---|---|---|---|
| First value arrives fast | Median time from first input to a displayed result | Unknown | <90 s; <20 s with live BMI |
| Form is recoverable | Error recovery within 30 s | Unknown; currently no field guidance | ≥80% in moderated tests |
| Scan is trusted | Added meals ÷ scan submissions; correction rate tracked | Unknown | Completion ≥50%; 100% of adds show source + range |
| Logging returns | Users reaching 7 weigh-ins / 14+ days ÷ result completers | Unknown | ≥15% |
| Calibration is used | Apply clicks ÷ unlocked panels | Unknown | ≥40% |
| Share/print is useful | Clicks ÷ completed results | Unknown | 3–8% |
| Trust | 5-user comprehension of privacy statement and estimate caveats | Unknown | ≥4/5 correct on both |
| Performance | LCP/CLS/INP (p75) | 1.65 s LCP mobile (Lighthouse, local) | LCP <2.5 s, CLS <0.1, INP <200 ms |
| Accessibility | axe critical/serious; keyboard completion | Lighthouse 100, known manual gaps | 0 critical/serious; 100% keyboard path |

**Leading indicators after P0/P1:** fewer validation dead-ends, higher result completion, more meal additions per session, fewer "where is my data" support questions (currently none, because there is no support channel — that is itself a gap).

---

## 22. The 10 most important things we must do better than our competitors

1. **Be free at the logging moment.** No paywall on scan or barcode, no ads, no trial. Competitors verified to gate exactly these. State it once, plainly, and never break it.
2. **Make correction the default.** Every scan is a hypothesis: rematch, add food, edit grams, undo. Competitors present a guess as a final answer and users report being stuck with it.
3. **Put provenance on every number.** Source badge, method name, portion range, "not tracked" instead of zero. No competitor makes this visible at the point of decision.
4. **Tell the truth about privacy.** Exact data-flow copy before upload, local data controls, export/import. The current hero claim is the opposite of a moat if it is false.
5. **Draw the safety boundary better.** 18+ exclusions, pregnancy/eating-disorder/condition guidance, low-target guardrails, neutral category labels, clinician signposting. Competitors bury this or omit it.
6. **Deliver a result before the questions end.** Live BMI after height and weight; optional precision collapsed. Every competitor makes you finish a profile first.
7. **Be faster than the category, permanently.** Static page, no framework, self-hosted fonts, budgeted assets. Logging apps are repeatedly criticised for lag; speed is a feature users feel.
8. **Show returning users their plan.** Resume strip, stateful "Numbers" link, stale-input notice. Nobody should wonder where their saved targets went.
9. **Explain each number in one sentence.** Show the multiplier, the formula, the uncertainty, and "confirmed by your trend". Opaque goals are a top complaint across MFP/Healthify.
10. **Print/share something worth handing over.** A dated one-page summary with inputs, method, ranges, trend, sources and a disclaimer — free. Competitors paywall reports or print the whole app.

---

## 23. Research limitations (read before acting)

- Competitor prices for FatSecret, Lose It!, YAZIO, MacroFactor, Lifesum and Cal AI were **not verified**; vendor metrics conflict; complaint sites (Trustpilot, G2, Capterra), Reddit, Google Play and web search were inaccessible. The 1–5 matrix scores are analyst judgments, not measurements.
- Pain-point evidence is 120 recent App Store reviews (one country per app) plus Hacker News and one GitHub issue. It over-represents people upset by a recent update. Privacy demand, trend-calibration demand and clinician-printout demand are **hypotheses**, not verified requests.
- No FitCalc usability test, interview, screen-reader session, real photo scan or production Lighthouse run was performed. Real Gemini latency/cost/accuracy, iOS HEIC/camera behaviour and assistive-technology output are untested.
- Automated accessibility scores (100) coexist with manual gaps; contrast findings from two methods disagree where opacity is involved. Confirm with axe and a colour picker.
- BMI threshold wording for South Asian users and any calorie-floor policy require **clinical/editorial sign-off**; this report deliberately does not invent cutoffs or clamp targets.
- Local performance is not production performance: no CDN, compression or TLS; the Node server binds loopback.

**What would change the plan:** user tests showing desktop-first use; measured demand for accounts/cloud sync; API cost per scan high enough to require caps; clinical review rejecting alternate BMI thresholds; mobile traffic share far below the assumed India-heavy, mobile-first audience.

---

## 24. Sources

**Project:** `index.html`, `style.css`, `script.js`, `meal-scan.js`, `server.mjs`, `README.md`, `docs/README-MEAL-SCAN.md`, `docs/INDIAN-NUTRITION-DATA-RESEARCH.md`, `test/fitcalc.test.js`; research files in `docs/research/`.

**Competitors (accessed 16 Dec 2026):** MyFitnessPal [home](https://www.myfitnesspal.com/) / [premium](https://www.myfitnesspal.com/premium); Cronometer [home](https://cronometer.com/) / [gold](https://cronometer.com/gold/); FatSecret [home](https://www.fatsecret.com/) / [premium](https://www.fatsecret.com/premium); Lose It! [home](https://www.loseit.com/) / [how it works](https://www.loseit.com/how-it-works/); YAZIO [home](https://www.yazio.com/en); Cal AI [home](https://www.calai.app/) / [FAQ](https://www.calai.app/faq); MacroFactor [home](https://macrofactor.com/) / [nutrition](https://macrofactor.com/macrofactor/); Lifesum [home](https://www.lifesum.com/).

**Indirect / public health:** [NHS adult BMI](https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults/); [CDC Adult BMI Calculator](https://www.cdc.gov/bmi/adult-calculator/index.html); [CDC About BMI](https://www.cdc.gov/bmi/about/index.html); [NICE NG246](https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity); [WHO obesity fact sheet](https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight); [Calculator.net BMI](https://www.calculator.net/bmi-calculator.html).

**Research / standards:** [W3C WCAG 2.2 contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html); [W3C target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html); App Store review feeds [MFP](https://itunes.apple.com/us/rss/customerreviews/page=1/id=341232718/sortby=mostrecent/json), [Cronometer](https://itunes.apple.com/us/rss/customerreviews/page=1/id=1145935738/sortby=mostrecent/json), [HealthifyMe](https://itunes.apple.com/in/rss/customerreviews/page=1/id=943712366/sortby=mostrecent/json); [MyoSphere #3](https://github.com/CodingBunny06/MyoSphere/issues/3); [Katori dataset](https://getkatori.com/data); [USDA FDC API](https://fdc.nal.usda.gov/api-guide/); [Open Food Facts docs](https://openfoodfacts.github.io/documentation/).

**Measurement artefacts (local, not committed):** Lighthouse JSON, CDP audit JSON, screenshots in the session temp folder.
