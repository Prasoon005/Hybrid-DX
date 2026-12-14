"""Fine-tune an ImageNet model on any folder-per-class image dataset.

  python train_image.py --data /path/to/class_folders --name brain --epochs 8

--data must point at the folder whose sub-folders are the classes, e.g.
  .../Training/glioma, .../Training/meningioma, ...
Outputs <out>/<name>.pt (weights + class names) and <out>/<name>.metrics.json.
Copy the .pt file into the project's models/ folder. The website only loads
efficientnet_b0; the other networks are for the comparison study.
"""
import argparse
import copy
import json
import os
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import train_test_split
from torch.utils.data import DataLoader, Subset
from torchvision import datasets, models, transforms

from splits import drop_duplicates, grouped_split, patient_id

MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]


def options():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--name", required=True, help="module id: skin, brain, eye, hair or xray")
    ap.add_argument("--out", default=".")
    ap.add_argument("--arch", default="efficientnet_b0", choices=["efficientnet_b0", "resnet50", "mobilenet_v3_large"])
    ap.add_argument("--by-patient", action="store_true", help="keep all images of one patient in the same part")
    ap.add_argument("--dedupe", action="store_true", help="use identical files only once")
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--seed", type=int, default=42)
    return ap.parse_args()


def build(arch, classes):
    """An ImageNet-trained network with its last layer replaced for our classes."""
    if arch == "resnet50":
        net = models.resnet50(weights=models.ResNet50_Weights.DEFAULT)
        net.fc = nn.Linear(net.fc.in_features, classes)
        return net
    if arch == "mobilenet_v3_large":
        net = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.DEFAULT)
        net.classifier[3] = nn.Linear(net.classifier[3].in_features, classes)
        return net
    net = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT)
    net.classifier[1] = nn.Linear(net.classifier[1].in_features, classes)
    return net


@torch.no_grad()
def cpu_ms(net, size):
    """Typical time for one image on the processor, as on the website."""
    net = copy.deepcopy(net).cpu().eval()
    x, times = torch.randn(1, 3, size, size), []
    for _ in range(35):
        start = time.perf_counter()
        net(x)
        times.append((time.perf_counter() - start) * 1000)
    return round(float(np.median(times[5:])), 1)      # the first few runs only warm up


def main():
    a = options()
    torch.manual_seed(a.seed)
    np.random.seed(a.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    amp = device.type == "cuda"
    print("Device:", device)

    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(a.size, scale=(0.7, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(15),
        transforms.ColorJitter(0.15, 0.15, 0.1),
        transforms.ToTensor(),
        transforms.Normalize(MEAN, STD),
    ])
    eval_tf = transforms.Compose([
        transforms.Resize((a.size, a.size)),
        transforms.ToTensor(),
        transforms.Normalize(MEAN, STD),
    ])

    # Same files, two views: augmented for training, plain for validation/test.
    train_view = datasets.ImageFolder(a.data, transform=train_tf)
    eval_view = datasets.ImageFolder(a.data, transform=eval_tf)
    classes = train_view.classes
    targets = np.array(train_view.targets)
    files = [path for path, _ in train_view.samples]
    print(f"{len(targets)} images, {len(classes)} classes: {classes}")

    idx = np.array(drop_duplicates(files)) if a.dedupe else np.arange(len(targets))
    dropped = len(targets) - len(idx)
    if a.dedupe:
        print(f"{dropped} identical copies left out")

    # 80 / 10 / 10 with the same class balance in each part
    if a.by_patient:
        patients = [patient_id(Path(files[i]).name) for i in idx]
        tr, va, te = (idx[part] for part in grouped_split(targets[idx], patients, a.seed))
        print(f"{len(set(patients))} patients, each in one part only")
    else:
        tr, rest = train_test_split(idx, test_size=0.2, stratify=targets[idx], random_state=a.seed)
        va, te = train_test_split(rest, test_size=0.5, stratify=targets[rest], random_state=a.seed)

    def loader(view, ids, shuffle):
        return DataLoader(Subset(view, ids.tolist()), batch_size=a.batch, shuffle=shuffle,
                          num_workers=min(4, os.cpu_count() or 1), pin_memory=amp)

    train_dl, val_dl, test_dl = loader(train_view, tr, True), loader(eval_view, va, False), loader(eval_view, te, False)
    model = build(a.arch, len(classes)).to(device)

    # Rare classes get a larger loss weight so the model cannot ignore them.
    counts = np.bincount(targets[tr], minlength=len(classes))
    weights = torch.tensor(counts.sum() / (len(classes) * np.maximum(counts, 1)), dtype=torch.float32)
    loss_fn = nn.CrossEntropyLoss(weight=weights.to(device))
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=a.lr, total_steps=a.epochs * len(train_dl))
    scaler = torch.amp.GradScaler("cuda", enabled=amp)

    @torch.no_grad()
    def evaluate(dl):
        model.eval()
        ys, ps = [], []
        for x, y in dl:
            with torch.autocast(device_type=device.type, enabled=amp):
                out = model(x.to(device))
            ps.append(out.argmax(1).cpu())
            ys.append(y)
        return torch.cat(ys).numpy(), torch.cat(ps).numpy()

    best_acc, best_state = 0.0, None
    for epoch in range(1, a.epochs + 1):
        model.train()
        total = 0.0
        for x, y in train_dl:
            x, y = x.to(device), y.to(device)
            opt.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, enabled=amp):
                loss = loss_fn(model(x), y)
            scaler.scale(loss).backward()
            scaler.step(opt)
            scaler.update()
            sched.step()
            total += loss.item() * len(y)
        y_true, y_pred = evaluate(val_dl)
        acc = float((y_true == y_pred).mean())
        print(f"epoch {epoch}/{a.epochs}  train loss {total / len(tr):.4f}  val acc {acc:.4f}")
        if acc >= best_acc:
            best_acc, best_state = acc, copy.deepcopy(model.state_dict())

    model.load_state_dict(best_state)
    y_true, y_pred = evaluate(test_dl)
    labels = list(range(len(classes)))
    print(classification_report(y_true, y_pred, labels=labels, target_names=classes, zero_division=0))

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    torch.save({"arch": a.arch, "classes": classes, "img_size": a.size,
                "state_dict": {k: v.cpu() for k, v in best_state.items()}}, out / f"{a.name}.pt")
    metrics = {
        "arch": a.arch,
        "params": sum(p.numel() for p in model.parameters()),
        "cpu_ms": cpu_ms(model, a.size),
        "split": "by patient" if a.by_patient else "by image",
        "copies_left_out": dropped,
        "classes": classes,
        "images": {"train": len(tr), "val": len(va), "test": len(te)},
        "val_accuracy": best_acc,
        "test_accuracy": float((y_true == y_pred).mean()),
        "report": classification_report(y_true, y_pred, labels=labels, target_names=classes,
                                        zero_division=0, output_dict=True),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
    }
    (out / f"{a.name}.metrics.json").write_text(json.dumps(metrics, indent=2))
    print(f"Saved {out / (a.name + '.pt')}")


if __name__ == "__main__":      # Windows starts each loading worker by importing this file again
    main()
