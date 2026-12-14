"""Compare seven algorithms on the diabetes and heart data. No GPU needed.

  pip install -r training/requirements.txt
  python training/compare_tabular.py --diabetes diabetes.csv --heart heart.csv

Uses the same split and preparation as train_tabular.py, so the numbers can be
set beside the models the website runs. It changes none of those models. Writes
models/comparison.tabular.json and a ROC chart per disease in docs/figures/.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score, roc_curve
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

ROOT = Path(__file__).resolve().parent.parent
TARGETS = {"diabetes": "Outcome", "heart": "HeartDisease"}


def algorithms(seed):
    from xgboost import XGBClassifier
    return {
        "Logistic regression": LogisticRegression(max_iter=2000),
        "KNN": KNeighborsClassifier(),
        "SVM": SVC(),
        "Decision tree": DecisionTreeClassifier(random_state=seed),
        "Random forest": RandomForestClassifier(n_estimators=300, random_state=seed),
        "Gradient boosting": GradientBoostingClassifier(random_state=seed),
        "XGBoost": XGBClassifier(random_state=seed, n_jobs=1),
    }


def split(df, target, seed=42):
    df = df.dropna(subset=[target])
    return train_test_split(df.drop(columns=[target]), df[target], test_size=0.2, stratify=df[target], random_state=seed)


def auc_range(y, score, seed, draws=1000):
    """Where the ROC AUC would land 95% of the time with other test patients like these."""
    rng, y, values = np.random.default_rng(seed), np.asarray(y), []
    while len(values) < draws:
        pick = rng.integers(0, len(y), len(y))
        if len(set(y[pick])) == 2:
            values.append(roc_auc_score(y[pick], score[pick]))
    return np.percentile(values, [2.5, 97.5])


def compare(df, target, seed=42):
    """One row per algorithm, best cross-validated ROC AUC first, and the ROC curves."""
    X_tr, X_te, y_tr, y_te = split(df, target, seed)
    numbers = [c for c in X_tr if pd.api.types.is_numeric_dtype(X_tr[c])]
    words = [c for c in X_tr if c not in numbers]
    prepare = ColumnTransformer([
        ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), numbers),
        ("cat", OneHotEncoder(handle_unknown="ignore"), words),
    ])
    rows, curves = [], {}
    for name, algorithm in algorithms(seed).items():
        pipe = Pipeline([("pre", prepare), ("clf", algorithm)])
        cv = cross_val_score(pipe, X_tr, y_tr, cv=5, scoring="roc_auc")     # training patients only
        pipe.fit(X_tr, y_tr)
        said = pipe.predict(X_te)
        score = pipe.decision_function(X_te) if name == "SVM" else pipe.predict_proba(X_te)[:, 1]
        auc, (low, high) = roc_auc_score(y_te, score), auc_range(y_te, score, seed)
        rows.append({"model": name, "cv_auc_mean": cv.mean(), "cv_auc_sd": cv.std(),
                     "accuracy": accuracy_score(y_te, said), "precision": precision_score(y_te, said, zero_division=0),
                     "recall": recall_score(y_te, said), "f1": f1_score(y_te, said),
                     "roc_auc": auc, "roc_auc_low": min(low, auc), "roc_auc_high": max(high, auc)})
        curves[name] = roc_curve(y_te, score)[:2]
    rows = [{k: v if k == "model" else round(float(v), 4) for k, v in r.items()} for r in rows]
    return sorted(rows, key=lambda r: -r["cv_auc_mean"]), curves


def draw(curves, rows, title, file):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(7, 6), dpi=200)
    ax.plot([0, 1], [0, 1], color="#c3c3b1", lw=1, ls=":", label="Guessing (0.50)")
    styles = [("#243b30", "-"), ("#963a2f", "-"), ("#84561c", "-"), ("#3d6b8a", "-"), ("#8c9a83", "--"), ("#7a5c86", "--"), ("#5b6a5e", "-.")]
    for row, (colour, line) in zip(sorted(rows, key=lambda r: -r["roc_auc"]), styles):
        ax.plot(*curves[row["model"]], color=colour, ls=line, lw=1.8, label=f"{row['model']} ({row['roc_auc']:.2f})")
    ax.set(title=title, xlabel="Healthy people wrongly flagged", ylabel="Patients correctly found", xlim=(0, 1), ylim=(0, 1.01))
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(title="ROC AUC on the test patients", frameon=False, loc="lower right")
    file.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(file, bbox_inches="tight")
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    for name in TARGETS:
        ap.add_argument(f"--{name}", required=True, help=f"the {name} CSV file")
    ap.add_argument("--models", type=Path, default=ROOT / "models")
    ap.add_argument("--figures", type=Path, default=ROOT / "docs" / "figures")
    a = ap.parse_args()
    study = {}
    for name, target in TARGETS.items():
        df = pd.read_csv(getattr(a, name))
        rows, curves = compare(df, target)
        X_tr, X_te, *_ = split(df, target)
        live = json.loads((a.models / f"{name}.schema.json").read_text())["metrics"]["algorithm"]
        study[name] = {"rows": rows, "train": len(X_tr), "test": len(X_te), "live": live}
        draw(curves, rows, f"{name.capitalize()}: {len(X_te)} test patients", a.figures / f"roc-{name}.png")
        print(f"\n{name}: {len(X_tr)} training and {len(X_te)} test patients, website uses {live}")
        print(pd.DataFrame(rows).round(3).to_string(index=False))
    (a.models / "comparison.tabular.json").write_text(json.dumps(study, indent=2) + "\n")


if __name__ == "__main__":
    main()
