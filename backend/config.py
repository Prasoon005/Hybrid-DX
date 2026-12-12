"""Paths and secrets, read once from the environment."""
import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("HDX_DATA_DIR") or ROOT / "data")
UPLOADS = DATA_DIR / "uploads"

# Online, set JWT_SECRET as a Space secret. Without it a random key is made at
# every start, which signs everyone out on restart but is never guessable.
JWT_SECRET = os.environ.get("JWT_SECRET") or secrets.token_urlsafe(32)
JWT_DAYS = 7
