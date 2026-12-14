# Hybrid Disease Detector — Technical Documentation

Oct 10, 2026 · Prasoon Katiyar

## Overview

Hybrid Disease Detector (Hybrid DX) is one web application that runs six trained medical models: four image classifiers and two risk models built on check-up readings. A single FastAPI server serves both the website and the API, so one command starts everything.

| Module | What you give it | Model | Classes | Test accuracy | Test set |
| --- | --- | --- | --- | --- | --- |
| Skin | Dermatoscope photo of one lesion | EfficientNet-B0 | 7 | 85.8% | 1,002 images |
| Brain | One MRI slice | EfficientNet-B0 | 4 | 98.9% | 560 images |
| Eye | Retinal fundus photo | EfficientNet-B0 | 4 | 91.9% | 422 images |
| Hair | Close scalp photo | EfficientNet-B0 | 10 | 100% (optimistic) | 960 images |
| Diabetes | 8 check-up readings | Logistic regression | 2 | 71.4% (ROC AUC 0.82) | 154 patients |
| Heart | 11 cardiac readings | Random forest | 2 | 90.8% (ROC AUC 0.93) | 184 patients |

Around the models the app adds safety and explanation layers: a CLIP check that rejects the wrong kind of image, Grad-CAM heatmaps, a stability test, per-reading risk explanations, a voice guide and a five-tool Toolkit on every module page.

It is a student research project, not a medical device. Every result carries that warning and the model's tested accuracy.

## Architecture

The app is three layers: pages in the browser, one FastAPI process, and model files it loads on first use.

```mermaid
flowchart TB
  subgraph Browser
    L["Landing page<br/>index.html + landing.js<br/>chapters, model card, voice greeting"]
    D["Detector<br/>app.html + tools.js<br/>image check, scan, result, Toolkit"]
  end
  subgraph Server["FastAPI server (backend/)"]
    M["main.py<br/>routes and static pages<br/>errors to HTTP 422 / 503"] --> I["inference.py<br/>load and cache models<br/>Grad-CAM, stability, explanations"]
    I --> G["gate.py<br/>CLIP image-type check"]
  end
  subgraph Files["Model files"]
    PT["Image models<br/>skin, brain, eye, hair .pt"]
    JB["Risk models<br/>diabetes, heart .joblib"]
    CL["CLIP model<br/>clip-vit-base-patch32"]
  end
  Browser -->|"fetch /api/* and page files"| M
  I -->|loads| PT
  I -->|loads| JB
  G -->|loads| CL
  T["Training, offline<br/>Kaggle GPU notebooks + laptop scripts"] -.->|writes| Files
```

The browser only ever talks to the FastAPI server, which serves both the page files and the `/api/*` routes. `main.py` hands every prediction to `inference.py`, which asks `gate.py` to confirm the image type before running a disease model. Training happens offline and only produces files in `models/`.

## Running it locally

One command starts the API and the website on port 8000; the first start also downloads the CLIP model (about 600 MB) once.

1. Install Python 3.13 (3.11 or newer works).
2. Create and activate a virtual environment in the project folder:
    - `python -m venv .venv`
    - `.\.venv\Scripts\Activate.ps1` (if PowerShell blocks it, first run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned`)
3. Install the pinned libraries: `pip install -r backend/requirements.txt`.
4. Start the server: `uvicorn backend.main:app --port 8000`.
5. Open the pages:

| Address | What it is |
| --- | --- |
| http://localhost:8000/ | Landing page |
| http://localhost:8000/app.html | Detector: module chooser |
| http://localhost:8000/app.html#skin | One module page (also #brain, #eye, #hair, #diabetes, #heart) |
| http://localhost:8000/openapi.json | API description (OpenAPI) |

The libraries are pinned because the risk models are scikit-learn pickles: scikit-learn must stay at 1.9.1, the version that saved them, or loading fails. The main ones are FastAPI 0.143, PyTorch 2.14.1, torchvision 0.29.1, transformers 5.19 and pandas 3.0.6.

Auto-reload (`--reload`) is left off because it hung on Windows; restart the server after any change to the Python files. Frontend files are static and only need a browser refresh (Ctrl+F5).

## How an image scan runs

An image scan takes about 3 seconds end to end: the browser checks the photo, CLIP confirms it is the right kind of image, then one EfficientNet pass produces the answer and its heatmap.

```mermaid
flowchart TB
  A["1. Choose an image<br/>upload, drag and drop, or Ctrl+V"] --> B["2. Check it in the browser<br/>resolution, brightness, contrast, sharpness, aspect<br/>preview: original, 224 x 224, normalised"]
  B --> C["3. Upload and start the scan<br/>POST /api/predict/image/id, scan beam, log, music"]
  C --> D{"4. CLIP image-type check<br/>right kind of image?"}
  D -->|match| E["5. EfficientNet-B0 + Grad-CAM<br/>class probabilities + 7 x 7 heatmap"]
  D -->|no match| W["Wrong type of image<br/>HTTP 422, warning card, error tone<br/>voice: please upload the correct image"]
  W -->|Analyse anyway| E
  E --> F["6. Stability test<br/>mirrored, zoomed, rotated, brighter copies"]
  F --> R["7. Result on the page<br/>label, confidence, certainty, warning, voice, history"]
```

- **Why the scan takes at least 2.8 seconds.** The animation runs for a fixed time so each stage is readable, even when the server answers in about 0.3 seconds; errors also wait for it.
- **A wrong image** gets two ways forward: "Analyse in Eye scan" (or whichever module CLIP detected) carries the same image to that page, and "Analyse anyway" resends it with `?force=true`, which skips the check and labels the result as probably not meaningful.
- **The result is the original image's answer.** The stability copies only report agreement (for example 4 / 5) and never change the label.
- **Example from testing:** an eye photo sent to the skin module was rejected (99.8% retinal fundus); without the check, the skin model had called it a mole with 98.8% confidence.

## How a risk prediction runs (diabetes and heart)

A risk prediction is a straight run of six steps, and the form itself is generated from the trained model's schema, so the website never hard-codes a field.

1. **The form is built from the schema.** `GET /api/modules` returns each risk model's fields from `models/<id>.schema.json`: name, numeric or categorical, the training minimum and maximum, the default (median or most common value) and the outcome labels. The page shows readable names (for example "Glucose (mg/dL)") and the training range under each field.
2. **The browser warns early.** A value outside the training range turns amber, and the result later says how many readings were outside it. Sample buttons fill a lower-risk or higher-risk patient.
3. **The server validates.** `POST /api/predict/tabular/{id}` checks every field is present, numbers are numbers and categories are allowed options; anything wrong returns HTTP 422 with a plain message.
4. **The pipeline predicts.** The saved scikit-learn pipeline imputes missing numbers with the median, scales numbers, one-hot encodes categories, then runs the chosen algorithm's `predict_proba`.
5. **The page shows the result.** Outcome and probability, a certainty meter, both probabilities as bars, the model's tested accuracy, a warning, report download and session history. With the voice guide on, the result is read aloud.
6. **Explanations on demand.** `POST /api/explain/tabular/{id}` swaps one reading at a time for the dataset's typical value and measures how the risk changes. The "Why this result" tool draws those changes as red (raises risk) and green (lowers risk) bars.

Example from testing: for the higher-risk heart sample the model gave 99% heart disease, and exercise angina moved the risk most (+6 points).

## Backend reference

The backend is three Python files: `main.py` defines the routes, `inference.py` does all model work, and `gate.py` checks the image type.

| File | Responsibility | Key parts |
| --- | --- | --- |
| `backend/main.py` | FastAPI app, routes, error mapping, serves `frontend/` as static files | Starts the CLIP warm-up thread; 10 MB upload limit; maps errors to HTTP 503 (not trained), 422 (bad input or wrong image) |
| `backend/inference.py` | `Registry` class: finds, loads and caches models; predictions; explanations | `modules()`, `predict_image()`, `_grad_cam()`, `_stability()`, `predict_tabular()`, `explain_tabular()`, `_metrics()` |
| `backend/gate.py` | `Gate` class: CLIP zero-shot image-type check | Loads in a background thread, retries a failed download after 60 s, `state` = ready, loading or error |
| `modules.json` | The six modules shown in the app | id, name, type (image or tabular), hint text |

Models load lazily on first use and stay cached in memory. Grad-CAM attaches a hook to the shared network, so it runs under a lock to stay thread-safe.

### API endpoints

| Method | Path | Input | Returns |
| --- | --- | --- | --- |
| GET | `/api/modules` | none | Each module: ready flag, hint, form fields and labels (risk models), test metrics (accuracy, sizes, per-class recall, ROC AUC) |
| GET | `/api/status` | none | Models ready / total, CLIP state, uptime in seconds |
| POST | `/api/predict/image/{id}` | multipart field `file`; optional `?force=true` | label, confidence, ranked probabilities, `cam` (7 x 7 Grad-CAM map), `stability`, `gate`, disclaimer |
| POST | `/api/predict/tabular/{id}` | JSON object of field values | label, confidence, ranked probabilities, disclaimer |
| POST | `/api/explain/tabular/{id}` | JSON object of field values | outcome, probability, impact of each reading sorted by size |
| GET | `/openapi.json` | none | API description (OpenAPI) |

A wrong kind of image returns HTTP 422 with `detail.code = "wrong_image"`, the expected and detected types, the score for every type and a message asking for the correct image.

## Models and training

The four image models were fine-tuned on Kaggle's free GPU; the two risk models train on a laptop in about a minute. All trained files already sit in `models/`.

| Module | Dataset (Kaggle) | Training images or records | Saved files |
| --- | --- | --- | --- |
| Skin | Skin Cancer MNIST: HAM10000 (kmader), 10,015 dermatoscope images | 8,012 | `skin.pt`, `skin.metrics.json` |
| Brain | Brain Tumor MRI Dataset (masoudnickparvar) | 4,480 | `brain.pt`, `brain.metrics.json` |
| Eye | Eye Diseases Classification (gunavenkatdoddi) | 3,373 | `eye.pt`, `eye.metrics.json` |
| Hair | Hair Diseases (sundarannamalai), train folder only | 7,680 | `hair.pt`, `hair.metrics.json` |
| Diabetes | Pima Indians Diabetes Database, 768 women | 614 | `diabetes.joblib`, `diabetes.schema.json` |
| Heart | Heart Failure Prediction Dataset (fedesoriano), 918 patients | 734 | `heart.joblib`, `heart.schema.json` |

### Image models: `training/train_image.py`

- Starts from EfficientNet-B0 pretrained on ImageNet and replaces the last layer with one output per class.
- Splits 80 / 10 / 10 (train / validation / test), stratified so every class keeps its share.
- Augments training images: random crop (70-100%), horizontal flip, rotation up to 15 degrees, colour jitter.
- Weights the loss by class rarity so small classes are not ignored; AdamW optimiser, one-cycle learning rate, mixed precision on GPU.
- Keeps the epoch with the best validation accuracy, then scores the untouched test set once.
- Writes `<name>.pt` (weights, class names, input size) and `<name>.metrics.json` (accuracy, per-class report, confusion matrix).
- `training/prep_ham10000.py` first rearranges HAM10000 into one folder per class, using readable names such as "Melanoma".

### Risk models: `training/train_tabular.py`

- Holds back 20% of records as a test set before anything trains.
- Compares logistic regression, random forest and gradient boosting by 5-fold cross-validated ROC AUC; diabetes picked logistic regression, heart picked random forest.
- Refits the winner, scores it once on the held-back records, and saves the pipeline plus a schema that the website uses to build its form.

## Frontend reference

The frontend is plain HTML, CSS and JavaScript with no framework and no build step; FastAPI serves the `frontend/` folder as it is.

### Pages

- **Landing page, `frontend/index.html`.** Generated by `frontend/adapt_landing.py` from the Stratum template (`stratum/index.html`): it swaps the copy for Hybrid DX text, points every link at the detector, hides the desktop MENU button, makes AUDIO real and loads the scripts below. Six chapters (Overview, Skin, Brain, Eye, Hair, Vitals) each have their own background video.
- **Detector, `frontend/app.html`.** One page with three views chosen by the URL hash: the module chooser (`#modules` or no hash), a module page (`#skin` and so on), and an offline notice when the API cannot be reached. Each module page holds the stats strip, the scan or form panel, the result panel, the Toolkit, session history, How it works, classes or inputs, key facts and limits.

### Scripts

| File | Loaded by | Role |
| --- | --- | --- |
| `content.js` | both | All page copy and narration: taglines, steps, class and field descriptions, facts, limits, sample patients. Edit text here. |
| `voice.js` | both | Voice guide: asks once, picks a local male English voice, queues speech until the first click, greeting once per tab |
| `sound.js` | detector | Web Audio synthesis: five scan themes, chime, error tone, report sound |
| `tools.js` | detector | The Toolkit: five tools per module |
| `motion.js` | detector | Scroll reveal, count-ups, tilt, page transitions, section menu, live status pill, shortcuts, toasts |
| `fx.js` | both | Particle network, cursor glow, magnetic buttons, panel spotlight |
| `landing.js` | landing | Auto-play chapters, wheel / swipe / keys, live module card, HUD clock and ticker, reticle, depth parallax, video preloading |
| `assets/` | both | Subset fonts (Inter, Chakra Petch), background image, six H.264 videos |

### What the browser does before upload

- **Image check:** resolution, file size, brightness, contrast, sharpness (variance of the Laplacian) and aspect ratio, each pass or warn.
- **Pipeline preview:** the original, the 224 x 224 squashed copy and the ImageNet-normalised copy, drawn on canvases from the same maths the server uses.
- **Paste:** Ctrl+V loads an image from the clipboard.

## The Toolkit

Every module page has five tools in tabs under the scan panel; image modules share four and add one of their own, risk modules share all five.

| Tool | Modules | What it does | How it works |
| --- | --- | --- | --- |
| Heatmap | Skin, brain, eye, hair | Shows where the model looked | Server Grad-CAM on EfficientNet's last feature layer (7 x 7), drawn smooth over the image with a strength slider |
| Stability | Skin, brain, eye, hair | Checks the answer holds up | Server re-scores mirrored, 85% zoomed, 15-degree rotated and 20% brighter copies; reports how many of 5 agree |
| Adjust image | Skin, brain, eye, hair | Rotate, flip, zoom-crop, brightness, contrast | Canvas edit in the browser, then "Use edited image" replaces the upload |
| Compare | All six | Two results from this session side by side | Reads session history (last 8 per module); shows confidence change and, for risk models, which readings changed |
| ABCDE check | Skin | Dermatologist's self-check | Five yes / no questions (asymmetry, border, colour, diameter, evolving) give advice; "evolving" alone triggers see-a-doctor |
| MRI viewer | Brain | Radiology-style viewing | Window level and width (brightness, contrast), invert, zoom to 4x, drag to pan, optional heatmap overlay |
| Amsler grid | Eye | Home check for central vision problems | 20 x 20 grid per eye; the user marks wavy or missing squares; any mark advises an eye examination |
| Pattern check | Hair | Matches symptoms to the 10 conditions | Weighted questionnaire (pattern, scalp signs, recent triggers, background); top 3 matches compared with the image model |
| What-if | Diabetes, heart | Live risk as readings change | Sliders for five key readings; each move calls the predict endpoint and shows the change against the user's own readings |
| Why this result | Diabetes, heart | Which readings drove the risk | Calls the explain endpoint; red bars raise risk, green lower it |
| Calculators | Diabetes, heart | Quick conversions | Diabetes: BMI, glucose mmol/L to mg/dL. Heart: predicted max heart rate, AHA blood-pressure category, cholesterol units. "Use in form" copies a value |
| Your ranges | Diabetes, heart | Readings against clinical ranges | Glucose (ADA), BMI (WHO), blood pressure (AHA), cholesterol (NCEP), ST depression; updates as the form changes |

## Voice, sound and motion

All audio is generated in the browser, with no sound files, and everything follows one Audio on/off setting that the visitor chooses once.

### Voice guide (`voice.js`)

- **Asks first.** A "Would you like a voice guide?" dialog appears on the first visit; the answer is stored in the browser and the Audio buttons change it later.
- **Male, local voice.** Voices are scored: installed on the computer +100, male name +50, female name -50, Indian English +30, British +20, US +10. On a typical Windows laptop this picks Microsoft David; local voices avoid the stalls of online voices.
- **Greets once.** The landing page greets by time of day once per browser tab; returning to it stays quiet. Hover narration waits until the greeting ends.
- **Plays after the first click.** Browsers block speech until the visitor interacts, so a greeting or module intro is queued and plays on the first click or key press.
- **Speaks results:** "Most likely Melanoma, 87 percent confidence. This is a trained model and can make mistakes. Its tested accuracy is 86 percent." A wrong image says "Please upload the correct image for proper analysis."

### Sound (`sound.js`)

| Sound | Default for | Character |
| --- | --- | --- |
| Scanner | Skin | Noise sweep timed to the scan beam, radar pings, data chirps, low hum |
| MRI | Brain | Soft rhythmic knocking over a low hum |
| Cinematic | Eye | Am - F - C - G pads with a quiet pulse |
| Ambient | Hair | Filtered pad with a light arpeggio |
| Monitor | Diabetes, heart | Patient-monitor beep at 80 bpm |

Every scan ends on a chime (success) or a low two-note tone (error); report downloads play a short rising figure. The Scan sound menu overrides the defaults.

### Motion and accessibility

- Detector: scroll reveal, count-up stats, card tilt with glare, page-change scan line, title decode, section menu with progress bar, live status pill, toasts, keyboard shortcuts (`?` lists them).
- Landing: auto-playing chapters, live module card, HUD ticker, scanner reticle, depth parallax, particle network.
- Visitors with reduced motion set in their system get a static page: animations, tilt, particles and ticker switch off.
- Labels and dialogs carry ARIA roles; every control works by keyboard.

## Repository and deployment

The repository is ready to push: 16 of the committed files (models, videos, images, fonts, about 90 MB) go through Git LFS, and nothing sensitive is included.

### What stays out (`.gitignore`)

- The virtual environment and Python caches.
- Secrets of any kind: `.env` files, keys, token files, `kaggle.json`, credentials.
- Datasets (`*.csv`, `*.zip`), which are downloaded from Kaggle instead.
- `frontend/stratum-prompt.md` (account-specific asset links) and the 95 MB of raw Stratum downloads.

### Files that make deployment work

| File | Purpose |
| --- | --- |
| `.gitattributes` | Sends `*.pt`, `*.joblib`, `*.mp4`, `*.webp`, `*.woff2` and images through Git LFS; keeps text files with Linux line endings |
| `backend/requirements.txt` | Exact library versions, including scikit-learn 1.9.1 for the saved risk models |
| `Dockerfile` | Python 3.13 slim, CPU-only PyTorch, CLIP downloaded at build time, runs as user 1000 on port 7860 |
| `.dockerignore` | Keeps the virtual environment, datasets, training scripts and Stratum files out of the image |
| `README.md` | Project guide; its first block sets the Hugging Face Space (Docker SDK, port 7860) |

### Push to GitHub

1. Create an empty repository named `hybrid-disease-detector` on GitHub (no README, no .gitignore).
2. `git commit -m "Hybrid Disease Detector"`
3. `git remote add origin https://github.com/Prasoon005/hybrid-disease-detector.git`
4. `git push -u origin main`

### Deploy on Hugging Face Spaces

The app needs about 2 GB of RAM (PyTorch, four image models and CLIP), more than free Render or Railway plans give; a free Hugging Face CPU Space has 16 GB.

1. Create a Space: SDK Docker, Blank template, CPU basic (free).
2. Create a Write access token in Hugging Face settings; never store it in the project.
3. `git remote add space https://huggingface.co/spaces/<hf-username>/hybrid-disease-detector`
4. `git push --force space main`, pasting the token as the password (force is needed once, to replace the Space's starter files).
5. After about 10 minutes of building, the site is live at `https://<hf-username>-hybrid-disease-detector.hf.space`.

Free Spaces sleep when unused and take about a minute to wake. GitHub's free LFS allowance is 1 GB of storage and 1 GB of downloads a month, about ten full clones of this project.

## Limitations, safety and future work

The models are good demonstrations but not clinical tools: two accuracy figures are inflated by their datasets, and every model is limited to its own classes.

- **Not a medical device.** Results are for demonstration; every result and report says so.
- **Hair accuracy (100%) is optimistic.** The dataset appears to contain near-copies of the same photos, so test images resemble training images.
- **Skin accuracy is slightly inflated.** HAM10000 has several images of some lesions, and a random split can put them on both sides.
- **Training images differ from phone photos.** Skin was trained on dermatoscope images and eye on fundus camera images; ordinary phone photos give unreliable results.
- **Closed set of answers.** Each classifier must pick one of its classes. The CLIP check catches the wrong kind of image (6 of 6 public test images were identified correctly at 99-100%), but it is not perfect.
- **Narrow risk data.** The diabetes data covers only adult women of Pima heritage and uses 0 for missing values; heart records with cholesterol 0 mean "not measured".
- **Explanations are approximate.** Grad-CAM is a 7 x 7 grid, and "Why this result" measures one reading at a time, so it misses readings that only matter together.

### Future work

- Split images by patient or lesion id so test accuracy is not inflated, and retrain hair on a de-duplicated set.
- Test on phone photos and add a calibration step so confidence matches real-world accuracy.
- Report sensitivity per class in the app for conditions where a miss is costly (melanoma, glioma).
- Add login-free shareable report links and multilingual narration.
