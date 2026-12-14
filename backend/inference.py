"""Loads trained models from models/ on first use and runs predictions."""
import io
import json
import math
import threading
from pathlib import Path

from .gate import NAMES, Gate
from .risk import unsure

DISCLAIMER = ("This is a student research project, not a medical device. "
              "Results can be wrong. See a doctor for any health concern.")


class NotReady(Exception):
    pass


class BadInput(Exception):
    pass


class WrongImage(Exception):
    """The image does not look like the kind this module was trained on."""
    def __init__(self, expected, gate):
        self.detail = {
            "code": "wrong_image",
            "expected": expected,
            "detected": gate["domain"],
            "scores": gate["scores"],
            "message": f"This does not look like {NAMES[expected]}. It looks more like {NAMES[gate['domain']]}. "
                       "Please upload the correct image for proper analysis.",
        }
        super().__init__(self.detail["message"])


# Reject only when another kind clearly wins and this module's kind scores below this.
MIN_MATCH = 0.25


class Registry:
    def __init__(self, models_dir, modules_file):
        self.dir = Path(models_dir)
        self.meta = {m["id"]: m for m in json.loads(Path(modules_file).read_text())}
        self.cache = {}
        self.gate = Gate()
        self._lock = threading.Lock()

    # ---- discovery -------------------------------------------------------
    def _file(self, mid):
        ext = ".pt" if self.meta[mid]["type"] == "image" else ".joblib"
        return self.dir / (mid + ext)

    def _schema(self, mid):
        p = self.dir / f"{mid}.schema.json"
        return json.loads(p.read_text()) if p.exists() else None

    def _metrics(self, mid, schema=None):
        """Held-out test results written by the training scripts, trimmed for the UI."""
        if self.meta[mid]["type"] == "tabular":
            m = (schema or {}).get("metrics")
            if not m:
                return None
            return {"model": m.get("algorithm"), "test_accuracy": m.get("test_accuracy"),
                    "roc_auc": m.get("test_roc_auc"),
                    "train_size": m.get("rows", {}).get("train"), "test_size": m.get("rows", {}).get("test")}
        p = self.dir / f"{mid}.metrics.json"
        if not p.exists():
            return None
        m = json.loads(p.read_text())
        report = m.get("report", {})
        return {"model": "EfficientNet-B0", "test_accuracy": m.get("test_accuracy"),
                "macro_f1": report.get("macro avg", {}).get("f1-score"),
                "train_size": m.get("images", {}).get("train"), "test_size": m.get("images", {}).get("test"),
                "recall": {c: report[c]["recall"] for c in m.get("classes", []) if c in report}}

    def modules(self):
        out = []
        for mid, m in self.meta.items():
            item = dict(m, ready=self._file(mid).exists())
            schema = None
            if m["type"] == "tabular":
                schema = self._schema(mid)
                item["ready"] = item["ready"] and schema is not None
                item["features"] = schema["features"] if schema else []
                item["labels"] = schema["labels"] if schema else []
            item["metrics"] = self._metrics(mid, schema)
            out.append(item)
        return out

    def comparison(self):
        """Results of the comparison study, or None for a part that has not been run."""
        def read(kind):
            try:
                found = json.loads((self.dir / f"comparison.{kind}.json").read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return None
            return found if isinstance(found, dict) else None
        return {"tabular": read("tabular"), "image": read("image")}

    def _check(self, mid, kind):
        if mid not in self.meta or self.meta[mid]["type"] != kind:
            raise BadInput(f"'{mid}' is not a {kind} module.")
        if not self._file(mid).exists():
            raise NotReady(f"The {mid} model is not trained yet. Put {self._file(mid).name} in the models/ folder.")

    @staticmethod
    def _result(labels, probs):
        ranked = sorted(zip(labels, (float(p) for p in probs)), key=lambda t: -t[1])
        return {"label": ranked[0][0], "confidence": ranked[0][1],
                "probabilities": [{"label": l, "probability": p} for l, p in ranked],
                "disclaimer": DISCLAIMER}

    # ---- image models ----------------------------------------------------
    def _image_model(self, mid):
        if mid not in self.cache:
            import torch
            from torchvision import models, transforms
            ck = torch.load(self._file(mid), map_location="cpu", weights_only=True)
            if ck.get("arch", "efficientnet_b0") != "efficientnet_b0":
                raise NotReady(f"The {mid} model file is for a different network. Train it with efficientnet_b0.")
            net = models.efficientnet_b0(weights=None)
            net.classifier[1] = torch.nn.Linear(net.classifier[1].in_features, len(ck["classes"]))
            net.load_state_dict(ck["state_dict"])
            net.eval()
            for p in net.parameters():      # Grad-CAM needs gradients for the image only
                p.requires_grad_(False)
            size = ck.get("img_size", 224)
            tf = transforms.Compose([
                transforms.Resize((size, size)), transforms.ToTensor(),
                transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])
            self.cache[mid] = (net, tf, ck["classes"])
        return self.cache[mid]

    def predict_image(self, mid, data, force=False):
        self._check(mid, "image")
        import torch
        from PIL import Image
        try:
            img = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")).convert("RGB")
        except Exception:
            raise BadInput("That file is not a readable image. Upload a JPG or PNG.")

        gate = self.gate.check(img) if mid in NAMES else None
        if gate and not force and gate["domain"] != mid and gate["scores"].get(mid, 0) < MIN_MATCH:
            raise WrongImage(mid, gate)

        net, tf, classes = self._image_model(mid)
        probs, cam = self._grad_cam(net, tf(img).unsqueeze(0))
        out = self._result(classes, probs)
        out["cam"] = cam
        out["stability"] = self._stability(net, tf, img, classes, out["label"])
        out["unsure"] = unsure(mid, out)
        out["gate"] = (dict(gate, expected=mid, forced=force) if gate
                       else {"unavailable": "The image type check is not available."})
        return out

    def _grad_cam(self, net, x):
        """One forward + backward pass: class probabilities and a Grad-CAM map
        (7 x 7, 0..1) showing which regions pushed the top class up."""
        import torch
        with self._lock:                      # the hook is attached to the shared, cached network
            acts = {}
            hook = net.features[-1].register_forward_hook(lambda m, i, o: acts.__setitem__("a", o))
            try:
                with torch.enable_grad():
                    logits = net(x.clone().requires_grad_(True))
                    a = acts["a"]
                    a.retain_grad()
                    top = int(logits[0].argmax())
                    logits[0, top].backward()
                    weights = a.grad.mean(dim=(2, 3), keepdim=True)
                    cam = torch.relu((weights * a).sum(1))[0].detach()
            finally:
                hook.remove()
        probs = torch.softmax(logits.detach(), 1)[0].tolist()
        peak = float(cam.max())
        cam = (cam / peak if peak > 0 else cam).tolist()
        return probs, [[round(v, 3) for v in row] for row in cam]

    @staticmethod
    def _stability(net, tf, img, classes, label):
        """Re-run the model on lightly changed copies of the image. A result that
        survives mirroring, zooming, rotation and brightness changes is more trustworthy."""
        import torch
        from PIL import ImageEnhance, ImageOps
        w, h = img.size
        views = [
            ("Original", img),
            ("Mirrored", ImageOps.mirror(img)),
            ("Zoomed 85%", img.crop((int(w * .075), int(h * .075), int(w * .925), int(h * .925)))),
            ("Rotated 15 deg", img.rotate(15)),
            ("Brighter", ImageEnhance.Brightness(img).enhance(1.2)),
        ]
        with torch.no_grad():
            probs = torch.softmax(net(torch.stack([tf(v) for _, v in views])), 1)
        out, top = [], classes.index(label)
        for (name, _), p in zip(views, probs):
            k = int(p.argmax())
            out.append({"view": name, "label": classes[k], "p": float(p[k]), "p_top": float(p[top])})
        agree = sum(v["label"] == label for v in out)
        return {"views": out, "agree": agree, "total": len(out),
                "mean_top": sum(v["p_top"] for v in out) / len(out)}

    # ---- tabular models --------------------------------------------------
    def _tabular(self, mid):
        self._check(mid, "tabular")
        schema = self._schema(mid)
        if schema is None:
            raise NotReady(f"{mid}.schema.json is missing from the models/ folder.")
        if mid not in self.cache:
            import joblib
            self.cache[mid] = joblib.load(self._file(mid))
        return schema, self.cache[mid]

    def predict_tabular(self, mid, values):
        import pandas as pd
        schema, model = self._tabular(mid)
        row = self._row(schema, values)
        probs = model.predict_proba(pd.DataFrame([row]))[0]
        return self._result(schema["labels"], probs)

    def explain_tabular(self, mid, values):
        """How much each reading moved the risk: swap one reading at a time for
        the typical (median or most common) value and measure the change."""
        import pandas as pd
        schema, model = self._tabular(mid)
        row = self._row(schema, values)
        variants = []
        for f in schema["features"]:
            r = dict(row)
            r[f["name"]] = f["default"] if f["kind"] == "categorical" else float(f["default"])
            variants.append(r)
        base = float(model.predict_proba(pd.DataFrame([row]))[0][1])
        probs = model.predict_proba(pd.DataFrame(variants))[:, 1]
        impacts = [{"name": f["name"], "value": row[f["name"]], "typical": f["default"],
                    "impact": base - float(p)} for f, p in zip(schema["features"], probs)]
        impacts.sort(key=lambda d: -abs(d["impact"]))
        return {"outcome": schema["labels"][1], "probability": base, "impacts": impacts}

    @staticmethod
    def _row(schema, values):
        row = {}
        for f in schema["features"]:
            v = values.get(f["name"])
            if v is None or v == "":
                raise BadInput(f"'{f['name']}' is missing.")
            if f["kind"] == "numeric":
                try:
                    row[f["name"]] = float(v)
                    if not math.isfinite(row[f["name"]]):       # "nan" and "inf" are valid floats
                        raise ValueError
                except (TypeError, ValueError, OverflowError):
                    raise BadInput(f"'{f['name']}' must be a number.")
            else:
                if str(v) not in f["options"]:
                    raise BadInput(f"'{f['name']}' must be one of: {', '.join(f['options'])}.")
                row[f["name"]] = str(v)
        return row
