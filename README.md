# FitCalc

FitCalc is a lightweight BMI and daily-calorie calculator with a meal-photo scan and food logging flow. The browser handles the interface; a small Node.js server keeps API keys off the client and calls Gemini, USDA FoodData Central, and Open Food Facts where configured.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env` and add your own API keys.
3. Start the app:

   ```powershell
   npm run start
   ```

4. Open `http://localhost:4173`.

`GEMINI_API_KEY` enables meal photo analysis. `FDC_API_KEY` is optional and adds broader nutrition matches. Do not commit `.env` or paste API keys into frontend files.

## Serving, compression and caching

`server.mjs` gzip-compresses text assets (HTML, CSS, JS, JSON) when the client accepts it and serves the self-hosted font files in `fonts/` with immutable one-year caching. HTML is sent `no-cache`. There is no CDN or TLS, and the server has no rate limiting or security headers yet — bind it to loopback only and complete the P3 hardening in `docs/AUDIT-AND-REDESIGN-STRATEGY.md` before any public deployment.

## Repository layout

```text
.
├── index.html, style.css, script.js, manifest.json   # Site and calculator
├── server.mjs                                        # Local API server
├── meal-scan.js, meal-scan.css                       # Meal scan UI
├── data/                                             # Licensed Indian recipe data + attribution
├── fonts/                                            # Self-hosted Archivo + Newsreader (SIL OFL)
├── training/                                         # Colab notebook and empty manifest template
├── docs/                                             # Research, benchmark, and meal-scan notes
├── test/                                             # Existing project checks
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
