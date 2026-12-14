"""Fair train / validation / test splits for medical images.

Several pictures of one patient look alike. If some land in training and others
in the test part, the test score comes out too high. These helpers keep every
patient, and every copy of the same file, in one part only.
"""
import hashlib
import re

import numpy as np
from sklearn.model_selection import StratifiedGroupKFold

# Names used by the public chest X-ray set: person12_virus_34.jpeg,
# IM-0115-0001.jpeg and NORMAL2-IM-0329-0001.jpeg.
PATIENT = re.compile(r"^(person\d+|(?:NORMAL2-)?IM-\d+)[_-]")


def patient_id(name: str) -> str:
    """The patient in a file name, or the name itself when it does not say."""
    name = name.split("__", 1)[-1]          # the notebook adds "train__" when two names clash
    found = PATIENT.match(name)
    return found.group(1) if found else name


def drop_duplicates(paths) -> list[int]:
    """Which files to keep so that no file content appears twice."""
    seen, keep = set(), []
    for i, path in enumerate(paths):
        with open(path, "rb") as f:
            digest = hashlib.file_digest(f, "sha256").digest()
        if digest not in seen:
            seen.add(digest)
            keep.append(i)
    return keep


def grouped_split(targets, groups, seed: int = 42):
    """About 80 / 10 / 10, with the class balance kept and no group in two parts."""
    targets = np.asarray(targets)
    folds = StratifiedGroupKFold(n_splits=10, shuffle=True, random_state=seed)
    tenths = [held_out for _, held_out in folds.split(np.zeros(len(targets)), targets, groups)]
    return np.sort(np.concatenate(tenths[2:])), tenths[0], tenths[1]
