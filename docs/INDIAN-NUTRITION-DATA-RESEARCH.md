# Indian nutrition data research

Research checked on 5 December 2026. This note records source coverage, reuse information visible at the linked sources, and what FitCalc currently uses. API credentials are intentionally not included here; they are stored in the local `.env` file, which `.gitignore` excludes.

## Findings

### ICMR-NIN Indian Food Composition Tables (IFCT 2017)

- Coverage: 528 foods and more than 150 measured components; most entries describe raw foods. The tables are a strong reference for Indian ingredient nutrients, but they are not primarily a cooked-recipe database.
- The official publication says electronic storage or reproduction for creating a product requires prior written permission from the National Institute of Nutrition.
- FitCalc should not embed IFCT values unless written product-use permission is obtained.
- Source: [Official IFCT publication](https://www.nin.res.in/ebooks/IFCT2017_16122024.pdf).

### Indian Nutrient Databank (INDB)

- Coverage: 1,014 commonly consumed Indian recipes, with values per 100 g and per serving. Its portal lists IFCT 2017, India's 2004 food tables, UK CoFID, and USDA FoodData Central as composition references.
- The public portal and repository reviewed for this note did not show an explicit dataset redistribution license. The associated open-access paper does not, by itself, establish a reuse license for the underlying data.
- Ask the INDB authors and relevant underlying data owners for product-use permission before redistribution or bundling.
- Sources: [INDB portal](https://www.anuvaad.org.in/indian-nutrient-databank/), [INDB repository](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-).

### Nutrify India Now

- An ICMR-NIN press release describes an app with Indian foods and recipes, calories, protein, vitamins, minerals, and raw food names in 17 Indian languages.
- The release does not document a public developer API for FitCalc integration.
- Source: [ICMR press release](https://www.icmr.gov.in/icmrobject/custom_data/1702896504_press_release_mobile_app_final.pdf).

### Katori Indian food nutrition dataset — currently bundled

- Coverage: 63 dishes and 128 preparation rows, including home, restaurant, and dhaba versions where published.
- Nutrients supplied: calories, protein, carbohydrate, and fat; no micronutrients.
- The publisher states CC BY 4.0 and permits commercial reuse with attribution. FitCalc includes the attribution in [data/README.md](../data/README.md), and scan results keep missing micronutrients blank.
- Recipe values are estimates based on stated recipes and USDA ingredient records, not laboratory analysis of individual plates.
- Source and license: [Katori dataset page](https://getkatori.com/data).

### 5,020 Indian foods dataset

- The Hugging Face page lists 5,020 entries, Hindi/colloquial aliases, serving conversions, calories, macros, fiber, and an MIT license.
- The page does not provide a detailed method or per-record source provenance that would allow FitCalc to validate the advertised accuracy. It has no micronutrient fields. Treat the coverage and “verified” description as publisher claims, not independently confirmed accuracy.
- Candidate for later evaluation and spot-auditing, not currently bundled.
- Source: [Dataset page](https://huggingface.co/datasets/thebarbellcrew/indian-food-nutrition-5k).

### USDA FoodData Central and Open Food Facts

- USDA FoodData Central provides a developer API with food search and food details. USDA states that FDC data is public domain under CC0 1.0. Its ingredient matches may still differ from Indian varieties or preparations.
- Open Food Facts is useful for packaged products and barcode lookup, rather than raw Indian ingredient composition. Its data uses ODbL terms; local caching and redistribution carry additional obligations.
- Sources: [USDA API guide and license](https://fdc.nal.usda.gov/api-guide/), [Open Food Facts data sharing guidance](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/creating-a-local-cache-of-open-food-facts-data/).

## Current FitCalc setup

- The Katori dataset is bundled at `data/indian-food-nutrition.csv` and is used for matching supported Indian dishes.
- USDA lookup is configured through the local `FDC_API_KEY` in `.env`; Gemini photo identification uses the local `GEMINI_API_KEY` in `.env`.
- The API keys are not copied into this report, frontend files, or the public dataset. `.env` is ignored by Git.
- Indian dish matches from Katori return calories and macros only. FitCalc leaves unsupported micronutrients blank instead of estimating them.

## Recommended next step

Request written commercial redistribution/API terms from ICMR-NIN for IFCT and from the INDB authors for INDB. Until those terms are clear, keep using sources with explicit reuse terms, and audit the 5,020-entry dataset before considering it for user-facing nutrition estimates.

## Food-image training research

### Indian image sources

- The LINGO Research Group at IIT Gandhinagar's Triveni dataset card describes a 500-image Indian-food subset and gives that subset a CC0 label. The dataset is multilingual and includes English, Hindi, and Hinglish captions, but the food captions are not nutrition facts or verified portion weights. Its card says each category has its own license, so only rows whose own license field is CC0 should be considered for this use.
- A second dataset page claims CC0 for about 23,900 food images across Indian and Western appetizer classes, but says the images were gathered from Google resources by a dataset contributor. A repository-level license claim does not independently prove image rights. Do not use it for product training without checking the underlying image licenses.
- Sources: [Triveni dataset card](https://huggingface.co/datasets/LingoIITGN/Triveni), [Food Classification dataset card](https://huggingface.co/datasets/ewanlong/Food_Classification_Dataset).

### Training approach

- Google documents supervised Gemini tuning for image understanding. Gemini 3.8 Flash is listed among models that support supervised tuning. Google recommends starting with prompt design and using high-quality labeled examples; the general tuning guidance suggests 100 or more examples.
- The existing Gemini API key is for inference through the Gemini Developer API. A Vertex AI tuning job needs Google Cloud authentication, a Google Cloud project with the relevant API enabled, a Cloud Storage location for image training files, and billing. Colab can prepare and launch the job, but the tuned model is trained/hosted through Google Cloud. Colab GPU availability is variable and does not automatically apply to a managed Gemini tuning job.
- The notebook in [`training/fitcalc_gemini_tuning_colab.ipynb`](../training/fitcalc_gemini_tuning_colab.ipynb) prepares a human-reviewed manifest and keeps job submission disabled until the owner explicitly enables it. It does not put either site API key in the notebook.
- Sources: [Gemini tuning overview](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning), [Gemini image tuning](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/tuning/image), [Colab FAQ](https://research.google.com/colaboratory/faq.html).

### What the tuned model should and should not learn

- Tune only food identity, useful dish names, visible components, and reviewed portion ranges. Use original or appropriately licensed photos and human-checked target JSON.
- Do not train Gemini to produce calorie, macro, or micronutrient values. Keep those values in the nutrition database and calculate them from the selected record and confirmed portion. This keeps model guesses separate from sourced nutrition facts.
- Actual training has not been submitted: FitCalc has not been given a Google Cloud project ID, an existing Cloud Storage bucket, or a reviewed image/label manifest. The Colab notebook requires those before it can run a tuning job.
