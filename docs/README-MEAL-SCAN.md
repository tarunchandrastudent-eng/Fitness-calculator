# FitCalc meal scan

The meal scan has three separate jobs: Gemini identifies visible food and estimates a portion range; the local Katori Indian recipe dataset, USDA FoodData Central, or an Open Food Facts package label supplies nutrient values; FitCalc scales those values by the grams the user confirms. The model does not generate calorie or micronutrient totals.

## Run it locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env` in this folder.
3. Add a Gemini API key to `.env` for photo reading. A USDA FoodData Central API key is optional and adds wider food matches and available micronutrients. Keep keys out of browser code and source control. The `.gitignore` already excludes `.env`.
4. Start the app with `npm run start`.
5. Open `http://localhost:4173` and calculate a daily target before using the remaining-calorie display.

Gemini keys are available from [Google AI Studio](https://aistudio.google.com/app/apikey). Request a [USDA FoodData Central API key](https://fdc.nal.usda.gov/api-key-signup.html). Packaged barcode lookup uses the public [Open Food Facts API](https://openfoodfacts.github.io/documentation/); no key is needed for that lookup.

The default model is `gemini-3.8-flash`; set `GEMINI_MODEL` in `.env` if you want to compare a different available Gemini model. Image scans use the API key only on the server. For personal meal photos, use a paid Gemini API project: Google says unpaid API content may be used to improve its services. Review the current [Gemini API pricing and data terms](https://ai.google.dev/gemini-api/docs/pricing) before choosing a tier.

## Deploying

This repository previously contained only static files. The scan endpoint now runs in `server.mjs`; a static-only host cannot run it. Deploy the Node server and frontend on a host that supports Node, or adapt the same two API routes to that host's serverless functions. Set `GEMINI_API_KEY`, `FDC_API_KEY`, and `GEMINI_MODEL` as server environment secrets in the hosting dashboard. Never add API keys to `script.js`, HTML, or the public repository. The local server binds to `127.0.0.1` by default.

## What the estimate means

- Food identity and portion weight are visual estimates. Mixed dishes can hide oil, sugar, sauces, and ingredients; add a note and correct grams and food matches before saving.
- Nutrient values are per 100 g database records scaled to the reviewed amount. A close database match is not the same as a measured recipe.
- Missing nutrient fields remain blank; they are not treated as zero. A scan cannot be logged until energy and the three macros are available for every included food.
- The bundled [Indian recipe dataset](../data/README.md) covers 63 dishes in 128 stated home, restaurant, and dhaba preparations. It supplies calories, protein, carbohydrates, and fat only. Micronutrients remain blank for these matches; FitCalc does not invent them. The recipe values are estimates, not laboratory measurements.
- Other foods can use USDA FoodData Central when an `FDC_API_KEY` is configured; USDA records may not represent an Indian regional recipe. The official ICMR-NIN [Indian Food Composition Tables 2017](https://nin.res.in/ebooks/IFCT2017_16122024.pdf) are an important reference, but are not bundled here because their publication restricts electronic reuse in products without written permission.
- Barcode results use Open Food Facts when that exact product has a record. Check that the product and label match the package in hand.

Photos are resized in the browser, sent to Gemini for analysis, and are not written to disk or stored in FitCalc. Meal entries are kept in this browser's local storage on this device. Nutrition estimates are for general wellness, not medical advice.

## Indian nutrition data and model training

See [Indian nutrition data research](INDIAN-NUTRITION-DATA-RESEARCH.md) for source coverage, licensing, and data-quality notes. The Colab tuning workflow and its requirements are documented in [training/README.md](../training/README.md); it requires human-reviewed meal photos/labels and Google Cloud resources. Tuning is disabled by default and does not train nutrition values.
