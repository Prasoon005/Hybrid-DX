"""Register, sign in, who am I, and changing my own details."""
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from ..auth import create_token, current_user, hash_password, normalise_email, public_user, verify_password
from ..db import get_db
from ..models_db import User
from ..security import LoginLimiter

router = APIRouter(prefix="/api/auth", tags=["auth"])

# A real hash to compare against when the email is unknown, so a wrong email and
# a wrong password take the same time and give the same answer.
_DUMMY_HASH = hash_password("not-a-real-password")
limiter = LoginLimiter()
# New accounts per IP: stops scripted mass sign-ups (each one costs a bcrypt hash).
register_limiter = LoginLimiter(max_failures=20, window_s=600)
# Wrong passwords per IP across all emails: stops password spraying.
ip_limiter = LoginLimiter(max_failures=30, window_s=900)
# Wrong passwords per account, from any address: behind a proxy the address comes
# from a header a visitor can write, so the limits above can be dodged.
account_limiter = LoginLimiter(max_failures=20, window_s=900)


def _real_name(v: str) -> str:
    if not v.strip():
        raise ValueError("Name is required.")
    return v.strip()


def _not_in_future(v: int) -> int:
    if v > datetime.now(UTC).year:
        raise ValueError("Birth year is in the future.")
    return v


Name = Annotated[str, Field(min_length=1, max_length=80), AfterValidator(_real_name)]
Sex = Literal["M", "F"]
BirthYear = Annotated[int, Field(ge=1900), AfterValidator(_not_in_future)]


class Register(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=r"^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$")
    password: str = Field(min_length=8, max_length=128)
    name: Name
    sex: Sex | None = None
    birth_year: BirthYear | None = None

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:   # bcrypt only reads 72 bytes and refuses longer input
            raise ValueError("Password is too long.")
        return v


class Profile(BaseModel):
    """Only these three can be changed here. Anything else, a role above all, is refused."""
    model_config = ConfigDict(extra="forbid")
    name: Name = ""                     # may be left out, but not emptied
    sex: Sex | None = None
    birth_year: BirthYear | None = None


class Login(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


@router.post("/register", status_code=201)
def register(body: Register, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "-"
    register_limiter.check(ip)
    email = normalise_email(body.email)
    if db.query(User).filter_by(email=email).first():
        raise HTTPException(409, "An account with this email already exists.")
    user = User(email=email, password_hash=hash_password(body.password), name=body.name,
                role="patient", sex=body.sex, birth_year=body.birth_year)
    db.add(user)
    db.commit()
    register_limiter.hit(ip)
    return {"token": create_token(user), "user": public_user(user)}


@router.post("/login")
def login(body: Login, request: Request, db: Session = Depends(get_db)):
    email = normalise_email(body.email)
    ip = request.client.host if request.client else "-"
    key = f"{ip}|{email}"
    limiter.check(key)
    ip_limiter.check(ip)
    account_limiter.check(email)
    user = db.query(User).filter_by(email=email).first()
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not (user and ok):
        limiter.fail(key)
        ip_limiter.fail(ip)
        account_limiter.fail(email)
        raise HTTPException(401, "Email or password is wrong.")
    limiter.reset(key)
    account_limiter.reset(email)
    return {"token": create_token(user), "user": public_user(user)}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return public_user(user)


@router.patch("/me")
def change_me(body: Profile, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    return public_user(user)
