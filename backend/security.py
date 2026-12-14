"""Security plumbing: response headers, login throttling, request limits and
upload checks (design doc section 17)."""
import io
import threading
import time

from fastapi import HTTPException
from PIL import Image
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

Image.MAX_IMAGE_PIXELS = 40_000_000

CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; "
       "connect-src 'self'; font-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; "
       "form-action 'self'; frame-ancestors 'self' https://huggingface.co https://*.hf.space")
HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
MAX_JSON_BYTES = 16 * 1024
MAX_UPLOAD_BYTES = 11 * 1024 * 1024   # 10 MB image + form overhead
MAX_VALUES = 40
MAX_READING = 1e9
IMAGE_FORMATS = ("JPEG", "PNG", "WEBP")   # never EPS/PSD/TIFF and other rarely-used decoders


class SecurityHeaders(BaseHTTPMiddleware):
    """Adds the security headers and refuses oversized bodies before they are read."""

    async def dispatch(self, request, call_next):
        ctype = request.headers.get("content-type", "").strip().lower()
        if request.method in ("POST", "PUT", "PATCH"):
            # Every body has a declared size and a cap: uploads 11 MB, anything else 16 KB.
            length = request.headers.get("content-length")
            limit = MAX_UPLOAD_BYTES if ctype.startswith("multipart/form-data") else MAX_JSON_BYTES
            if length is None or not length.isdigit():
                return self._secure(JSONResponse({"detail": "Request size is missing."}, status_code=411))
            if int(length) > limit:
                return self._secure(JSONResponse({"detail": "Request is too large."}, status_code=413))
        response = self._secure(await call_next(request))
        # Answers can hold someone's health data, so no browser or proxy keeps them.
        # Site files: always check for a newer version (cheap 304 when unchanged).
        private = request.url.path.startswith("/api/")
        response.headers.setdefault("Cache-Control", "no-store" if private else "no-cache")
        return response

    @staticmethod
    def _secure(response):
        for k, v in HEADERS.items():
            response.headers.setdefault(k, v)
        return response


class LoginLimiter:
    """At most `max_failures` events per key in `window_s` seconds (wrong passwords
    per IP+email, or new accounts per IP). Old keys are dropped so memory stays small."""
    PRUNE_AT = 1000

    def __init__(self, max_failures: int = 5, window_s: int = 900):
        self.max, self.window = max_failures, window_s
        self._fails: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: str) -> list[float]:
        cutoff = time.monotonic() - self.window
        recent = [t for t in self._fails.get(key, []) if t > cutoff]
        self._fails[key] = recent
        return recent

    def check(self, key: str) -> None:
        with self._lock:
            if len(self._recent(key)) >= self.max:
                raise HTTPException(429, "Too many attempts. Try again in a few minutes.")

    def fail(self, key: str) -> None:
        with self._lock:
            self._recent(key).append(time.monotonic())
            if len(self._fails) > self.PRUNE_AT:
                for k in list(self._fails):
                    if not self._recent(k):
                        del self._fails[k]

    hit = fail   # for limits that count every attempt, not only failures

    def reset(self, key: str) -> None:
        with self._lock:
            self._fails.pop(key, None)


def check_values(values: dict) -> None:
    """Readings must be a small flat dict of plain numbers or strings."""
    if len(values) > MAX_VALUES or not all(
            isinstance(k, str) and len(k) <= 64 and
            (v is None or (isinstance(v, (int, float)) and abs(v) <= MAX_READING)   # False for NaN
             or (isinstance(v, str) and len(v) <= 64))
            for k, v in values.items()):
        raise HTTPException(422, "Readings are not in the expected format.")


def check_image(data: bytes) -> None:
    """Reject files that are not images, or are too many pixels to open safely."""
    try:
        with Image.open(io.BytesIO(data), formats=IMAGE_FORMATS) as img:
            w, h = img.size
    except Image.DecompressionBombError:
        raise HTTPException(422, "Image is too large.")
    except Exception:
        raise HTTPException(422, "That file is not a readable image. Upload a JPG or PNG.")
    if w * h > Image.MAX_IMAGE_PIXELS:
        raise HTTPException(422, "Image is too large.")
