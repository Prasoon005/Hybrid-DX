"""Domain check: does an uploaded image belong to the module it was sent to?

Each disease model only knows its own classes, so it always picks one, even for
an eye photo sent to the skin model. This gate runs first. It uses CLIP
(openai/clip-vit-base-patch32) zero-shot: the image is compared with short text
descriptions of each kind of image, and the best-matching kind wins. No training
is needed; the model (about 600 MB) downloads on first use and is cached.
"""
import threading
import time

MODEL_ID = "openai/clip-vit-base-patch32"

# Several phrasings per kind; a kind scores by its best-matching phrase.
DOMAINS = {
    "skin": ["a dermoscopy image of a skin lesion", "a close-up photo of a mole on the skin",
             "a close-up photo of a skin spot or skin cancer"],
    "brain": ["an MRI scan of the human brain", "a grayscale brain MRI slice", "a medical scan of a brain tumor"],
    "eye": ["a retinal fundus photograph", "a photo of the retina showing the optic disc and blood vessels",
            "a fundus image of the back of the eye"],
    "hair": ["a close-up photo of a human scalp and hair", "a photo of hair loss on a person's head",
             "a photo of a scalp condition such as dandruff or bald patches"],
    "xray": ["a chest x-ray", "a front-view chest radiograph", "an x-ray image of the lungs"],
    "other": ["a photo of an everyday object", "a photo of a person's face", "a photo of an animal",
              "a screenshot of text or a document", "a photo of a landscape or a building",
              "a photo of food", "a cartoon or drawing", "a photo of a car"],
}
NAMES = {"skin": "a skin lesion photo", "brain": "a brain MRI scan", "eye": "a retinal fundus photo",
         "hair": "a scalp photo", "xray": "a chest X-ray", "other": "an unrelated image"}


class Gate:
    def __init__(self):
        self._lock = threading.Lock()
        self._ready = None
        self.error = None
        self._failed_at = 0.0

    def _load(self):
        with self._lock:
            if self._ready is not None:
                return
            if self.error and time.time() - self._failed_at < 60:   # retry a failed download after a minute
                return
            try:
                import torch
                from transformers import CLIPModel, CLIPProcessor
                model = CLIPModel.from_pretrained(MODEL_ID).eval()
                proc = CLIPProcessor.from_pretrained(MODEL_ID)
                owners, prompts = [], []
                for kind, phrases in DOMAINS.items():
                    owners += [kind] * len(phrases)
                    prompts += phrases
                text = proc(text=prompts, return_tensors="pt", padding=True)
                self._ready = (torch, model, proc, text, owners)
                self.error = None
            except Exception as e:  # no internet, disk full, ...: classify without the gate
                self.error = f"{type(e).__name__}: {e}"
                self._failed_at = time.time()

    @property
    def state(self):
        return "ready" if self._ready is not None else "error" if self.error else "loading"

    def warm(self):
        """Load in the background so the first scan does not wait for it."""
        threading.Thread(target=self._load, daemon=True).start()

    def check(self, img):
        """{"domain": best kind, "scores": {kind: probability}}, or None if CLIP is unavailable."""
        self._load()
        if self._ready is None:
            return None
        torch, model, proc, text, owners = self._ready
        pixels = proc(images=img, return_tensors="pt")["pixel_values"]
        with torch.no_grad():
            sims = model(input_ids=text["input_ids"], attention_mask=text["attention_mask"],
                         pixel_values=pixels).logits_per_image[0]
        best = {}
        for kind, s in zip(owners, sims.tolist()):
            best[kind] = max(best.get(kind, -1e9), s)
        kinds = list(best)
        probs = torch.tensor([best[k] for k in kinds]).softmax(0).tolist()
        scores = dict(zip(kinds, probs))
        return {"domain": max(scores, key=scores.get), "scores": scores}
