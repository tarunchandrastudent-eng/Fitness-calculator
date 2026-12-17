# FitCalc — User Pain-Point Research Report

**Prepared:** 16 Dec 2026 · **Role:** UX Research (product audit team)
**Product:** FitCalc — free, no-account, browser BMI / BMR–TDEE / macro / waist-to-height calculator with meal-photo scan, local-only weight log and trend-based "calibrated maintenance" estimate.
**Scope:** adult general consumers (18+), secondary fit for Indian users. All quotations are verbatim from pages retrieved on 16 Dec 2026; nothing is invented. Source tags in brackets map to §9.

---

## 1. Executive summary

1. **Logging friction is the category's most consistent voiced failure** — not missing features, but the taps between "I ate" and "it's logged" (A1, A4; [S1][S2][S3][S4]).
2. **Barcode, photo/voice logging and custom macro goals are now paid features at every major competitor** — verified on App Store listings [S9]: MFP PREMIUM lists "barcode scan, meal scan & voice logging"; Lose It! PREMIUM lists "Barcode Scanner"; Cal AI states "FOOD SCANNING ANALYSIS RESULTS REQUIRE A SUBSCRIPTION"; Cronometer keeps barcodes free but puts photo/voice logging in Gold (B1).
3. **Ads now interrupt logging itself**: Cronometer's most recent 40 reviews repeatedly describe ads mid-entry, including one while typing a food search (B2, [S2]).
4. **Photo scanning is wanted but not trusted**: misidentified dishes cannot be corrected, photo results regressed after updates, and users ask to add a text description to a photo (A2, D2; [S2][S3]).
5. **Search quality silently kills logging**: near-exact name matching returns nothing, so users give up or build custom entries (A3, [S2][S3]).
6. **Paid plans do not buy reliability**: logouts, "cannot connect to server", entitlement glitches and slow loading appear among paying reviewers across MFP, Cronometer and HealthifyMe (B3, A5, D4).
7. **Trust and privacy are live**: MFP reviewers allege data-mining with "no way to opt out" and resent AI features that cannot be switched off (E1, E3; [S1]).
8. **Indian users face a specific gap**: local dishes are why they choose HealthifyMe, yet branded/healthy foods are missing, cannot be added, and photo estimates ignore package labels (D3, [S3][S5]).
9. **Medical-safety framing is thin**: CDC itself states BMI "does not distinguish between fat, muscle, and bone mass" [S6], yet calculators rarely disclose assumptions, ranges or calorie floors.
10. **FitCalc's structural bets match these needs** — no account, no ads, free tools, Indian recipes (Katori, CC BY 4.0), trend-calibrated maintenance. Risks: scan trust, search/portion UX, explaining numbers, overstating precision.

---

## 2. Method & sources accessed

**Worked:** Apple App Store customer-review RSS feeds (JSON, most recent page) for MyFitnessPal (US), Cronometer (US), HealthifyMe (India): **40 reviews each, 120 total**, with rating, version and date [S1–S3]. Apple iTunes Search API for five current App Store listings to verify paywall scope [S9]. Hacker News Algolia API [S4]. One GitHub issue on Indian food-data modelling [S5]. CDC BMI page [S6]. PubMed metadata for three systematic reviews, **titles only, abstracts not analysed** [S7]. FitCalc README/docs for baseline scope [S8].

**Failed (see §8):** Reddit (www, old, JSON, `r.jina.ai`, Redlib) returned 403/429 or empty shells; Trustpilot 403; G2, Capterra, Product Hunt, Google Play not retrievable; web search tool HTTP 402; DuckDuckGo/Mojeek served CAPTCHAs; Bing returned irrelevant results. **No search snippets were relied on.**

---

## 3. Pain points

Labels: **Verified fact** · **Repeated user feedback** · **Individual opinion** · **Interpretation** · **Hypothesis**. "Independent sources" counts distinct apps/threads/authors, stated honestly.

### A. Time-related

**A1 — Logging a meal takes too many screens and taps** · Cat A · **High severity · Common frequency · Repeated user feedback**
- **Description:** Finding a food, setting a portion, confirming and checking the day's total each need navigation; users lose the thread and stop logging.
- **Quotes:** "Unorganized cluttered screens , can’t see your total log unless you click on an another screen, multiple clicks for all info." — Slickreview, 1★, MFP v26.49.0, 13 Dec 2026 [S1]. "The logging functionality is clunky and somewhat annoying." — Z3Stratoguy, 3★, MFP, 10 Dec 2026 [S1]. "It's soooo tedious as to be almost impossible to keep up with." — htoe8n324nt, HN, 25 Jun 2018 [S4].
- **Supporting sources:** MFP reviews [S1]; Cronometer [S2] (see B2); HN threads id=17393955 and id=13483865 (michaelsbradley, 25 Jan 2017: "time-consuming, tedious") [S4]. **4 independent sources across 2 platforms.**
- **Segment:** Daily loggers; people with ADHD or short breaks (see C5).
- **Competitors:** Copy/recents (MFP), Repeat Items (Cronometer Gold), Healthify snap. Insufficient: each still ends in multi-screen confirmation and fast paths are paid.
- **FitCalc opportunity:** Single editable today-log — type-ahead over Katori + USDA, one-tap "½ / 1 / 2 katori" chips, running totals on the same screen, scan result inline and editable.

**A2 — Photo scans misidentify dishes and cannot be corrected quickly** · Cat A/D · **High · Common · Repeated user feedback**
- **Description:** Photos are fast only when right; correcting a wrong result is slow or impossible, costing more time than manual search.
- **Quotes:** "you not able to correct name or macros if it is identified wrongly , there is no way, as when you take a snap again the ai picks the same wrong one." — Sreeblr, 4★, HealthifyMe 12.0.2, 7 Oct 2026 [S3]. "After taking photo shows wrong instead of actual food ,previously it was good after update facing this problem" — Ramesh Babu R, 3★, HealthifyMe, 11 Aug 2026 [S3]. "Since the update, it is terrible. Same foods but drastically different output." — Filed Update, 1★, Cronometer 4.60.8, 12 Dec 2026 [S2]. "you should be able to describe the food along with the photo … I couldn't get it to identify the meat as salmon instead of chicken." — alligator allie, 3★, Cronometer, 4 Dec 2026 [S2].
- **Supporting sources:** App Store IN [S3], App Store US [S2], HN id=6732035 (Pamar, 2013: "how can this work with any reasonable accuracy?") [S4]. **3 independent sources.**
- **Segment:** New users trying scan first; restaurant/traveller eaters.
- **Competitors:** LLM vision + database lookup (MFP, Cronometer Gold, Healthify, Cal AI). Insufficient: output presented as final answer, not editable hypothesis; correction sometimes impossible or paid.
- **FitCalc opportunity:** Every scan opens as a pre-filled editable list (dish, household portion, kcal range) with free-text "what was in it?" re-query; show source badge per item.

**A3 — Search fails to find common foods** · Cat A · **High · Common · Repeated user feedback**
- **Description:** Users must guess the database's exact name; near-matches return nothing.
- **Quotes:** "When I searched for 'Madeleine cookies Entenmann's,' nothing came up because the exact listing is 'Entenmann’s, Ultimate Madeleines.' It needs better elastic search." — Bluedalmatian1, 3★, Cronometer 4.60.7, 30 Nov 2026 [S2]. "even when I do a search this app comes up with completely random things" — Norahwld, 2★, Cronometer, 28 Nov 2026 [S2]. "Takes forever to load foods from the directory if you want to track food" — Urban_Maniac, 2★, HealthifyMe, 18 Aug 2026 [S3].
- **Supporting sources:** App Store US [S2], App Store IN [S3]. **2 independent apps, 3 reviewers.**
- **Segment:** Mixed-cuisine eaters, branded and regional foods.
- **Competitors:** Exact-ish search over curated DB (Cronometer "1.1 million verified foods") and MFP's user-contributed DB. Insufficient for spelling variants, transliterations (dal/dhal/daal; roti/chapati) and Indian brands.
- **FitCalc opportunity:** Server-side fuzzy/alias search across Katori, USDA and Open Food Facts with curated synonym list and "did you mean" chips.

**A4 — Re-entering the same meals every day** · Cat A · **Medium · Common · Repeated user feedback**
- **Description:** People rotate 10–20 meals; apps make them rebuild them.
- **Quotes/evidence:** Cronometer kcas33 (4★, 23 Nov 2026) asks how to copy a previous day's meal [S2]; Healthify Chacs101 (1★, 3 Oct 2026) cannot find a previously photo-added entry to reuse [S3]; MFP tanner rights (5★, 14 Dec 2026): "I love that I can also copy meals over from day to day." [S1]. **3 independent sources.**
- **Competitors:** Copy-meal / recents / favourites; Repeat Items is Gold. Insufficient: paid, buried or per-item only.
- **FitCalc opportunity:** "Recent meals" strip on the log; tap to re-add yesterday's breakfast with same portions. Local storage only.

**A5 — App and logging speed** · Cat A · **Medium · Common · Repeated user feedback**
- **Quotes:** "the app is still laggy, slow and buggy" — Ejst 808, 1★, MFP, 10 Dec 2026 [S1]; "it can take several minutes before the app finishes loading" — marzvrover, 2★, Cronometer, 25 Nov 2026 [S2]; "The logging and editing and adding images from photos is damn slow" — Rishabh The Great, 1★, HealthifyMe, 12 Nov 2026 [S3]. **3 independent apps.**
- **Segment:** Daily active loggers, older devices.
- **FitCalc opportunity:** Static page + small JS is already fast; keep scan path lightweight and lazy-load camera.

### B. Money-related

**B1 — Core logging tools paywalled; subscriptions creep** · Cat B · **High · Common · Verified fact + Repeated user feedback**
- **Description:** Basic logging (barcode, photo, custom goals, ad-free use) sits behind subscriptions.
- **Verified facts (App Store listings, 16 Dec 2026)** [S9]: MFP PREMIUM — "Faster calorie counting with barcode scan, meal scan & voice logging", "Customized macro, calorie & nutrition goals", "Ad-free logging". Lose It! PREMIUM — "Barcode Scanner", "Photo Meal Logging". Cal AI — "FOOD SCANNING ANALYSIS RESULTS REQUIRE A SUBSCRIPTION". Cronometer — "Scan barcodes for free"; "Photo & Voice Logging" requires Gold.
- **Quotes:** "Absolutely horrible app to follow macros of your daily intake unless you pay for premium." — Yupyou, 1★, MFP, 14 Dec 2026; "You can’t use any of the features w/o paying." — K Stormborn, 1★, MFP, 14 Dec 2026; "Required me to do the upgrade to track fiber." — Z3Stratoguy, 3★, MFP, 10 Dec 2026 [S1]. **5 listings + 3 reviewers.**
- **Segment:** Price-sensitive users, students, Indian users facing ₹1,499/yr (see B3).
- **Competitors:** The paywalls above. Insufficient: free tiers degrade to manual entry + ads.
- **FitCalc opportunity:** State permanently "all tools free, no account, no ads"; if caps are needed, cap AI scans, never barcode lookup.

**B2 — Ads interrupt the act of logging** · Cat B · **High · Common (Cronometer, 2026) · Repeated user feedback**
- **Quotes:** "the next letter you type is actually a tap on the ad" — Bob with a Bob, 1★, 9 Dec 2026; "Now they pop up right after you tried adding food." — sensitive person, 1★, 25 Nov 2026; "ads pop up in the middle of entering food … I don’t need to see a gambling add in the middle of trying to log my eggs." — B00mSt1ck22!, 1★, 13 Dec 2026; "having an ad pop up while I’m trying enter a food … creates friction and makes me less likely to stick with using the app." — pasticheproject, 4★, 4 Dec 2026 [S2].
- **Supporting sources:** 8+ Cronometer reviews in one page of 40 [S2]. **1 app, multiple independent reviewers.**
- **Segment:** Free-tier loggers during meals/work.
- **Competitors:** Ad-supported free tiers (Cronometer; MFP upsell popups — "only offers 'Go Premium'", ElBoochino, 2★, MFP, 13 Dec 2026 [S1]). Insufficient: monetisation collides with the logging moment.
- **FitCalc opportunity:** "No ads" next to share/print and in footer.

**B3 — Billing, trials, refunds and cancellation friction** · Cat B · **High · Common · Repeated user feedback**
- **Quotes:** "I even got charged 80$ for a yearly subscription that I did not want and never authorized." — Jabcqki, 1★, MFP, 13 Dec 2026 [S1]; "I have accidentally paid the yearly fee 3x in 2 days." — Skixemekxoc, 3★, Cronometer, 10 Dec 2026 [S2]; "There is no way in the app to cancel currently." — Pravin Jackson, 1★, HealthifyMe, 19 Nov 2026; "they have charged me the most expensive version while I just wanted the basic calorie counting" — legitleggo, 2★, HealthifyMe, 26 Oct 2026 [S3]. **3 independent apps.**
- **Segment:** Trial users, non-native-English users, Indian subscribers (₹1,499/yr).
- **Competitors:** Subscription apps. Insufficient: billing entitlement and cancellation errors persist across all three.
- **FitCalc opportunity:** No billing exists to go wrong; "no subscription, no trial, no card" is a direct documented antidote.

**B4 — Data portability gated** · Cat B · **Medium · Individual–Common · Individual opinion**
- **Quotes:** "you can’t even export your own food logged data" — Shekhar Narang, 1★, HealthifyMe, 26 Oct 2026 [S3]; "sharing custom entries should be a non-subscription feature" — jlizotte09, 4★, Cronometer, 29 Nov 2026 [S2]. **2 independent apps.**
- **Competitors:** Export/share behind paywalls. Insufficient: locks user data in.
- **FitCalc opportunity:** "Export my log (CSV/JSON)" + import; with local storage, export *is* backup.

### C. Usability

**C1 — Cluttered, bloated interfaces; "can't find X"** · Cat C · **High · Common · Repeated user feedback**
- **Quotes:** "I can’t find the daily log. App changed and it is not intuitive." — EBBIGPOPPA, 1★, MFP, 13 Dec 2026 [S1]; "its dumb ui and so much clutter inside makes it hard to stick to this app" — adtiy, 2★, HealthifyMe, 12 Sep 2026; "A basic graph is hidden under three sub menus and the home page only focuses you just giving this all you data." — Vikartist253, 1★, HealthifyMe, 19 Nov 2026 [S3]; "Used to love this app … Now it’s more difficult to navigate" — Win.vee, MFP, 11 Dec 2026 [S1]. **2 apps, 4 reviewers.**
- **Segment:** Returning users, newcomers.
- **Competitors:** Feature-rich dashboards (scores, coaches, streaks, AI chat). Insufficient: footprint is the problem.
- **FitCalc opportunity:** One screen per job: Calculate → result card with ranges; Log → today's meals/totals; Trend → weight line + calibrated maintenance. No dashboards/scores/chat.

**C2 — Goals, calories and adjustments feel arbitrary** · Cat C · **Medium · Common · Repeated user feedback + Interpretation (framing)**
- **Quotes:** "if you don’t eat 1200 cal a day normally it won’t calculate your projected weight loss and it makes weird adjustments to calories allowed for the day and leads you to think it’s ok to eat more." — Catamish1017, 3★, MFP, 13 Dec 2026; "I’d like to see more flexibility in goals." — TexasNana516, 3★, MFP, 13 Dec 2026 [S1]; "it’s complicated to even set it up." — Jabcqki, 1★, MFP, 13 Dec 2026 [S1]. **1 app (plus C3/C4 below); frequency observed, not generalisable.**
- **Segment:** Beginners, lower-body-mass users, anyone wanting to know *why*.
- **Competitors:** Opaque goal engines with auto-adjustments. Insufficient: numbers look authoritative but unexplained.
- **FitCalc opportunity:** Show Mifflin–St Jeor vs Katch–McArdle as a range, activity multiplier, plain sentence ("estimate within roughly ±10%; confirmed by your weight trend"), and a calorie-floor warning.

**C3 — Unit, portion and serving-size confusion** · Cat C · **Medium · Common · Repeated user feedback (thin)**
- **Quote:** "hold random numbers in my head (weights, measurements etc…)" — pasticheproject, Cronometer, 4 Dec 2026 [S2]. Healthify reviewers report portions not matching pack labels (D2) [S3].
- **Context:** A 2017 systematic review examined portion-size estimation instruments for minority ethnic groups in the UK (Almiron-Roig et al., *Nutrition Reviews* 75(3):188–213; metadata only) [S7].
- **Segment:** Users of non-Western mixed dishes and packaged foods.
- **Competitors:** Generic gram/cup/serving dropdowns. Insufficient: don't map to how people actually serve food.
- **FitCalc opportunity:** Household measures first ("1 katori / 1 roti / 1 bowl / 1 plate") with grams shown; label serving size for packaged items.

**C4 — Redesigns break learned habits** · Cat C · **Medium · Common · Repeated user feedback**
- **Quotes:** "Miss the old version from about 5 years ago." — Slickreview, MFP, 13 Dec 2026 [S1]; "The latest update ruined this app" — Norahwld, Cronometer, 28 Nov 2026 [S2]; "I loved this app been using for so long but … they worsened it" — adtiy, HealthifyMe, 12 Sep 2026 [S3]. **3 independent apps.**
- **Competitors:** Frequent redesigns/feature pushes. Insufficient: erodes trust and muscle memory.
- **FitCalc opportunity:** Stability as a promise; change layout/calculations only for correctness.

**C5 — Not designed for cognitive load or accessibility** · Cat C · **Medium · Individual · Individual opinion**
- **Quotes:** pasticheproject (B2) explicitly links mid-entry ads to ADHD friction [S2]; "Surprised that an app on this era doesn’t support dark mode" — Shouvikme, 1★, HealthifyMe, 24 Nov 2026 [S3].
- **Segment:** Neurodivergent users, low-vision users, night loggers.
- **FitCalc opportunity:** `prefers-color-scheme` dark mode, visible focus states, 44px targets, no timed interactions, plain labels.

### D. Technical

**D1 — Food database accuracy and inconsistent entries** · Cat D · **High · Common · Repeated user feedback; Interpretation for cause**
- **Quotes:** "It went from being a solid app where you could just scan the barcode and everything would be accurate. To now most information is inaccurate and you have to edit it." — polynoelle, 1★, MFP, 10 Dec 2026; "The database library needs cleanup." — Z3Stratoguy, 3★, MFP, 10 Dec 2026 [S1]. Healthify label mismatch quoted in D2 [S3]. **2 apps.**
- **Interpretation:** Complaints centre on *variant mismatch* (same name; different brand/preparation) rather than absent data.
- **Competitors:** User-contributed MFP DB; curated Cronometer DB. Insufficient: provenance invisible, variants conflated.
- **FitCalc opportunity:** Attach provenance and preparation state to each row (Katori recipe / USDA FDC ID / Open Food Facts barcode) and display it; show "unknown" not 0 for missing nutrients.

**D2 — Photo and portion estimates unreliable, especially mixed dishes and branded packs** · Cat D · **High · Common · Repeated user feedback + Verified fact**
- **Quotes:** "I took the subscription on oct 31st 2026 by paying 1499/- … I tested packed item with search and also tried image based estimation where … it does not reflect the nutrients as per the label instead added more calories and nutrient volumes to it." — AppleuserGan, 2★, HealthifyMe, 3 Nov 2026, who also notes "there is no option to adjust manually" [S3]; "even a branded package also with snap including nutrient facts , AI picks wrong macros." — Sreeblr, 4★, HealthifyMe, 7 Oct 2026 [S3]. **1 app (plus D3, A2).**
- **Verified marketing tension:** Healthify listing claims "AI image based nutrition tracking is a lot more accurate than people think" and an "INFINITE" database [S9]; its reviewers report wrong foods and macros.
- **Competitors:** Vision-only estimation (Healthify, Cal AI, Cronometer Gold, MFP meal scan). Insufficient: treats a guess as a measurement.
- **FitCalc opportunity:** Barcode → Open Food Facts wins over vision; otherwise show kcal range and make every field editable in place.

**D3 — Indian and South Asian food gaps, and no way to fill them** · Cat D · **High · Common for Indian users · Repeated user feedback + Individual opinion + Verified fact**
- **Quotes:** "has wide range of Indian dishes as options which are missing elsewhere." — e₹S, 3★, HealthifyMe, 23 Nov 2026; "A lot of healthy products are missing and there is no way to add them manually in the App!" — shubhamghulefit, 2★, 4 Dec 2026; "Where is the custom calories/proteing logging section? Totally useless at times." — mohak sehgal, 1★, 20 Sep 2026; "Need to revise nutrient information for country delight products especially 25gm protein milk, it is very different from what is written behind package" — Qwerty1_user, 3★, 28 Sep 2026; "I keep having to suggest the foods and still they’re not added." — Anonir01, 2★, 18 Sep 2026 [S3]. **5 reviewers, 1 app + 1 developer issue.**
- **Practitioner evidence:** GitHub MyoSphere #3 (22 Nov 2026) [S5] flags IFCT 2017 reuse/licensing unresolved, raw vs cooked vs drained states conflated, homemade dishes needing weighed ingredients "including oil, rather than generic dish guesses", and warns Open Food Facts records "must not be presented as laboratory-verified".
- **FitCalc baseline:** Katori Indian recipe dataset (CC BY 4.0) covers calories and macros only; micronutrients absent [S8].
- **Competitors:** HealthifyME and Indian alternatives. Insufficient: no custom-food entry or correction path; label data ignored.
- **FitCalc opportunity:** Brand/state-labelled search rows; user-added custom dish marked "user-entered"; source badge per line; Open Food Facts barcode for common Indian packaged items labelled community-sourced.

**D4 — Logins, sync, logout loops and lost data** · Cat D · **High · Common · Repeated user feedback**
- **Quotes:** "the app logs me out every day and when I enter my info to log back in it says cannot connect to server, so I have to delete the app and redownload it." — horrible unsatisfactory app, 3★, MFP, 14 Dec 2026; "I’m so tired of this app logging me out every couple of days." — adjjfirn, 1★, MFP, 10 Dec 2026; "the newer versions with the AI features are buggy — changing your diary settings, losing options, losing saved meals in part or full." — Physical location, 4★, MFP, 10 Dec 2026 [S1]; "My network is much better but this app isn’t logging" — Ghanta nick name, 1★, HealthifyMe, 16 Oct 2026 [S3]. **2 independent apps, 4 reviewers.**
- **Segment:** Paying, long-tenure users most affected (lost history).
- **Competitors:** Account-based sync. Insufficient: auth/sync is where reliability visibly breaks.
- **FitCalc opportunity:** No account removes this bug class; counter-trade-off honestly: state logs stay on this device; one-click export/import for backup or device move.

### E. Unsolved needs

**E1 — "Just give me a food diary, not AI"** · Cat E · **Medium · Common (MFP, 2026) · Repeated user feedback**
- **Quotes:** "I just want a food diary, not AI slop with no way to turn it off. Been a paid user for years but not anymore." — ray51538, 1★, 10 Dec 2026; "Turn off AI. Turn off coach. These should be optional." — TK at 912, 1★, 12 Dec 2026; "Now every second screen is littered with dark UI design patterns to coax users to use the AI tool. And there is no option anywhere to disable it." — nickb013, 1★, 12 Dec 2026 [S1]. **1 app, 3 reviewers in one week.**
- **Segment:** Long-time paying users who want manual tools.
- **Competitors:** AI-coach forward products (MFP, Healthify). Insufficient: forced, not opt-in.
- **FitCalc opportunity:** AI only for photo → food items; calculator and manual search work without it; scan section collapsible; say so.

**E2 — Transparent ranges and provenance instead of false precision** · Cat E · **Medium · Emerging · Interpretation supported by facts**
- **Basis:** MyoSphere #3 asks that community-contributed records not be presented as verified and unknown nutrients not become zero [S5]; Healthify/Cronometer reviewers report wildly disagreeing results [S2][S3]; CDC says BMI must be read with other factors [S6].
- **FitCalc opportunity:** Every estimate (BMR, TDEE, meal kcal, calibrated maintenance) shows a range, method name and source badge; "not tracked" instead of 0; "not medical advice" line.

**E3 — No-account, private tracking** · Cat E · **Medium–High · Emerging · Individual opinions + Interpretation; demand size = Hypothesis**
- **Basis (proxy evidence only):** "it’s a massive privacy violation now. All it is now is a data mining platform in a fancy costume, with no way to opt out of any of it." — ChaoticFeylock, 2★, 10 Dec 2026; "the AI scariness it terrifies me to trust any data protection" — Pre6201, 1★, 9 Dec 2026 [S1]; "I refuse to add yet another subscription to my life" — K Stormborn, 14 Dec 2026 [S1]; Vikartist253 calls Healthify "a sales app that only wants ur data" [S3].
- **Caveat:** No quote explicitly asked for a "no-account calculator". Demand inferred; flagged as Interpretation/Hypothesis.
- **FitCalc opportunity:** First-load statement "No account. No ads. Nothing leaves your browser except the photo you choose to scan." State server visibility (photo → Gemini; food names → USDA/Open Food Facts).

**E4 — Trend-based maintenance without complex formulas** · Cat E · **Medium · Unknown · Hypothesis**
- **Basis:** No direct request found. Adjacent: opaque adjustments annoy users (C2); long-tenure reviewers persist with opaque numbers (MFP 57 weeks; Healthify two years).
- **FitCalc opportunity:** Sentence-form explanation ("Over 14 days you averaged X kcal and trend moved Y; maintenance near Z (range)") with an explicit low-confidence state under 7 weigh-ins/14 days; Mifflin–St Jeor only as a starting bracket.

**E5 — Printable / shareable summary for doctor or dietitian** · Cat E · **Low–Medium · Unknown · Hypothesis**
- **Basis:** No direct request retrieved. Adjacent: users value clinician-grade micronutrients (Cronometer 5★ reviewers citing sodium/vitamins; one with diabetes and kidney disease) [S2] and complain logs are trapped (B4, D4).
- **FitCalc opportunity:** One-page printout: inputs, method, ranges, waist-to-height, weight trend, calibrated maintenance, disclaimer; free.

---

## 4. Ranked summary table

Score = severity (H=3, M=2, L=1) × frequency (Common=3, Emerging/Individual=1–2) × FitCalc fit (H=3, M=2, L=1). Fit = shippable by a small static page + Node proxy in weeks.

| Rank | ID | Pain point | Cat | Sev | Freq | Fit | Score | Evidence strength |
|---|---|---|---|---|---|---|---|---|
| 1 | B1 | Paywalled photo/barcode/macros | B | High | Common | High | 27 | Verified fact + Repeated feedback |
| 2 | D2 | Photo/portion estimates wrong, hard to fix | D | High | Common | High | 27 | Repeated user feedback |
| 3 | D3 | Indian foods missing / can't add or correct | D | High | Common (IN) | High | 27 | Repeated feedback + fact |
| 4 | A2 | Scan misidentification + correction loop | A | High | Common | High | 27 | Repeated user feedback |
| 5 | A1 | Too many taps to log | A | High | Common | High | 27 | Repeated user feedback |
| 6 | B2 | Ads interrupting logging | B | High | Common | High | 27 | Repeated user feedback |
| 7 | D4 | Logout / sync / lost data | D | High | Common | High | 27 | Repeated user feedback |
| 8 | A3 | Search can't find foods | A | High | Common | High | 27 | Repeated user feedback |
| 9 | C1 | Clutter; can't find the diary | C | High | Common | High | 27 | Repeated user feedback |
| 10 | E1 | Forced AI / "just a food diary" | E | Medium | Common | High | 18 | Repeated user feedback |
| 11 | D1 | Database inconsistencies | D | High | Common | Medium | 18 | Repeated + Interpretation |
| 12 | C2 | Opaque calorie goals/adjustments | C | Medium | Common | High | 18 | Repeated feedback |
| 13 | C3 | Portion/unit confusion | C | Medium | Common | High | 18 | Repeated (thin) |
| 14 | B3 | Billing/refund/cancellation | B | High | Common | Medium | 18 | Repeated feedback |
| 15 | A4 | Re-entering same meals | A | Medium | Common | High | 18 | Repeated feedback |
| 16 | E2 | Ranges & provenance | E | Medium | Emerging | High | 12–18 | Interpretation |
| 17 | E3 | No-account privacy | E | Med–High | Emerging | High | 12–18 | Individual opinions + Interpretation |
| 18 | C5 | Accessibility / cognitive load | C | Medium | Individual | High | 12 | Individual opinions |
| 19 | E4 | Trend-based maintenance | E | Medium | Unknown | High | 6–18 | Hypothesis |
| 20 | E5 | Clinician-friendly printout | E | Low–Med | Unknown | High | 6–12 | Hypothesis |

---

## 5. India / South Asian findings

*Evidence comes almost entirely from one app's Indian App Store reviews [S3] plus one GitHub issue [S5], so treat as directional.*

- **Local dishes drive choice:** "has wide range of Indian dishes as options which are missing elsewhere" (e₹S, 3★, 23 Nov 2026) validates FitCalc surfacing Katori recipes first.
- **Gap is breadth and control:** missing healthy/branded products and no manual add (shubhamghulefit, mohak sehgal, Anonir01; see D3).
- **Label accuracy for Indian packaged foods recurs:** Country Delight 25 g protein milk mismatch (Qwerty1_user); "even a branded package also with snap including nutrient facts , AI picks wrong macros" (Sreeblr, 7 Oct 2026) [S3].
- **Mixed-dish photo scanning is weakest:** "After taking photo shows wrong instead of actual food" (Ramesh Babu R, 11 Aug 2026); no correction path (Sreeblr) [S3].
- **Billing localisation matters:** ₹1,499 paid by AppleuserGan (3 Nov 2026) without label-matched results; same reviewer: "for unpacked meals we consume will lead to wrong perspection" [S3].
- **Data modelling:** IFCT 2017 reference table has reuse/licensing uncertainty; raw/cooked states, oil in homemade dishes, and basics (toned milk, curd, oats, tofu, bread, peanut butter) are missing in a developer-built Indian food library [S5]. Katori covers calories/macros only, no micros [S8].
- **Weak points:** no Reddit India threads, no Hindi-language research; Healthify reviews may skew to coaching customers; generalising "Indian users want X" beyond these observations is unsupported.

---

## 6. Trust, privacy and medical safety

- **Privacy fears are explicit:** data-mining quote and "AI scariness" (E3) [S1]; one paying MFP reviewer was unsettled by support requesting "an intrusive laundry list of information including my physical location, my ISP" (Physical location, 10 Dec 2026) [S1].
- **Data lock-in:** "you can’t even export your own food logged data" (Shekhar Narang, 26 Oct 2026) [S3]; a 1★ Healthify reviewer (mrnnn111, 12 Aug 2026) claims Apple Health sync only pulls in, never writes out [S3].
- **Eating-disorder signals exist but thin:** a single flippant Healthify 5★ review (Garam Samose, 15 Nov 2026): "I love how this app gave me eating disorder. Now I cant eat without tracking it. On the brighter side, I lost around 20 kgs. 😊" [S3]. Illustrates streak/tracking pressure; **not prevalence evidence**.
- **Calorie-floor sensitivity:** MFP odd adjustments around 1,200 kcal (Catamish1017, C2) [S1]. Outputs below commonly cited floors need a guardrail and note.
- **AI-nutrition distrust:** "I firmly believe they’re not only using AI to coach that they’re using AI to generate nutritional information" (polynoelle, 1★, MFP, 10 Dec 2026) [S1] — perception, not verified about MFP; shows mixing AI text with database numbers erodes confidence in both.
- **Public-health facts (verified):** CDC: **"BMI does not distinguish between fat, muscle, and bone mass."** and **"For individuals, BMI should be considered with other factors, such as blood pressure, cholesterol levels, and physical examination."** BMI is a screening measure, not a diagnosis [S6]. A 2017 systematic review specifically examined portion-size estimation instruments for minority ethnic groups in the UK (metadata only) [S7].
- **Implication:** table-stakes guardrails are (1) BMI = screening number, not diagnosis, with what it ignores; (2) ranges + equation names + "what this can't tell you"; (3) "not medical advice — talk to a clinician, especially if pregnant, under 18, managing an eating disorder or chronic condition."

---

## 7. Opportunity themes for FitCalc (prioritised)

1. **P0 — Make the scan editable and honest.** Editable food list, household portions, kcal range, source badge; barcode beats vision; free-text "what else was in it?" re-query. *(A2, D2, D3, E2)*
2. **P0 — Keep the free promise visible.** "Everything is free. No account. No ads." near scan/barcode and footer; never gate barcodes. *(B1, B2, B3, E3)*
3. **P0 — One-screen today log with recents.** Portion chips (½/1/2 katori, grams optional), recents strip, totals visible without navigation. *(A1, A4, C3)*
4. **P1 — Indian-first search and provenance.** Alias-aware search across Katori + USDA + Open Food Facts; source + preparation state per row; user-added dishes marked user-entered. *(A3, D1, D3)*
5. **P1 — Sane TDEE/macro presentation.** Mifflin–St Jeor and Katch–McArdle as a range, activity multiplier shown, floor warning, "estimate, confirmed by trend". *(C2, E2, safety)*
6. **P1 — Trust panel and local-data controls.** "What happens to your data" panel; Export/Import log; dark mode; AI confined to collapsible scan card. *(C5, D4, E1, E3, B4)*
7. **P2 — One-page clinician printout** with inputs, methods, ranges, waist-to-height, trend, maintenance, disclaimer. *(E5, E4)*
8. **P2 — Calibrated-maintenance explanation** in sentence form with an honest "not enough weigh-ins yet" state. *(E4)*

---

## 8. Research limitations & gaps

- **Reddit inaccessible:** www, old, JSON search, `r.jina.ai`, Redlib all failed (403/429/empty). No r/loseit, r/CICO, r/nutrition, r/fitness, r/MyFitnessPal, r/Cronometer or Indian fitness-sub thread was read; no claim about "users on Reddit" is made.
- **Small, recent app-review sample:** 40 most-recent reviews per app, one country each (US: MFP, Cronometer; IN: HealthifyMe). Skews toward people upset by a recent update; Cronometer's ad wave may be one-release.
- **No Google Play, G2, Capterra, Trustpilot, Product Hunt, YouTube comments or competitor forums** were retrievable; absence is a gap, not absence of complaints.
- **Web search unavailable** (HTTP 402; CAPTCHAs; irrelevant Bing results): sample is not representative of the category.
- **Hacker News comments are 2013–2018 and tech-skewed** — corroborate that logging tedium is structural and old, not its current frequency.
- **PubMed metadata only:** three reviews located, none read in full; no accuracy percentages claimed.
- **Explicitly weak claims:** E3 (no-account demand), E4, E5 are interpretation/hypothesis. Eating-disorder signal = one review. D1 "variant mismatch" cause = interpretation. India section = one app + one issue.
- **Not studied:** people who abandoned tracking apps, non-English-speaking Indian users, older adults, disabled users/AT users. No usability tests or interviews.

---

## 9. Source list (all accessed 16 Dec 2026)

**App Store listings (iTunes Search API) [S9]**
1. MyFitnessPal: Calorie Counter — https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718
2. Lose It! – Calorie Counter — https://apps.apple.com/us/app/lose-it-calorie-counter/id297368629
3. Cal AI – Calorie Tracker — https://apps.apple.com/us/app/cal-ai-calorie-tracker/id6480417616
4. Cronometer: Calorie Counter — https://apps.apple.com/us/app/cronometer-calorie-counter/id1145935738
5. Healthify: AI Calorie Tracker (IN) — https://apps.apple.com/in/app/healthify-ai-calorie-tracker/id943712366

**App Store customer reviews (RSS, page 1, most recent)**
6. [S1] MyFitnessPal — https://itunes.apple.com/us/rss/customerreviews/page=1/id=341232718/sortby=mostrecent/json (40 reviews, 9–14 Dec 2026)
7. [S2] Cronometer — https://itunes.apple.com/us/rss/customerreviews/page=1/id=1145935738/sortby=mostrecent/json (40 reviews, 23 Nov–14 Dec 2026)
8. [S3] HealthifyMe — https://itunes.apple.com/in/rss/customerreviews/page=1/id=943712366/sortby=mostrecent/json (40 reviews, 11 Aug–4 Dec 2026)

**Hacker News (Algolia API) [S4]**
9. "Losing 100 pounds in 276 days" — htoe8n324nt, 25 Jun 2018: https://news.ycombinator.com/item?id=17393955
10. Show HN: Bitesnap — michaelsbradley and m_ke, 25–26 Jan 2017: https://news.ycombinator.com/item?id=13483865
11. "A hand-held scanner for allergens, chemicals, nutrients, calories in food" — Pamar, 14 Nov 2013: https://news.ycombinator.com/item?id=6732035
12. "People are bad at reporting what they eat" — loeg, 21 Jan 2025: https://news.ycombinator.com/item?id=42782917
13. "You Can’t Trust What You Read About Nutrition" — jrapdx3, 7 Jan 2016: https://news.ycombinator.com/item?id=10857250

**Public health and research**
14. [S6] CDC, *About Body Mass Index (BMI)*, updated 16 Dec 2025: https://www.cdc.gov/bmi/about/index.html
15. [S7] Almiron-Roig E, et al. "Dietary assessment in minority ethnic groups: a systematic review of instruments for portion-size estimation in the United Kingdom." *Nutrition Reviews* 2017;75(3):188–213. PMID 28340101 (metadata only): https://pubmed.ncbi.nlm.nih.gov/28340101/
16. [S7] Kouvari M, et al. "The validity of technology-based dietary assessment methods in childhood and adolescence: a systematic review." *Crit Rev Food Sci Nutr* 2021;61(7):1065–1080. PMID 32308010 (metadata only): https://pubmed.ncbi.nlm.nih.gov/32308010/

**Developer / project sources**
17. [S5] GitHub issue, MyoSphere #3, "[Nutrition] Expand food database with verified Indian food composition data", 22 Nov 2026: https://github.com/CodingBunny06/MyoSphere/issues/3
18. [S8] FitCalc `README.md` and `docs/` (project files, 16 Dec 2026): Katori dataset covers calories and macros only, CC BY 4.0, no micronutrients.

**Attempted and unavailable:** Reddit (www, old, JSON, r.jina.ai, Redlib), Trustpilot, DuckDuckGo/Mojeek search, Google Play reviews, Bing (irrelevant results), the websearch tool (HTTP 402). No quotes or threads were drawn from these.
