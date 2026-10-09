"""Arrange HAM10000 (one CSV + two image folders) into one folder per class,
which is the layout train_image.py expects.

Kaggle:  python prep_ham10000.py --src /kaggle/input/skin-cancer-mnist-ham10000 --out /kaggle/working/skin
"""
import argparse
import os
from pathlib import Path

import pandas as pd

NAMES = {
    "akiec": "Actinic keratosis",
    "bcc": "Basal cell carcinoma",
    "bkl": "Benign keratosis",
    "df": "Dermatofibroma",
    "mel": "Melanoma",
    "nv": "Melanocytic nevus (mole)",
    "vasc": "Vascular lesion",
}

ap = argparse.ArgumentParser()
ap.add_argument("--src", required=True)
ap.add_argument("--out", required=True)
a = ap.parse_args()

src, out = Path(a.src), Path(a.out)
images = {p.stem: p for p in src.rglob("*.jpg")}
meta = pd.read_csv(next(src.rglob("HAM10000_metadata.csv")))
n = 0
for image_id, dx in zip(meta["image_id"], meta["dx"]):
    if image_id not in images:
        continue
    d = out / NAMES.get(dx, dx)
    d.mkdir(parents=True, exist_ok=True)
    link = d / f"{image_id}.jpg"
    if not link.exists():
        os.symlink(images[image_id], link)
    n += 1
print(f"Linked {n} images into {out}")
