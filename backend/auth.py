"""Passwords, sign-in tokens and who-is-asking checks.

The token only carries the user id. Every request loads the user from the
database, so a role change (or a deleted account) takes effect immediately and a
token can never grant more than the database says.
"""
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from . import config
from .db import get_db
from .models_db import User

ALGORITHM = "HS256"
_bearer = HTTPBearer(auto_error=False)


def normalise_email(s: str) -> str:
    return s.strip().lower()


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("ascii")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("ascii"))
    except ValueError:
        return False


def create_token(user: User) -> str:
    exp = datetime.now(UTC) + timedelta(days=config.JWT_DAYS)
    return jwt.encode({"sub": str(user.id), "exp": exp}, config.JWT_SECRET, algorithm=ALGORITHM)


def _user_from_token(token: str, db: Session) -> User | None:
    try:
        claims = jwt.decode(token, config.JWT_SECRET, algorithms=[ALGORITHM],
                            options={"require": ["exp", "sub"]})
        return db.get(User, int(claims["sub"]))
    except (jwt.PyJWTError, ValueError):
        return None


def optional_user(cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
                  db: Session = Depends(get_db)) -> User | None:
    """The signed-in user, or None for guests. A bad token counts as a guest."""
    return _user_from_token(cred.credentials, db) if cred else None


def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, "Please sign in.")
    return user


def require_role(*roles: str):
    def check(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "You do not have access to this.")
        return user
    return check


def public_user(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role,
            "sex": u.sex, "birth_year": u.birth_year}
