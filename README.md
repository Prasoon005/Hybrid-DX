---
title: Hybrid Disease Detector
emoji: 🩺
colorFrom: gray
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
short_description: Six medical AI models (skin, brain, eye, hair, diabetes, heart)
---

# Hybrid DX — Hybrid Disease Detector

A web application that serves six machine-learning models for medical screening through a single
FastAPI backend: four image classifiers (skin, brain MRI, retina, scalp) and two risk models built on
routine check-up readings (diabetes, heart disease).

> **Disclaimer:** Hybrid DX is an academic research project and is not a medical device.
> Its predictions are not a diagnosis and must not be used for clinical decisions.

## Models

| Module   | Input                        | Model               | Classes | Test accuracy        | Test set     |
|----------|------------------------------|---------------------|:-------:|----------------------|--------------|
| Skin     | Dermatoscopic lesion image   | EfficientNet-B0     | 7       | 85.8%                | 1,002 images |
| Brain    | MRI slice                    | EfficientNet-B0     | 4       | 98.9%                | 560 images   |
| Eye      | Retinal fundus photograph    | EfficientNet-B0     | 4       | 91.9%                | 422 images   |
| Hair     | Scalp photograph             | EfficientNet-B0     | 10      | 100.0%¹              | 960 images   |
| Diabetes | 8 clinical measurements      | Logistic regression | 2       | 71.4% (ROC AUC 0.82) | 154 patients |
| Heart    | 11 cardiac measurements      | Random forest       | 2       | 90.8% (ROC AUC 0.93) | 184 patients |

¹ Likely overstated; the source dataset contains near-duplicate images. See [Limitations](#limitations).

Per-class precision, recall and confusion matrices are stored alongside each model in
`models/*.metrics.json` and `models/*.schema.json`.

## Key features

- **Input validation** — a zero-shot CLIP check confirms that an uploaded image matches the selected
  module before inference, and suggests the correct module when it does not. Client-side checks flag
  low resolution, poor exposure, low contrast and blur.
- **Explainability** — Grad-CAM heatmaps for image models; per-feature contribution to the predicted
  risk for tabular models.
- **Robustness check** — each image is re-scored under flips, zoom, rotation and brightness changes to
  show how stable the prediction is.
- **Uncertainty reporting** — an entropy-based certainty score, with warnings for low-confidence and
  close-call predictions.
- **Module tools** — image adjustment, side-by-side comparison, an ABCDE checklist (skin), an MRI
  viewer (brain), an Amsler grid test (eye), what-if simulation and clinical reference ranges
  (diabetes, heart).
- **Reporting** — downloadable HTML reports and per-session history.
- **Accessibility** — optional voice guidance, keyboard shortcuts and reduced-motion support.

Architecture, request flow and implementation details are covered in
[docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).

## Tech stack

- **Backend:** Python 3.13, FastAPI, Uvicorn
- **ML:** PyTorch / torchvision (EfficientNet-B0), scikit-learn, Hugging Face Transformers (CLIP)
- **Frontend:** HTML, CSS and vanilla JavaScript
- **Deployment:** Docker, Hugging Face Spaces

## Project structure

```
backend/
  main.py             FastAPI application: API routes and static file serving
  inference.py        Model loading, prediction, Grad-CAM, stability and explanations
  gate.py             CLIP-based image-type validation
  requirements.txt    Pinned Python dependencies
frontend/
  index.html          Landing page
  app.html            Detector interface
  content.js          UI copy and narration text
  tools.js            Per-module tools
  *.js                Voice, sound, motion and landing-page scripts
  assets/             Fonts, images and video
models/               Trained weights (*.pt, *.joblib), metrics and input schemas
training/             Data preparation and training scripts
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
pip install -r backend/requirements.txt

uvicorn backend.main:app --port 8000
```

The application is available at <http://localhost:8000>. On first start the CLIP model
(~600 MB) is downloaded and cached.

### Run with Docker

```bash
docker build -t hybrid-dx .
docker run -p 7860:7860 hybrid-dx
```

The image uses CPU-only PyTorch and bundles the CLIP weights, so no downloads occur at runtime.
The container requires roughly 2 GB of memory.

## API

Interactive OpenAPI documentation is served at `/docs`.

| Method | Endpoint                         | Description                                                               |
|--------|----------------------------------|---------------------------------------------------------------------------|
| GET    | `/api/modules`                   | Available modules, readiness, input fields and test metrics               |
| GET    | `/api/status`                    | Service health, model readiness and uptime                                |
| POST   | `/api/predict/image/{module_id}` | Image classification (multipart field `file`); `?force=true` skips the image-type check |
| POST   | `/api/predict/tabular/{module_id}` | Risk prediction from a JSON object of field values                      |
| POST   | `/api/explain/tabular/{module_id}` | Per-feature contribution to the predicted risk                          |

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

## Deployment

The repository is configured as a Docker-based [Hugging Face Space](https://huggingface.co/docs/hub/spaces-sdks-docker);
the YAML front matter at the top of this file holds the Space configuration. Pushing the repository to
a Space builds the `Dockerfile` and serves the application on port 7860. The free CPU tier is
sufficient, though the Space sleeps when idle and takes about a minute to wake.

## Limitations

- The skin and eye models were trained on dermatoscopic and fundus images respectively; ordinary
  smartphone photographs are out of distribution and produce unreliable results.
- HAM10000 includes multiple images of the same lesion, so a random split slightly inflates the
  skin test accuracy.
- The hair dataset appears to contain near-duplicate images across splits; its 100% test accuracy
  should not be taken as representative.
- The diabetes dataset covers only adult women of Pima heritage, and zero values denote missing
  measurements.
- Each classifier can only predict its own classes. The CLIP check rejects most mismatched inputs
  but is not infallible.

## Datasets and acknowledgements

| Module   | Dataset |
|----------|---------|
| Skin     | HAM10000 — Tschandl, Rosendahl & Kittler (2018) |
| Brain    | Brain Tumor MRI Dataset — M. Nickparvar |
| Eye      | Eye Diseases Classification — G. V. Doddi |
| Hair     | Hair Diseases — S. Annamalai |
| Diabetes | Pima Indians Diabetes Database — NIDDK |
| Heart    | Heart Failure Prediction Dataset — fedesoriano |

All datasets are available on Kaggle and are not redistributed in this repository.
Pretrained weights: EfficientNet-B0 (torchvision) and CLIP ViT-B/32 (OpenAI).

## Author

**Prasoon Katiyar** — [@Prasoon005](https://github.com/Prasoon005)
