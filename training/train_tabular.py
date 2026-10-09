"""Train a risk model from a CSV. Runs in seconds on any laptop (no GPU).

  python training/train_tabular.py --csv diabetes.csv --target Outcome --name diabetes --labels "No diabetes,Diabetes"
  python training/train_tabular.py --csv heart.csv --target HeartDisease --name heart --labels "No heart disease,Heart disease"

Tries three algorithms, keeps the best by cross-validated ROC AUC, and writes
models/<name>.joblib + models/<name>.schema.json (the web form is built from the schema).
"""
import argparse
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

ap = argparse.ArgumentParser()
ap.add_argument("--csv", required=True)
ap.add_argument("--target", required=True)
ap.add_argument("--name", required=True)
ap.add_argument("--labels", default="", help='names for the target values in sorted order, e.g. "No diabetes,Diabetes"')
ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "models"))
a = ap.parse_args()

df = pd.read_csv(a.csv).dropna(subset=[a.target])
y = df[a.target]
X = df.drop(columns=[a.target])
if y.nunique() != 2:
    raise SystemExit(f"Target '{a.target}' must have exactly 2 values, found {y.nunique()}")

cat = [c for c in X.columns if not pd.api.types.is_numeric_dtype(X[c])]
num = [c for c in X.columns if c not in cat]
X[cat] = X[cat].astype(str)

pre = ColumnTransformer([
    ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), num),
    ("cat", OneHotEncoder(handle_unknown="ignore"), cat),
])
candidates = {
    "Logistic regression": LogisticRegression(max_iter=2000),
    "Random forest": RandomForestClassifier(n_estimators=300, random_state=42),
    "Gradient boosting": GradientBoostingClassifier(random_state=42),
}
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)

scores = {}
for name, clf in candidates.items():
    pipe = Pipeline([("pre", pre), ("clf", clf)])
    scores[name] = float(cross_val_score(pipe, X_tr, y_tr, cv=5, scoring="roc_auc").mean())
    print(f"{name:22s} CV ROC AUC {scores[name]:.4f}")
best = max(scores, key=scores.get)
pipe = Pipeline([("pre", pre), ("clf", candidates[best])]).fit(X_tr, y_tr)

proba = pipe.predict_proba(X_te)[:, 1]
pred = pipe.predict(X_te)
print(f"\nBest: {best}")
print(classification_report(y_te, pred, zero_division=0))

labels = [s.strip() for s in a.labels.split(",")] if a.labels else [str(c) for c in pipe.classes_]
if len(labels) != 2:
    raise SystemExit("--labels needs exactly two comma-separated names")

features = []
for c in X.columns:
    if c in cat:
        opts = sorted(X[c].unique().tolist())
        features.append({"name": c, "kind": "categorical", "options": opts, "default": X[c].mode()[0]})
    else:
        whole = bool((X[c].dropna() % 1 == 0).all())
        med = float(X[c].median())
        features.append({"name": c, "kind": "numeric", "min": float(X[c].min()), "max": float(X[c].max()),
                         "default": int(med) if whole else round(med, 2), "step": 1 if whole else "any"})

out = Path(a.out)
out.mkdir(parents=True, exist_ok=True)
joblib.dump(pipe, out / f"{a.name}.joblib")
json.dump({
    "target": a.target, "labels": labels, "features": features,
    "metrics": {"algorithm": best, "cv_roc_auc": scores,
                "test_accuracy": float(accuracy_score(y_te, pred)),
                "test_roc_auc": float(roc_auc_score(y_te, proba)),
                "rows": {"train": len(X_tr), "test": len(X_te)}},
}, open(out / f"{a.name}.schema.json", "w"), indent=2)
print(f"Saved {out / (a.name + '.joblib')} and {a.name}.schema.json")
