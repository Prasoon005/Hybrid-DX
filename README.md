---
title: Hybrid Disease Detector
emoji: 🩺
colorFrom: gray
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
short_description: Seven medical screening models with one combined report
---

# Hybrid DX — Hybrid Disease Detector

A web application that serves seven machine-learning models for medical screening through a single
FastAPI backend: five image classifiers (skin, brain MRI, retina, scalp, chest X-ray) and two risk models built on
routine check-up readings (diabetes, heart disease). A guided check starts from symptoms, suggests which
scans fit, and combines their results into one report by body system, with a PDF to keep.

> **Disclaimer:** Hybrid DX is an academic research project and is not a medical device.
> Its predictions are not a diagnosis and must not be used for clinical decisions.

![Hybrid DX landing page](docs/screenshots/overview/landing-page.png)

## Contents

- [Models](#models)
- [Application walkthrough](#application-walkthrough)
  - [Landing page and module selection](#landing-page-and-module-selection)
  - [Image modules: how a scan works](#image-modules-how-a-scan-works)
  - [Image-type validation](#image-type-validation)
  - [Skin](#skin) · [Brain](#brain) · [Eye](#eye) · [Hair](#hair)
  - [Chest X-ray](#chest-x-ray)
  - [Risk modules: how a prediction works](#risk-modules-how-a-prediction-works)
  - [Diabetes](#diabetes) · [Heart](#heart)
- [Guided check and combined report](#guided-check-and-combined-report)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [API](#api)
- [Training](#training)
- [Deployment](#deployment)
- [Limitations](#limitations)
- [Datasets and acknowledgements](#datasets-and-acknowledgements)

## Models

| Module   | Input                      | Model               | Classes | Test accuracy        | Test set     |
|----------|----------------------------|---------------------|:-------:|----------------------|--------------|
| Skin     | Dermatoscopic lesion image | EfficientNet-B0     | 7       | 85.8%                | 1,002 images |
| Brain    | MRI slice                  | EfficientNet-B0     | 4       | 98.9%                | 560 images   |
| Eye      | Retinal fundus photograph  | EfficientNet-B0     | 4       | 91.9%                | 422 images   |
| Hair     | Scalp photograph           | EfficientNet-B0     | 10      | 100.0%¹              | 960 images   |
| Chest X-ray | Front-view chest X-ray  | EfficientNet-B0     | 2       | 95.9%                | 590 images   |
| Diabetes | 8 clinical measurements    | Logistic regression | 2       | 71.4% (ROC AUC 0.82) | 154 patients |
| Heart    | 11 cardiac measurements    | Random forest       | 2       | 90.8% (ROC AUC 0.93) | 184 patients |

¹ Likely overstated; the source dataset contains near-duplicate images. See [Limitations](#limitations).

Image models use an 80 / 10 / 10 train / validation / test split; tabular models use an 80 / 20 split.
Per-class precision, recall and confusion matrices are stored in `models/*.metrics.json` and
`models/*.schema.json`.

---

## Application walkthrough

> The screenshots below show the previous design. They will be replaced once the redesign is finished.

### Landing page and module selection

The landing page introduces the project and shows live system status: how many models are loaded,
the image-check state and server response time. A ticker across the top lists the test accuracy of
every model. **Open the detector** leads to the module selection screen, where each card shows the
module's input type, readiness and tested accuracy.

![Module selection](docs/screenshots/overview/module-selection.png)

### Image modules: how a scan works

The skin, brain, eye, hair and chest X-ray modules share one interface and one processing pipeline.

1. **Upload** — drag and drop, click to browse, or paste from the clipboard.
2. **Quality check** — the browser measures resolution, file size, brightness, contrast, sharpness
   and aspect ratio before anything is sent.
3. **Preview** — *What the model sees* shows the original image, the 224 × 224 resized version and
   the ImageNet-normalised tensor passed to the network.
4. **Inference** — a live log follows the request: image-type check with CLIP, decoding, resizing,
   normalisation, the EfficientNet-B0 forward pass and the softmax over classes.
5. **Result** — the top class with its confidence, a full probability ranking, an entropy-based
   certainty score, a stability score (agreement across five augmented views), round-trip latency
   and a reminder of the model's tested accuracy.

Each module page also includes a **Toolkit** of five tools, a session history of recent results,
a *How it works* section, the list of detectable conditions with per-class test recall, key facts,
and a *Before you trust a result* section describing the model's known weaknesses. Results can be
read aloud, and signed-in patients can download them as a PDF.

**Toolkit (image modules)**

| Tool | Purpose |
|------|---------|
| Heatmap | Grad-CAM overlay showing which regions drove the prediction, with adjustable strength |
| Stability | Re-scores mirrored, zoomed, rotated and brightened copies to test whether the answer holds |
| Adjust image | Crop, rotate and correct lighting, then re-analyse |
| Compare | Two results from the session side by side, e.g. the same lesion photographed weeks apart |
| Module-specific | ABCDE check (skin), MRI viewer (brain), Amsler grid (eye), Pattern check (hair) |

### Image-type validation

Each classifier can only answer with its own classes, so an image of the wrong kind would still
produce a confident but meaningless result. To prevent this, every upload is first scored by a
zero-shot CLIP ViT-B/32 model against descriptions of all supported image types. In the example
below, a brain MRI is uploaded to the skin module.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/image-check/1-mismatched-upload.png" alt="MRI uploaded to the skin module"></td>
    <td width="50%"><img src="docs/screenshots/image-check/2-mismatched-analysis.png" alt="Analysis in progress"></td>
  </tr>
  <tr>
    <td>A brain MRI is uploaded to the skin scanner. It passes the quality checks, since those only measure image properties.</td>
    <td>The inference log shows the CLIP check running, expecting a skin lesion photo.</td>
  </tr>
</table>

![Wrong image type warning](docs/screenshots/image-check/3-wrong-image-type-warning.png)

The scan is stopped before classification. The app reports what the image most resembles
(here, *Brain MRI scan* at 94.9%) and offers to **analyse it in the correct module**, choose another
image, or override the check.

---

An image answer is marked **not sure** when the model gives it less than 70%, or when two or more of five
slightly changed copies of the picture get a different answer. The scan, the combined report and the PDF all say
so. The 70% limit was chosen by hand.

### Skin

Classifies a dermatoscopic image of a single lesion into seven categories: actinic keratosis,
basal cell carcinoma, benign keratosis, dermatofibroma, melanocytic nevus, melanoma and vascular
lesion. Trained on 8,012 images from HAM10000.

![Skin module](docs/screenshots/skin/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/skin/analysing.png" alt="Skin scan in progress"></td>
    <td width="50%"><img src="docs/screenshots/skin/result.png" alt="Skin result"></td>
  </tr>
  <tr>
    <td>Scan in progress: quality check, preprocessing preview and live inference log.</td>
    <td>Result: melanocytic nevus at 99.0% confidence, 5 / 5 stability, full class ranking.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/skin/gradcam-heatmap.png" alt="Skin Grad-CAM heatmap"></td>
    <td><img src="docs/screenshots/skin/compare.png" alt="Skin compare tool"></td>
  </tr>
  <tr>
    <td>Grad-CAM: the model's attention is centred on the lesion rather than the surrounding skin.</td>
    <td>Compare: two scans of the same lesion from different times, with the change in confidence.</td>
  </tr>
</table>

<details>
<summary>How it works and detectable conditions</summary>

![Skin how it works](docs/screenshots/skin/how-it-works.png)

</details>

### Brain

Classifies a single MRI slice as glioma, meningioma, pituitary tumour or no tumour. Trained on
4,480 images; 98.9% test accuracy.

![Brain module](docs/screenshots/brain/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/brain/analysing.png" alt="Brain scan in progress"></td>
    <td width="50%"><img src="docs/screenshots/brain/result.png" alt="Brain result"></td>
  </tr>
  <tr>
    <td>Scan in progress with the CLIP check confirming a brain MRI.</td>
    <td>Result: meningioma at 100% confidence.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/brain/gradcam-heatmap.png" alt="Brain Grad-CAM heatmap"></td>
    <td><img src="docs/screenshots/brain/compare.png" alt="Brain compare tool"></td>
  </tr>
  <tr>
    <td>Grad-CAM: the highest activation falls on the tumour mass.</td>
    <td>Compare: two different scans, with the change in top result highlighted.</td>
  </tr>
</table>

<details>
<summary>How it works, detectable conditions and key facts</summary>

![Brain how it works](docs/screenshots/brain/how-it-works.png)

</details>

### Eye

Screens a retinal fundus photograph for cataract, diabetic retinopathy and glaucoma, or classifies
it as normal. Trained on 3,373 images; 91.9% test accuracy.

![Eye module](docs/screenshots/eye/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/eye/analysing.png" alt="Eye scan in progress"></td>
    <td width="50%"><img src="docs/screenshots/eye/result.png" alt="Eye result"></td>
  </tr>
  <tr>
    <td>Scan in progress with the CLIP check confirming a retinal fundus photo.</td>
    <td>Result: diabetic retinopathy at 99.9% confidence.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/eye/gradcam-heatmap.png" alt="Eye Grad-CAM heatmap"></td>
    <td><img src="docs/screenshots/eye/compare.png" alt="Eye compare tool"></td>
  </tr>
  <tr>
    <td>Grad-CAM overlay for the diabetic retinopathy prediction.</td>
    <td>Compare: a cataract scan against a diabetic retinopathy scan.</td>
  </tr>
</table>

**Amsler grid test.** A standard home check for problems in central vision, such as macular
degeneration. The user covers one eye, fixes on the centre dot and marks any squares that look
wavy, blurred or missing. Results are saved per eye.

![Amsler grid test](docs/screenshots/eye/amsler-grid.png)

<details>
<summary>How it works, detectable conditions and key facts</summary>

![Eye how it works](docs/screenshots/eye/how-it-works.png)

</details>

### Hair

Matches a scalp photograph against ten conditions: alopecia areata, contact dermatitis,
folliculitis, head lice, lichen planus, male pattern baldness, psoriasis, seborrheic dermatitis,
telogen effluvium and tinea capitis. Trained on 7,680 images.

![Hair module](docs/screenshots/hair/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/hair/analysing.png" alt="Hair scan in progress"></td>
    <td width="50%"><img src="docs/screenshots/hair/result.png" alt="Hair result"></td>
  </tr>
  <tr>
    <td>Inference log through to the forward pass and softmax over ten classes.</td>
    <td>Result: male pattern baldness, with a note that the 100% test score is likely optimistic.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/hair/gradcam-heatmap.png" alt="Hair Grad-CAM heatmap"></td>
    <td><img src="docs/screenshots/hair/pattern-check.png" alt="Hair pattern check"></td>
  </tr>
  <tr>
    <td>Grad-CAM: attention concentrates on the thinning crown.</td>
    <td>Pattern check: a symptom questionnaire ranks the ten conditions independently of the image model.</td>
  </tr>
</table>

<details>
<summary>How it works and detectable conditions</summary>

![Hair how it works](docs/screenshots/hair/how-it-works.png)

![Hair detectable conditions](docs/screenshots/hair/detectable-conditions.png)

</details>

---

### Chest X-ray

Tells a chest X-ray with signs of pneumonia from a normal one. Trained on 4,648 images of children aged one
to five. All X-rays of one patient are in the same part of the split, so the test score is not raised by
near-identical pictures of the same child.

| Test class | Images | Found correctly |
|------------|:------:|:---------------:|
| Normal     | 162    | 93.2%           |
| Pneumonia  | 428    | 97.0%           |

### Risk modules: how a prediction works

The diabetes and heart modules take a form of clinical readings instead of an image. Each field
shows the range seen in training, and *Lower-risk* / *Higher-risk* sample buttons fill the form with
example values. On submission the server validates types and ranges, imputes missing values, scales
numeric fields, one-hot encodes categorical fields and returns the probability of each outcome.
For each dataset, three algorithms were compared during training and the best one was kept.

**Toolkit (risk modules)**

| Tool | Purpose |
|------|---------|
| What-if | Sliders for the most influential readings, showing how the risk changes without editing the form |
| Why this result | Per-reading contribution: each value is swapped for the dataset median and the change in risk is measured |
| Calculators | Unit conversions and common clinical formulas |
| Your ranges | Places readings on clinical reference ranges (ADA, WHO, AHA, NCEP) |
| Compare | Two results from the session side by side |

### Diabetes

Estimates diabetes risk from eight readings: pregnancies, glucose, blood pressure, skin thickness,
insulin, BMI, diabetes pedigree function and age. Logistic regression trained on 614 records.

![Diabetes module](docs/screenshots/diabetes/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/diabetes/analysing.png" alt="Diabetes prediction in progress"></td>
    <td width="50%"><img src="docs/screenshots/diabetes/result.png" alt="Diabetes result"></td>
  </tr>
  <tr>
    <td>Inference log: validation, median imputation, scaling and <code>predict_proba</code>.</td>
    <td>Result: estimated outcome and probability for each class.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/diabetes/what-if.png" alt="Diabetes what-if simulator"></td>
    <td><img src="docs/screenshots/diabetes/reference-ranges.png" alt="Diabetes reference ranges"></td>
  </tr>
  <tr>
    <td>What-if simulator for glucose, BMI, age, blood pressure and insulin.</td>
    <td>Readings placed on clinical ranges for glucose, BMI and blood pressure.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/diabetes/why-this-result.png" alt="Diabetes why this result"></td>
    <td><img src="docs/screenshots/diabetes/compare.png" alt="Diabetes compare tool"></td>
  </tr>
  <tr>
    <td>Why this result: contribution of each reading to the predicted risk.</td>
    <td>Compare: two predictions from the same session.</td>
  </tr>
</table>

<details>
<summary>How it works and input fields</summary>

![Diabetes how it works](docs/screenshots/diabetes/how-it-works.png)

</details>

### Heart

Estimates heart disease risk from eleven readings: age, sex, chest pain type, resting blood
pressure, cholesterol, fasting blood sugar, resting ECG, maximum heart rate, exercise angina,
oldpeak (ST depression) and ST slope. Random forest trained on 734 records.

![Heart module](docs/screenshots/heart/upload.png)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/heart/analysing.png" alt="Heart prediction in progress"></td>
    <td width="50%"><img src="docs/screenshots/heart/result.png" alt="Heart result"></td>
  </tr>
  <tr>
    <td>Inference log: validation, imputation, scaling of 6 numeric and encoding of 5 categorical fields.</td>
    <td>Result: heart disease at 64.0% probability, flagged with low model certainty.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/heart/what-if.png" alt="Heart what-if simulator"></td>
    <td><img src="docs/screenshots/heart/reference-ranges.png" alt="Heart reference ranges"></td>
  </tr>
  <tr>
    <td>What-if simulator for cholesterol, blood pressure, maximum heart rate, oldpeak and age.</td>
    <td>Clinical ranges for blood pressure, cholesterol and ST depression, plus an age-predicted maximum heart rate check.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/heart/why-this-result.png" alt="Heart why this result"></td>
    <td><img src="docs/screenshots/heart/compare.png" alt="Heart compare tool"></td>
  </tr>
  <tr>
    <td>Why this result: contribution of each reading to the predicted risk.</td>
    <td>Compare and recent results for the session.</td>
  </tr>
</table>

<details>
<summary>How it works and input fields</summary>

![Heart how it works](docs/screenshots/heart/how-it-works.png)

</details>

---

## Guided check and combined report

1. **Symptoms** - pick what you notice, filtered by body part if you like. A hand-written table gives each
   symptom a weight of 1 to 3 for the scans it points to; a scan is suggested from a total of 2. Four
   symptoms, such as chest pain, show a call-112 warning first.
2. **Scans** - run the suggested ones in any order, skip any, or add others.
3. **Report** - one overall answer, a risk for each body system, what to do next, and how the results
   affected each other. Patients can open it again and download a PDF. Guests can use the whole flow,
   but their report is not saved.

### How results are combined

Each scan gives one risk from 0 to 1, for example 1 minus the probability of "normal" for the eye. Below 30%
is Low, 30% to 60% Moderate, above 60% High. Scalp results have no risk score, because every class of that
model is a condition.

When one result matters for another, the second is raised in log-odds:

```
after = sigmoid( logit(before) + sum of beta x (p_source - 0.5) x 2 )      only where p_source > 0.5
```

| From | To | beta | Why | Source |
|------|----|:----:|-----|:------:|
| Blood sugar | Eye, diabetic retinopathy share only | 0.8 | High blood sugar damages the small vessels of the retina | [1] |
| Eye, diabetic retinopathy share only | Blood sugar | 0.5 | Retinopathy becomes more likely the longer someone has diabetes | [1] |
| Blood sugar | Heart | 0.6 | Adults with diabetes are nearly twice as likely to have heart disease or stroke | [2] |
| Heart | Blood sugar | 0.3 | Both share risk factors such as high blood pressure | [2] |

- A link can only **raise** a risk. A reassuring result never hides a warning.
- The direction of each link comes from the sources below. Its **strength (beta) was set by hand, not learned
  from data**: no public dataset pairs one patient's images with their readings. The combined numbers have
  not been clinically validated.

Example: a diabetes risk of 89% raises the retinopathy share from 30% to 44%, and the overall eye risk from
41% to 55%.

[1] National Eye Institute, [Diabetic Retinopathy](https://www.nei.nih.gov/learn-about-eye-health/eye-conditions-and-diseases/diabetic-retinopathy), updated September 2025.
[2] National Institute of Diabetes and Digestive and Kidney Diseases, [Diabetes, Heart Disease, & Stroke](https://www.niddk.nih.gov/health-information/diabetes/overview/preventing-problems/heart-disease-stroke), reviewed April 2021.

## Tech stack

- **Backend:** Python 3.13, FastAPI, Uvicorn, SQLAlchemy (SQLite), PyJWT, bcrypt, ReportLab
- **ML:** PyTorch / torchvision (EfficientNet-B0), scikit-learn, Hugging Face Transformers (CLIP)
- **Frontend:** HTML, CSS and vanilla JavaScript (ES modules, no build step)
- **Testing:** pytest, httpx, pypdf, pip-audit
- **Deployment:** Docker, Hugging Face Spaces

## Project structure

```
backend/
  main.py             FastAPI application: prediction routes and static file serving
  inference.py        Model loading, prediction, Grad-CAM, stability and explanations
  gate.py             CLIP-based image-type validation
  auth.py             Password hashing, sign-in tokens and role checks
  db.py, models_db.py SQLite database and tables (users, scans, reports, events)
  scans.py            Saving scans and deciding who may see them
  risk.py             One risk number per module
  routing.py          Which scans fit the chosen symptoms (table in symptoms.json)
  fusion.py           Combines several results into one report
  history.py          A patient's past scans and reports with their notes
  reports.py          PDF reports for a scan and for a whole check
  security.py         Security headers, request limits, login rate limiting
  seed.py             Demo accounts created on first start
  routes/             Account, scan, check, report, history and doctor endpoints
  requirements.txt    Pinned Python dependencies
frontend/
  index.html          Single-page app shell
  css/                Design tokens, base layout, components and screens
  js/main.js          Entry point and routes
  js/views/           Screens: landing, sign in, symptom check, scans, report, history, saved scan, doctor's patients, admin
  js/tools/           "More detail" tools (heatmap, what-if, compare, ...)
  js/lib/             Rules without any screen code (ranking, check in progress, report wording)
  js/ui/              Small shared pieces (DOM helper, motion, body map, risk ring)
  assets/             Fonts, icons and favicon
tests/                Backend and frontend-rule tests (pytest)
models/               Trained weights (*.pt, *.joblib), metrics and input schemas
training/             Data preparation and training scripts
docs/
  DOCUMENTATION.md    Technical documentation
  screenshots/        Images used in this README
modules.json          Module registry used by the frontend and API
Dockerfile            Production container
```

## Getting started

### Prerequisites

- Python 3.11 or later (developed on 3.13)
- Git LFS, to fetch the model weights and media assets

### Run locally

```bash
git clone https://github.com/Prasoon005/Hybrid-DX.git
cd Hybrid-DX
git lfs pull

python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt    # app + test tools

uvicorn backend.main:app --reload --port 8000
```

The application is available at <http://localhost:8000>. On first start the CLIP model
(~600 MB) is downloaded and cached, and a SQLite database is created in `data/`.

### Demo accounts

Created automatically the first time the app starts with an empty database.

| Role    | Email                   | Password  | Notes |
|---------|-------------------------|-----------|-------|
| Doctor  | `doctor@hybriddx.test`  | `demo12345` | Dr. Meera Iyer, assigned to both patients |
| Patient | `rahul@hybriddx.test`   | `demo12345` | Has a few months of diabetes and heart history, one combined report and a doctor's note |
| Patient | `ananya@hybriddx.test`  | `demo12345` | Has heart history |
| Admin   | `admin@hybriddx.test`   | see below | |

The admin password is never a fixed demo value. Set `HDX_ADMIN_PASSWORD` before the first start,
or read the random password printed once in the server log.

### Settings

| Variable              | Purpose |
|-----------------------|---------|
| `JWT_SECRET`          | Key that signs sign-in tokens. Set it in production; otherwise a random key is made at each start and everyone is signed out on restart. |
| `HDX_ADMIN_PASSWORD`  | Admin password used when the demo accounts are first created. |
| `HDX_DATA_DIR`        | Where the database and uploaded images are kept (default `data/`). |
| `HDX_CORS_ORIGINS`    | Comma-separated list of other sites allowed to call the API. Empty by default. |

### Tests

```bash
pytest -q          # all tests; the frontend rules also need Node.js
pip-audit -r backend/requirements.txt   # known vulnerabilities in dependencies
```

### Run with Docker

```bash
docker build -t hybrid-dx .
docker run -p 7860:7860 hybrid-dx
```

The image uses CPU-only PyTorch and bundles the CLIP weights, so no downloads occur at runtime.
The container requires roughly 2 GB of memory.

## API

The OpenAPI description is served at `/openapi.json`.

| Method | Endpoint                           | Description                                                                             |
|--------|------------------------------------|-----------------------------------------------------------------------------------------|
| GET    | `/api/modules`                     | Available modules, readiness, input fields and test metrics                             |
| GET    | `/api/comparison`                  | Results of the model comparison                                                         |
| GET    | `/api/status`                      | Service health, model readiness and uptime                                              |
| POST   | `/api/predict/image/{module_id}`   | Image classification (multipart field `file`); `?force=true` skips the image-type check |
| POST   | `/api/predict/tabular/{module_id}` | Risk prediction from a JSON object of field values                                      |
| POST   | `/api/explain/tabular/{module_id}` | Per-feature contribution to the predicted risk                                          |
| POST   | `/api/auth/register`               | Create a patient account                                                                |
| POST   | `/api/auth/login`                  | Sign in; returns a token (rate limited after repeated failures)                         |
| GET    | `/api/auth/me`                     | The signed-in user                                                                      |
| PATCH  | `/api/auth/me`                     | Change your own name, sex or birth year; nothing else                                   |
| GET    | `/api/scans`                       | Your saved scans (doctors: an assigned patient's, with `?patient_id=`)                  |
| GET    | `/api/scans/{id}`, `/api/scans/{id}/image` | One saved scan and its image, only for its owner, their doctor or an admin      |
| GET    | `/api/scans/{id}/pdf`              | The same scan as a PDF report                                                           |
| GET    | `/api/scans/{id}/notes`            | Notes a doctor left on a scan                                                           |
| GET    | `/api/history`                     | Your scans and reports with your doctor's notes, newest first (patients)                |
| GET    | `/api/doctor/patients`             | The patients assigned to you, with their latest report (doctors)                        |
| GET    | `/api/doctor/patients/{id}`        | One assigned patient's history (doctors)                                                |
| POST   | `/api/notes`                       | Leave a note on an assigned patient's report or scan (doctors)                          |
| GET    | `/api/admin/stats`                 | Scans per day and per scan, pictures turned away, how reports came out (admin)          |
| GET    | `/api/admin/users`                 | Every account with its role and its doctors; never a password or a result (admin)      |
| PATCH  | `/api/admin/users/{id}`            | Change someone's role; their doctor-patient links go with it (admin, not their own)     |
| POST   | `/api/admin/assign`                | Give a patient to a doctor or take them away; safe to repeat (admin)                    |
| GET    | `/api/symptoms`                    | The symptom list with its weights                                                       |
| POST   | `/api/route`                       | Suggested scans for a list of symptoms                                                  |
| POST   | `/api/fuse`                        | Combine a guest's results; nothing is stored                                            |
| POST   | `/api/sessions`                    | Start a saved check (patients)                                                          |
| GET, PATCH | `/api/sessions/{id}`           | A check with its scans; change its symptoms until it has a report                       |
| POST   | `/api/sessions/{id}/report`        | Combine the check's scans; asking again returns the same report                         |
| GET    | `/api/reports/{id}`, `/api/reports/{id}/pdf` | A saved report, as data or as a PDF                                           |

Predictions made while signed in as a patient are saved to that patient's history. **My history** shows
how each risk moved over time, every saved scan and report by month, and the notes a doctor left on them.
Doctors get **My patients**: the people assigned to them, highest risk first (a risky scan counts even before a combined report), each with their full history
and a place to write a note on any scan or report. The patient sees the note straight away. Guests can use
every scan; their results are not saved. The admin gets **Activity** (how the site is used, in counts only) and
**People** (make someone a doctor, then tick which patients they look after). People create their own accounts,
so the admin never sets or sees a password.

Image predictions return the label, class probabilities, a Grad-CAM map, stability results and the
image-type check outcome.

## Training

Trained models are included in `models/`. Retraining is only required to reproduce or extend the results.

### Tabular models

```bash
python training/train_tabular.py --csv diabetes.csv --target Outcome --name diabetes \
    --labels "No diabetes,Diabetes"
python training/train_tabular.py --csv heart.csv --target HeartDisease --name heart \
    --labels "No heart disease,Heart disease"
```

Models must be trained with the scikit-learn version pinned in `backend/requirements.txt`;
serialized estimators are not portable across versions.

#### Comparison of seven algorithms

```bash
pip install -r training/requirements.txt
python training/compare_tabular.py --diabetes diabetes.csv --heart heart.csv
```

ROC AUC, higher is better. "Training" is the average of 5-fold cross-validation on the training patients. "Test" is
on patients kept aside, with a 95% range from 1,000 bootstrap samples. Bold marks the model the website uses.

| Algorithm | Diabetes, training | Diabetes, test | Heart, training | Heart, test |
|-----------|:------------------:|:--------------:|:---------------:|:-----------:|
| Logistic regression | **0.832** | 0.82 (0.75 to 0.88) | 0.921 | 0.93 (0.89 to 0.96) |
| SVM | 0.829 | 0.79 (0.72 to 0.86) | 0.924 | 0.95 (0.91 to 0.98) |
| Random forest | 0.824 | 0.81 (0.74 to 0.88) | **0.924** | 0.93 (0.89 to 0.97) |
| Gradient boosting | 0.802 | 0.84 (0.77 to 0.90) | 0.922 | 0.93 (0.89 to 0.97) |
| XGBoost | 0.769 | 0.81 (0.73 to 0.88) | 0.923 | 0.93 (0.89 to 0.96) |
| KNN | 0.787 | 0.74 (0.66 to 0.82) | 0.903 | 0.94 (0.91 to 0.97) |
| Decision tree | 0.640 | 0.67 (0.59 to 0.74) | 0.804 | 0.79 (0.73 to 0.85) |

On both diseases the leading algorithms are too close to separate with test sets of 154 and 184 patients. Only the
single decision tree, and KNN on diabetes training data, are clearly behind. The models in use were chosen on the
training score, before the test patients were looked at.

At the usual 50% cut-off the diabetes model finds only 28 of 54 test patients with diabetes. The website also flags
risks from 30% as Moderate. At that level it finds 44 of 54, and wrongly flags 30 of 100 healthy people.

ROC curves: [diabetes](docs/figures/roc-diabetes.png), [heart](docs/figures/roc-heart.png).

### Image models

The image models were fine-tuned from ImageNet-pretrained EfficientNet-B0 on a GPU (Kaggle notebooks).
`--data` points to a directory whose sub-directories are the class names.

```bash
# Skin (HAM10000 must first be arranged into class folders)
python training/prep_ham10000.py --src <ham10000_dir> --out data/skin
python training/train_image.py --data data/skin --name skin --epochs 10 --out models

# Brain, eye, hair
python training/train_image.py --data <brain_dir>/Training --name brain --out models
python training/train_image.py --data <eye_dir>/dataset    --name eye   --out models
python training/train_image.py --data "<hair_dir>/Hair Diseases - Final/train" --name hair --out models
```

Each run writes `<name>.pt` and `<name>.metrics.json`.

`--by-patient` keeps all images of one patient in the same part of the split, and `--dedupe` uses identical
files once. Two ready-made Kaggle notebooks are in `training/kaggle/`: `xray.ipynb` trains the chest X-ray
model, and `compare_cnn.ipynb` compares three networks on the brain and eye images.

## Deployment

The repository is configured as a Docker-based [Hugging Face Space](https://huggingface.co/docs/hub/spaces-sdks-docker);
the YAML front matter at the top of this file holds the Space configuration. Pushing the repository to
a Space builds the `Dockerfile` and serves the application on port 7860. The free CPU tier is
sufficient, though the Space sleeps when idle and takes about a minute to wake.

Set `JWT_SECRET` and `HDX_ADMIN_PASSWORD` as Space secrets. Without persistent storage the database
in `/app/data` resets when the Space restarts, and the demo accounts are recreated.

## Limitations

- The strength of the links between results in the combined report was set by hand and is not clinically validated.
- The skin and eye models were trained on dermatoscopic and fundus images respectively; ordinary
  smartphone photographs are out of distribution and produce unreliable results.
- HAM10000 includes multiple images of the same lesion, so a random split slightly inflates the
  skin test accuracy.
- The hair dataset appears to contain near-duplicate images across splits; its 100% test accuracy
  should not be taken as representative.
- The diabetes dataset covers only adult women of Pima heritage, and zero values denote missing
  measurements.
- The chest X-ray model was trained only on young children and knows only pneumonia and normal, so results for
  adults are less reliable and other lung diseases are not recognised.
- The brain model sees a single 2D slice, not a full MRI volume.
- Each classifier can only predict its own classes. The CLIP check rejects most mismatched inputs
  but is not infallible.

## Datasets and acknowledgements

| Module   | Dataset |
|----------|---------|
| Skin     | HAM10000 — Tschandl, Rosendahl & Kittler (2018) |
| Brain    | Brain Tumor MRI Dataset — M. Nickparvar |
| Eye      | Eye Diseases Classification — G. V. Doddi |
| Hair     | Hair Diseases — S. Annamalai |
| Chest X-ray | Chest X-Ray Images (Pneumonia) — P. Mooney; Kermany et al. (2018) |
| Diabetes | Pima Indians Diabetes Database — NIDDK |
| Heart    | Heart Failure Prediction Dataset — fedesoriano |

All datasets are available on Kaggle and are not redistributed in this repository.
Pretrained weights: EfficientNet-B0 (torchvision) and CLIP ViT-B/32 (OpenAI).

## Author

**Prasoon Katiyar** — [@Prasoon005](https://github.com/Prasoon005)
