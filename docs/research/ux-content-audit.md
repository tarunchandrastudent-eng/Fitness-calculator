# FitCalc UX, IA, Content & Conversion Audit

**Date:** 16 December 2026 · **Reviewer:** Senior Product Designer / CRO · **Method:** static code review, headless Chrome measurements at 390×844 and 1280×800 against the local server, computed contrast ratios, live `/api/health`. No live meal scan, barcode lookup, or real-user research was run.

## Executive summary

1. **The privacy promise is false as written.** "No account; everything stays on this device" (`index.html:46`) conflicts with photos/notes sent to Gemini, barcodes sent to Open Food Facts, and Google Fonts (`server.mjs:181-186,251`; `index.html:19-21`).
2. **Validation is broken as recovery.** Inline `.field-error` blocks are dead; JS shows one summary with the first error. An empty mobile submit left Age 623px off-screen with no `aria-invalid` and focus on `<body>` (measured; `script.js:81-104,200-204`).
3. **BMI guidance is not calibrated for an India-first audience and uses stigmatising labels.** Cutoffs are hard-coded 18.5/25/30 with "Normal range / Overweight range / Obesity range" (`script.js:87-92`); NICE NG246 §1.9.11 recommends overweight 23–27.4 and obesity ≥27.5 for South Asian and other groups.
4. **Zero calculator fields appear above the fold at 390×844.** Hero runs y=59–802, calculator starts at 803, Age at 1030, Submit at 2092 (measured; `style.css:642-648`).
5. **Section order contradicts the task.** 01 Calculator → 02 Meal scan → 03 Results; submitting scrolls past 02 (`script.js:208`). Saved results auto-render at document y≈3301 on return while scroll stays at 0 (measured; `script.js:389-415`).
6. **The hero sells a magazine, not the job.** "Start with a number. Make it yours." names no BMI, calories, meal scan, Indian foods, or "free" (`index.html:43-47`).
7. **Meal logging has no history, yet calibration needs 14+ days of intake.** Meals persist but only today renders; "Your meal history is empty" is wrong (`meal-scan.js:40-46,278`). Logging a newer weight silently reverts applied calibration (`script.js:345-365`).
8. **"Goal pace" appears and defaults to 500 kcal/day for Maintenance, where it is ignored** (`index.html:151-158`; confirmed in DOM; `script.js:122`).
9. **Share leaks a phantom brand ("FitCalc Pro"), and Print prints the hero, filled inputs and meal section** (measured print emulation; `script.js:1,230-232`; `style.css:686-694`).
10. **Concrete accessibility gaps:** light placeholder contrast 3.43:1; target-row notes 3.97:1 light / 4.42:1 dark; many hit targets under 24×24 or 44×44 (`style.css:309,479-480,108-127,410-422`; `meal-scan.css:136-146`; WCAG 1.4.3 and SC 2.5.5).

## Strengths to preserve

- Distinct editorial identity — warm paper, ink, oxide accent, Newsreader/Archivo, hairline ledgers — not "AI-generic". Keep the system.
- Base contrast is strong: `--ink-faint` on paper = 5.09:1 light / 6.75:1 dark; accent = 5.38:1 / 5.99:1.
- Plain-language results: "Basal metabolic rate" is expanded and explained as "Calories burned at rest"; "Daily energy use" is friendlier than TDEE (`index.html:302-309`).
- Honest nutrition model: model identifies foods, databases supply nutrients, user confirms grams; missing micronutrients stay blank, not zero (`meal-scan.js:192-199`; `docs/README-MEAL-SCAN.md:3,25-26`).
- Good meal-scan safeguards: add button disabled when a candidate/nutrient is missing with source-note explanation; barcode lookup is in `<details>`; no-target state is acknowledged (`meal-scan.js:192-199,251-254`; `index.html:222-230`).
- Waist-to-height thresholds and "BMI below 35" caveat match NICE; "Not medical advice" appears in hero, insights and footer; reduced-motion and `:focus-visible` exist (`script.js:156-162`; `index.html:53,418`; `style.css:626,677-684`).

## Detailed findings

### 1. First impressions & value proposition

**UX-01 · High · Hero does not answer what/who/why.**
**Evidence:** H1 is "Start with a number. Make it yours."; deck says "daily energy" and "maintenance figure", not calories, meal photos, Indian foods, or free (`index.html:43-47,15`; `manifest.json:2-4`). "Issue 01" implies a nonexistent publication series.
**Why:** Search arrivals for "BMI calculator" cannot tell within five seconds that this is a free BMI + calorie tool with Indian meal scanning; "a few measurements" understates 10 visible controls.
**Fix / metric:** Name the job: "Free BMI, calorie and protein targets for adults — with meal photo estimates that recognise Indian dishes. No account; details stay in your browser." 5-second test: ≥4/5 name BMI + calories + meal scan.

**UX-02 · High · Mobile first screen is all hero.**
**Evidence:** Measured 390×844: hero bottom 802, calculator top 803, Age top 1030, Submit top 2092 (CSS `style.css:647-648,665-670`; hero includes headline, deck, CTA, 3-row contents, privacy note, `index.html:40-55`).
**Why:** Users must scroll ~230px before the first input; every extra scroll leaks intent.
**Fix / metric:** Hide/collapse contents on mobile, trim hero padding/type so the first section and ideally Age peek above the fold; target Age top ≤650px and ≥70% of starters reaching it in 10s.

**UX-03 · High · "FitCalc Pro" and "Training Almanac" fragment the brand.**
**Evidence:** UI/title/manifest say FitCalc (`index.html:15,32`; `manifest.json:2`); masthead says "The Training Almanac"; code and Share say "FitCalc Pro" (`script.js:1,230,232,390`).
**Why:** Shares show a product that does not exist; "Training" implies gym-goers though sedentary adults are served.
**Fix / metric:** Use "FitCalc" everywhere; drop "Training" (keep "Almanac" as tone only). Share-text audit passes; brand recall in tests.

### 2. Information architecture & navigation

**UX-04 · High · Section numbers and DOM order contradict the journey.**
**Evidence:** Calculator 01, plate 02, hidden results 03 (`index.html:59-61,194-196,268-272`); submit scrolls to 03 (`script.js:205-208`), visually skipping 02; hero contents list 03 before it exists (`index.html:51`); meal copy says targets are "above" (`meal-scan.js:253,296`) though results render below.
**Why:** Users are taught 01→02→03, then 02 is skipped on the core path; "above" points backwards. The page feels assembled, not designed.
**Fix / metric:** Move results directly under the calculator (new 02), plate/log after (03), or remove numbered steps; update "above". Track plate visits after calculating.

**UX-05 · High · Returning users cannot see saved results, and edits leave stale targets.**
**Evidence:** Saved results (<30 days) render on load with no scroll/cue (`script.js:386-415`); measured `scrollY=0`, results top y=3301, inputs prefilled, no link in nav/contents (`index.html:34-38,48-52`). Editing macro/goal/pace changes nothing until re-submit; button stays "Show my targets" (`script.js:200-209`). Records >30 days are deleted silently (`script.js:389,415`).
**Fix / metric:** Add visible "Your numbers" anchor when saved, resume strip ("Saved 2 days ago · View targets"), "Update my targets" verb, and a "Inputs changed — update" notice. Metric: saved-results views/return visit; re-calc rate after edits.

**UX-06 · Medium · "Start over" and nav hide their real scope.**
**Evidence:** "Start over" clears form/results only (`script.js:210-226`), not weight history or meal log (`script.js:238`; `meal-scan.js:6`). Contents rows are non-clickable `<li>`s (`index.html:48-52`); nav has only Calculator, Meal scan (`index.html:34-38`).
**Fix / metric:** Rename "Clear estimate" or add explicit "Clear everything"; make contents anchor links with conditional "Your numbers". Zero data-clearing support questions; link click-through.

### 3. Form & microcopy

**UX-07 · Critical · Field errors never render; single summary shows first error only.**
**Evidence:** Every field has `.field-error` (`index.html:80,90,99,108,137,148`) but JS never adds `.visible` (`style.css:340-341`). `validate()` returns first problem (`script.js:93-104`); `showError()` writes it to one banner and smooth-scrolls it to centre (`script.js:81-86,200-204`). Measured empty submit: `visibleFieldErrors=[]`, `aria-invalid=0`, `activeElement=BODY`, summary top 408px, Age top −623px. Smooth scroll ignores reduced motion (`script.js:84` vs `207`).
**Why:** Users fix one error, re-submit, get the next, hunting off-screen fields.
**Fix / metric:** Validate all fields, show specific range-based inline errors, `aria-invalid`, focus first invalid field, linked error summary, reduced-motion-aware scroll. Metric: submit error rate, recovery within 30s, errors per field.

**UX-08 · High · Goal pace is shown for Maintenance and defaults to a 500 kcal deficit.**
**Evidence:** `#adjustment-group` has no hide/disable logic; options Gentle 250 / Standard 500, Standard selected (`index.html:151-158`); measured visible with Maintenance selected. `change` is forced to 0 for maintenance (`script.js:122`).
**Why:** Users may believe a 500 kcal adjustment applies when it is a no-op; before choosing a goal, 500 is already selected.
**Fix / metric:** Show only for Fat Loss/Muscle Gain; translate to "≈0.25/0.5 kg per week"; hide until goal chosen. Metric: zero pace selections submitted with Maintenance.

**UX-09 · Medium · Required/optional logic, sex wording and body-fat jargon are inconsistent.**
**Evidence:** Six fields have `*`; Body fat and Waist are "Optional"; Goal pace and Macro preference have neither marker despite defaults (`index.html:152,161,167,173`). Label "Sex used by formula" vs dead error "Please select your gender." vs JS "Select the sex used by the BMR equation." (`index.html:84,90`; `script.js:95`). Body fat hint: "Used only for an optional Katch–McArdle BMR estimate" (`index.html:163`) — no how-to, yet it switches formulas (`script.js:133,184`). Activity options list only exercise days, no desk/homemaker/walking examples, with inconsistent hyphenation/casing (`index.html:131-135`).
**Fix / metric:** One term ("Sex used by formula"); mark defaults "Default: …" or group optional fields; explain body-fat sources and formula switch; add lifestyle examples to activity. Metric: time on form; body-fat and activity error rates.

**UX-10 · Medium · Unit switching drifts values and has weak radio semantics.**
**Evidence:** Metric→imperial→metric rounds height to whole inches, so 175 cm → 5 ft 9 in → 175.3 cm; unit is not persisted until results are saved (`script.js:42-58,396`); radiogroup has no arrow-key handling (`index.html:68-71`).
**Fix / metric:** Store canonical metric and convert for display only; allow 0.5in; persist unit immediately; proper radio keyboard pattern. Zero drift in unit-toggle tests.

**UX-11 · High · Too many questions before first payoff.**
**Evidence:** Ten visible controls before "Show my targets"; six required (`index.html:76-191`); submit at y=2092 on mobile; no live BMI after Height + Weight. BMI needs only two inputs.
**Fix / metric:** Show live BMI + waist context after Height/Weight, then a second step for energy targets with 3–4 essentials and an "Optional precision" disclosure. Metric: median time-to-first-result <60–90s; completion rate.

### 4. Results & trust presentation

**UX-12 · High · BMI thresholds and labels are wrong for the core Indian audience.**
**Evidence:** `bmiCategory()` uses 18.5/25/30 with "Underweight / Normal range / Overweight range / Obesity range" (`script.js:87-92`); "Adult BMI reference range" (`script.js:155`). NICE NG246 §1.9.11 sets overweight 23–27.4 and obesity ≥27.5 for South Asian, Chinese, other Asian, Middle Eastern, Black African and African–Caribbean backgrounds ([NICE](https://www.nice.org.uk/guidance/ng246/chapter/Identifying-and-assessing-overweight-obesity-and-central-adiposity)).
**Why:** BMI 24.5 is labelled "Normal range" for an Indian user despite elevated risk at 23+; "Obesity range" stigmatises.
**Fix / metric:** Add background context (with "Prefer not to say") or show both generic and South Asian bands; neutral labels ("Below/Above reference"). 5-user comprehension and sensitivity test; no ambiguous "Normal" label.

**UX-13 · High · Low-calorie safeguards are passive and the carb warning is dead code.**
**Evidence:** Only fat-loss targets below 1200 kcal (female) / 1500 (male) add an insight "Review this target" (`script.js:186`); the low target is still applied to targets/meal log. No pregnancy, breastfeeding, ED, medication or condition screen beyond 12px footer text (`index.html:418`). `#carbs-warning` is added as hidden twice and never shown (`index.html:361-363`; `script.js:182,195`).
**Why:** A general wellness tool can generate very low targets and a log that rewards restriction.
**Fix / metric:** Enforce conservative floors or require acknowledgment with professional-help guidance; add early flags; implement or delete carb warning. Metric: share of sub-floor targets; safety review sign-off.

**UX-14 · Medium · Assumptions and uncertainty are absent at the decision point.**
**Evidence:** BMR/TDEE/target notes omit the activity multiplier, estimate band and formulas (in footer details/insights; `index.html:300-316,419-424`; `script.js:184-189`). A formula estimate is shown as one integer.
**Fix / metric:** Inline "BMR × activity 1.375", ±10–15% estimate band where appropriate, formula link beside Target. Metric: target comprehension score.

**UX-15 · High · Calibrated maintenance is buried, asks for unavailable data, and silently reverts.**
**Evidence:** Locked panel sits after the weight chart (`index.html:384-398`); rule is 7 weigh-ins across 14+ days within 28 days of the latest log (`script.js:249-264`). "Average daily intake during this period" (`index.html:392`) cannot come from FitCalc's today-only meal log. After "Use this for my targets", logging any new weight silently resets TDEE to formula and deletes calibration (`script.js:305-315,345-365`).
**Fix / metric:** Progress text ("4/7 weigh-ins · 9/14 days"), explain 28-day window, offer intake estimator/14-day meal history, confirm before recalculating. Metric: % of loggers reaching 7 weigh-ins; calibration apply rate and retention after next weigh-in.

**UX-16 · Medium · Print prints the page; Share sends three numbers under the wrong brand.**
**Evidence:** `window.print()`; print CSS hides some controls but leaves hero, filled inputs, meal section/log and calibration panel visible (measured; `style.css:686-694`; `script.js:227`). Share fallback still says "Share"; payload is "My FitCalc Pro estimate: BMI …, TDEE …, target …" (`script.js:228-235`).
**Fix / metric:** Print-only summary (FitCalc header, date, BMI + context, targets, macros, disclaimer, sources; hide hero/forms/meal capture); brand as FitCalc; include macros; label fallback "Copy summary". Share/print rate; print-preview QA pass.

### 5. Meal scan & daily log UX

**UX-17 · High · No past days, yet old meals remain stored forever.**
**Evidence:** Meals store a date (`meal-scan.js:383-393`) but render only today (`meal-scan.js:40-46,274-299`); empty copy says "Your meal history is empty. Add a checked scan to start today." (`278`). No date picker, timestamps, clear-all, edit-after-add or undo; rows show title, kcal, protein, Remove (`279-291`); default title "Scanned meal" (`server.mjs:202`; `meal-scan.js:134`).
**Why:** Users cannot review yesterday, correct a meal or delete old data; entries become indistinguishable at midnight.
**Fix / metric:** Date-grouped history with edit/delete/undo, titles/times, "Clear today" and "Delete all meal data"; empty copy "No meals logged today." 7-day logging retention.

**UX-18 · Critical · Upload privacy notice is late, dense and partly developer-facing.**
**Evidence:** Photo is requested before the note at `index.html:232`; note says "For personal photos, use a paid Gemini API project" — an action users cannot take. `capture="environment"` (`index.html:207`) often opens the camera directly, contradicting "or choose one". Errors tell users to add `GEMINI_API_KEY` to `.env`, run `npm run start`, open localhost (`meal-scan.js:94-100,344`); line 344 requires both Gemini and USDA keys though FDC is optional (`README.md:17`); line 94 says Indian recipe matches are available without Gemini, but matching only runs inside `/api/meal-scan` after Gemini (`server.mjs:278-291`).
**Why:** Sensitive photos are uploaded before consent; setup failures expose developer instructions to consumers.
**Fix / metric:** Two-line just-in-time notice inside/before upload ("Photo + note are sent to Google Gemini. Don't include faces or documents. FitCalc doesn't save the photo."); move deployer text to README; separate camera/gallery choices; user-safe unavailable copy. Metric: notice comprehension; scan start; developer-text error sessions = 0.

**UX-19 · High · Editing food name does not change nutrition match; wait/correction feedback is thin.**
**Evidence:** "Food in frame" updates only `item.name` (`meal-scan.js:146-149`); candidates are fixed by the server (`server.mjs:280-291`); no add-food or rematch search. Candidate options duplicate the source printed below the select (`meal-scan.js:173-180`). Out-of-range grams are ignored silently (`156-161`). "Likely X–Y kcal from portion range" still uses Gemini's original range after grams are edited (`232-240`). Button shows no loading label/spinner during a 60s server timeout (`342-360`; `server.mjs:188`). 12MB pre-compression is true, but images are downscaled to 1280px and must be ≤2MB compressed (`meal-scan.js:104-127`; `server.mjs:177`).
**Fix / metric:** Separate name from search; "Change match" and "Add food"; dedupe source; inline gram errors; relabel "Visual portion range"; button "Reading plate…" with progress/cancel. Metric: correction rate, wrong-match complaints, abandonment >15s.

**UX-20 · Medium · Remaining targets are a run-on sentence, not a decision aid.**
**Evidence:** Four nutrients are joined by "·" (`meal-scan.js:264-270`); daily progress is one 12px text line (`296-298`; `meal-scan.css:226`); log rows show only kcal and protein (`283`); no bars, over-target state or after-log confirmation.
**Fix / metric:** Compact ledger/bars per macro (target / eaten / left or over), over-target highlight, all four macros in rows. Meals logged per completed target; clarity score.

### 6. Visual system & typography

**UX-21 · Medium · Two light-theme contrast failures hit meaningful small text.**
**Evidence:** Placeholder `--ink-faint` at opacity .8 = ~3.43:1 on light paper (dark passes 4.78:1) (`style.css:309`). Target-row small/note accent at .82 opacity = 3.97:1 light / 4.42:1 dark at 11–12px (`style.css:479-480`). WCAG 1.4.3 requires 4.5:1 including placeholders ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)).
**Fix / metric:** Solid darker placeholder token; no opacity on target notes. axe contrast violations = 0 both themes.

**UX-22 · Medium · Hit targets are below 44×44, some below 24×24.**
**Evidence:** Nav links 11–13px + 2px padding (~20px tall); theme toggle 28px wide; unit buttons ~23px tall; `.text-button` 12px; meal Remove 11px text; item × 32×34px; summary 13px (`style.css:108-127,261-273,410-422,646,666`; `meal-scan.css:80,136-146,239-249`). W3C SC 2.5.5 = 44×44 CSS px ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)).
**Fix / metric:** Expand hit areas with padding/pseudo-elements, visual hairline unchanged; destructive Remove ≥44px. Tap-target audit pass; mobile mis-tap/undo rate.

**UX-23 · Medium · Editorial system is distinctive but CSS has drifted; framing is over-applied.**
**Evidence:** Five primary-button implementations: `.calculate-btn`, `.calibrate-btn`, `.meal-scan-button`/`.meal-secondary-button`, `.reset-btn` restyled under `.weight-log-form` (`style.css:368-391,524-533,555-564`; `meal-scan.css:59-77`); `.text-button` vs `.meal-text-button`; print hiding split across both CSS files (`style.css:686-694`; `meal-scan.css:282-284`); `--accent`/`--color-primary` duplicate (`style.css:14-16,38-40`); no spacing scale. "Issue 01"/contents/oversized hero make a utility read like a magazine launch.
**Fix / metric:** Consolidate `.btn-primary`, `.btn-text`, shared action row and one print block; keep editorial type/rules/ledger; demote "Issue 01"/contents. Fewer button/print rules; visual regression pass.

### 7. Trust signals, legal & content quality

**UX-24 · Critical · No About/Contact/Privacy pages, and privacy copy contradicts data flows.**
**Evidence:** Footer has only legal text and collapsed "How the numbers work" (`index.html:417-425`); no About/Contact/Privacy links. Hero: "everything stays on this device" (`46`) vs Gemini, Open Food Facts and Google Fonts calls (`server.mjs:181-186,251`; `index.html:19-21`); disclosure is buried and developer-facing (`232`).
**Why:** Privacy is the main value proposition; discovering the contradiction after uploading a photo is irreversible damage. No ownership/contact reduces credibility (not legal advice).
**Fix / metric:** "No account. Your details, weight log and meals stay in this browser; meal photos go to Gemini only when you scan." Add plain-language Privacy (what leaves device, retention, how to delete local data), About (who/why free), Contact. Privacy comprehension and trust rating.

**UX-25 · High · Source attribution and safety-disclaimer placement need tightening.**
**Evidence:** Footer references ICMR-NIN IFCT (`index.html:423`) though IFCT is not bundled (`docs/INDIAN-NUTRITION-DATA-RESEARCH.md:9-11,50-53`); bundled Katori data (CC BY 4.0) is attributed only in `data/README.md:5-7` and per-candidate UI strings (`server.mjs:119`), not the footer. README has no top-level software licence (`README.md:48`). Pregnancy/condition caveats appear only in 12px footer text (`index.html:418`).
**Fix / metric:** Footer "Data sources": Katori (CC BY 4.0), USDA FDC, Open Food Facts; qualify/remove ICMR-NIN as context only; show pregnancy/condition caveats at Goal and near results; add a licence before public repo release. Attribution audit pass; disclaimer visible at decision points.

## Copy/content issues table

| Current text (location) | Problem | Proposed text |
|---|---|---|
| "No account; everything stays on this device." (`index.html:46`) | False/contradicted by network flows | "No account. Your details, weight log and meals stay in this browser. Meal photos are sent to Gemini for analysis." |
| "Start with a number. Make it yours." (`index.html:43`) | Abstract; no task/audience | "Your BMI, calories and protein targets — built around your plate." |
| "For personal photos, use a paid Gemini API project…" (`index.html:232`) | Deployer note; late | "Photos and notes go to Google Gemini to identify foods. Don't include faces or documents. FitCalc doesn't save the photo." |
| "Add GEMINI_API_KEY to .env…" / "Start FitCalc with npm run start…" (`meal-scan.js:94-100`) | Developer jargon for consumers | "Photo scanning isn't available right now. Barcode lookup still works." |
| "Add the Gemini and USDA keys in .env…" (`meal-scan.js:344`) | Calls optional key required | "Photo scanning isn't available right now. Try again later." |
| "Indian recipe matches and packaged barcode lookup are available now." without Gemini (`meal-scan.js:94`) | False; matching runs only in photo scan | "Packaged barcode lookup is available now." |
| "Your meal history is empty. Add a checked scan to start today." (`meal-scan.js:278`) | Calls today-only view "history" | "No meals logged today. Add a checked scan to start." |
| "Used only for an optional Katch–McArdle BMR estimate." (`index.html:163`) | Eponym jargon, no how-to | "Optional. If you know your body-fat % (e.g., calibrated scale or DEXA), switches resting energy to Katch–McArdle." |
| "Goal pace": "Gentle · 250 kcal/day" / "Standard · 500 kcal/day" (`index.html:154-155`) | Shown for Maintenance | Hide unless Fat Loss/Muscle Gain; "Gentle · 250 kcal/day (≈0.25 kg/week)" etc. |
| "Please select your gender." (`index.html:90`) | Conflicts with "Sex used by formula"; dead | "Select the sex used by the formula." |
| Under-18 hint → NHS adult/child landing page (`index.html:79`) | Same URL called "NHS adult BMI tool" in footer (`422`) | Deep-link to `calculate-bmi-for-children-teenagers/`; keep adult link in footer. |
| Share: "My FitCalc Pro estimate: BMI…, TDEE…, target…" (`script.js:230-232`) | Wrong brand; unexplained TDEE; incomplete | "My FitCalc plan: BMI 22.9 · maintenance 2,220 kcal · target 2,220 kcal · protein 167g / carbs 222g / fat 74g. Estimate, not medical advice." |

## User journey map

| Stage | Objective / questions | Friction & evidence | Drop-off risk | Improvement |
|---|---|---|---|---|
| First visit | "What is this, and why here?" | Abstract H1; no free/Indian/meal mention; hero fills entire 390×844 screen (UX-01/02) | High | Concrete deck, honest privacy line, first field visible |
| Orient | "Where do I start?" | Contents not clickable; 02 before hidden 03 (UX-04/06) | Low–Med | Clickable contents; sections in task order |
| Calculator input | "What do I need to enter?" | 10 controls; optional fields mixed; jargon; activity ambiguity; units drift (UX-09/10/11) | High | Live BMI after Height/Weight; optional disclosure |
| Validation error | "What went wrong, where?" | One summary; field off-screen; no focus/aria-invalid (UX-07) | **Very high** | Inline errors, focus first invalid, linked summary |
| Results | "What do I eat, can I trust it?" | Scroll jumps past 02; single-integer targets; generic BMI cutoffs; weak safety (UX-04/12-14) | Med–High | Results after calculator; context thresholds; uncertainty |
| Share / print | "Can I keep or send this?" | Print includes hero/forms/meal; share says FitCalc Pro, lacks macros (UX-16) | Med | Print-only summary; FitCalc copy/share |
| Weight log | "How do I track progress?" | Lives inside results; lists last 7 only; no undo/date control (UX-15) | Med | Compact trend card; explicit save/undo |
| Calibration unlock | "Why locked, what intake?" | 28-day rule unexplained; no multi-day intake data; silent revert (UX-15) | High | Progress meter, history/intake helper, confirm re-apply |
| Meal scan | "Can I scan my thali? Is it private?" | Notice late/developer-facing; camera-only capture; 60s no button state; name edits don't rematch (UX-18/19) | High | Just-in-time notice, gallery, loading state, real rematch/add |
| Barcode lookup | "Does this packet have data?" | Good `<details>`; no hint where digits are; status far above (minor) | Low | "Digits under the barcode"; inline loading/error |
| Daily log | "How much is left today?" | Text-only progress; rows omit carbs/fat; no history/edit/undo; resets at midnight (UX-17/20) | Med–High | Macro ledger, date history, edit/undo |
| Return visit | "Where are my plan and data?" | Saved results at y≈3301 with no cue; edits leave stale results (UX-05) | High | Resume strip, "Your numbers" anchor, update state |

**Shortest path today:** scroll past hero → Age → Sex → Weight → Height → Activity → Goal → submit (6 required fields + 1 action, 2 scrolls) for a BMI needing Height + Weight + 1 action. Live BMI after two fields is the highest-leverage journey fix.

## Engagement & trust metrics (privacy-first)

No analytics exist. Use no-cookie/no-fingerprint aggregate counters (first-party; never send weights, DOB, values, free text or IDs) or usability tests/CI audits where instrumentation is not justified. Targets are hypotheses, not benchmarks.

| Metric | Definition | Privacy-safe source | Initial target (hypothesis) |
|---|---|---|---|
| First-calc completion | successful submits ÷ first Age focus | Aggregate events only | ≥60% |
| Error rate by field | field ID + error code, never values | Validation failure event | <15%/session; Weight/Height <5% |
| Time to first result | `performance.now()` from Age focus to results, bucketed | Client aggregate | Median <90s; live-BMI <20s |
| Share/print rate | clicks ÷ completed results | Button events | 3–8% |
| Weight-log retention | 7 valid weigh-ins across 14–28 days ÷ completers | Aggregate milestone boolean | ≥15% |
| Calibration apply rate | "Use this for my targets" ÷ unlocked panels | Event counts | ≥40% |
| Meal-scan completion / corrections | added meals ÷ scan submissions; scans with food/gram/match edits ÷ added | Event counts/edit flags | completion ≥50% |
| Barcode usage / success | lookup requests, 200 vs 404 counts | Server status codes | Track; 404 <30% |
| Accessibility pass | axe/Lighthouse critical/serious + keyboard/44px audit | CI + manual log | 0 critical/serious; primary targets ≥44px |
| Core Web Vitals | LCP, CLS, INP (p75) | Lighthouse CI; optional first-party web-vitals beacon | LCP <2.5s, CLS <0.1, INP <200ms |

**PWA installs:** defer. `manifest.json:10-17` has only a 100×100 SVG icon (no 192/512) and no service worker is registered (`index.html:428-429`), so installability is unreliable.

## Prioritized recommendation preview

- **P0 — Trust & funnel integrity:** Correct privacy claim, just-in-time photo notice, Privacy/About/Contact; inline validation + focus; results directly after calculator + resume visibility; safety floors and context-sensitive BMI thresholds with clinician/editor review.
- **P1 — Conversion & retention:** Trim mobile hero + live BMI; hide Goal pace unless relevant; meal history/edit/rematch; stop silent calibration revert; clean Print/Share summary; fix contrast and touch targets.
- **P2 — Clarity & system hygiene:** Copy-table fixes; activity examples, optional grouping, unit persistence; dedupe button/print CSS; add Katori attribution and licence.
- **P3 — Instrument & polish:** Privacy-first event counters, CI Lighthouse/axe; PWA icons/service worker only if installs matter.

## Assumptions & hypotheses (flagged)

- **H1:** Most traffic is mobile and India-heavy; unverified (no analytics), inferred from dataset emphasis. Check mobile event mix and 5-user tests.
- **H2:** "Free" and "no account" drive choice for this audience; unverified, cheap to state accurately.
- **H3:** Calibration is a retention feature, not a first-session promise; validate after section-order fix.
- **H4:** Local server represents production config (health reported Gemini, nutrition, FDC configured). Actual scan accuracy/latency, iOS camera/HEIC behaviour and screen-reader output were **not** tested; those findings rely on code and standards.
- **H5:** South Asian threshold relevance comes from NICE NG246; actual user-perception impact (stigma, trust) needs interview confirmation.
