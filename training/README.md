# FitCalc meal-scan model training

Open [fitcalc_gemini_tuning_colab.ipynb](fitcalc_gemini_tuning_colab.ipynb) in Google Colab. This is a setup and launch notebook for supervised Gemini image tuning through Google Cloud's Agent Platform. It keeps a dry-run default and does not start a tuning job until `SUBMIT_TUNING` is deliberately changed to `True`.

## What you need

- A Google Cloud project with billing enabled and the Gemini Enterprise Agent Platform API available.
- An existing Cloud Storage bucket in the US multi-region, with your account authorized to write to it.
- A Google account to authenticate from Colab. The Gemini Developer API key in FitCalc's `.env` does not authenticate a Vertex/Agent Platform tuning job.
- At least 100 varied, human-reviewed meal photos and target labels. The notebook expects a Drive folder `FitCalcMealTraining/` with an `images/` subfolder and a manifest based on [manifest-template.csv](manifest-template.csv).
- Each `target_json` must be valid JSON matching the meal scan's identification schema. Portion weights and ranges must be reviewed annotations. Never add model-generated nutrient totals as ground truth.

## What this can improve

The tune target covers meal and ingredient identification and reviewed portion estimates. It does not learn nutrition totals. The app must continue to obtain nutrition values from licensed nutrition records and scale them by the amount the user confirms.

Google manages the Gemini tuning job and model endpoint on Google Cloud; Colab prepares the data and submits the job. Storage and tuning may incur Google Cloud charges. Job submission is disabled by default in the notebook. A completed tuned model will require a separate Vertex-authenticated backend integration; it cannot be called using the current Gemini Developer API key alone.

## Photo sources

The Triveni dataset card lists 500 Indian-food images under CC0 and includes English, Hindi, and Hinglish captions. Those captions are not dish labels or portion measurements; review and correct every training target before use. Filter to images whose own license field is CC0, and retain dataset attribution. [Triveni dataset card](https://huggingface.co/datasets/LingoIITGN/Triveni).
