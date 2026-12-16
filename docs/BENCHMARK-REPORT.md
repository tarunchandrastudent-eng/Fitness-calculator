# FitCalc website benchmark

Date: 28 November 2026

> Note: The interface was redesigned after this audit (flat editorial layout; no cards, glass, pills, grid background, or icon set). The scores below describe the previous layout and have not been re-measured.

## Method

- Ran `node test/fitcalc.test.js` (87 checks).
- Ran Lighthouse CLI 13.6.0 against FitCalc and three online BMI / calorie calculator references.
- Three mobile and three desktop Lighthouse runs per page; values below are medians.
- Lighthouse measured FitCalc through a local HTTP server. The server did not use compression, so its performance results may be slower than a properly configured production CDN. This audit covers initial page load, not every interaction.
- Raw Lighthouse HTML and JSON reports were kept locally and are not included in this repository. An earlier mobile smoke run was excluded from the 24-run comparison.

## Median Lighthouse scores

| Site | Device | Performance | Accessibility | Best Practices | SEO | FCP | LCP | CLS | TBT |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| FitCalc | Mobile | 91 | 96 | 100 | 100 | 1,790 ms | 3,268 ms | 0 | 0 ms |
| FitCalc | Desktop | 97 | 96 | 100 | 100 | 618 ms | 1,186 ms | 0 | 0 ms |
| Calculator.net BMI | Mobile | 95 | 75 | 100 | 100 | 1,561 ms | 2,727 ms | 0 | 31 ms |
| Calculator.net BMI | Desktop | 93 | 77 | 77 | 100 | 967 ms | 1,433 ms | 0.005 | 0 ms |
| TDEECalculator.net | Mobile | 59 | 87 | 54 | 100 | 2,769 ms | 2,769 ms | 0 | 1,628 ms |
| TDEECalculator.net | Desktop | 79 | 88 | 54 | 100 | 1,359 ms | 1,359 ms | 0.032 | 158 ms |
| NHS BMI tool | Mobile | 100 | 75 | 88 | 80 | 874 ms | 874 ms | 0 | 1 ms |
| NHS BMI tool | Desktop | 100 | 75 | 88 | 80 | 318 ms | 318 ms | 0 | 0 ms |

## Functional test run

`node test/fitcalc.test.js` finished with **83 passed, 4 failed** (87 total). The failures are four source-pattern checks: expected CSS token `--primary` (the app uses `--color-primary`), BMR expression naming, TDEE expression naming, and a `showToast` alias (the current implementation exposes `toast`). These appear to be test expectations that have drifted from the implementation; the suite does not import the production calculation code, so passing it alone would not prove full application behavior.

## Main FitCalc opportunities

1. **Improve mobile LCP.** FitCalc's median mobile LCP was 3.27 s versus 2.73 s on Calculator.net and 0.87 s on the NHS tool. Lighthouse identified render-blocking font/CSS/script resources; its estimated blocking opportunity was about 980 ms. Consider self-hosting/preloading the critical font, extracting critical CSS, and deferring nonessential JavaScript.
2. **Fix CTA contrast.** Lighthouse measured the hero CTA's white text on orange at 3.14:1, below the 4.5:1 normal-text target. Darken the orange or use a darker text color, then recheck.
3. **Make the calculate button name match its visible label.** Its accessible label says “Calculate my daily targets” while the visible text says “Show my targets.” Align the accessible name with the visible label.
4. **Keep the current stability strengths.** FitCalc had median CLS 0 and TBT 0 ms on both devices, and scored 100 for Best Practices and SEO in this run.

## Limits

This comparison is a point-in-time synthetic audit. Results can vary by network, cache, server/CDN, device emulation, and each site's current content. It does not establish medical accuracy, conversion, or real-user performance.
