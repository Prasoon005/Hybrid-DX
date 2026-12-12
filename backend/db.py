"""SQLite database: engine, session factory and the FastAPI dependency."""
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


engine = None
SessionLocal = None


def configure(url: str) -> None:
    """Point the app at a database. Called at import with the default file,
    and by tests with a temporary one."""
    global engine, SessionLocal
    engine = create_engine(url, connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def init_db() -> None:
    from . import models_db  # noqa: F401  (registers the tables)
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    config.UPLOADS.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(engine)


def get_db():
    s = SessionLocal()
    try:
        yield s
    finally:
        s.close()


configure(f"sqlite:///{config.DATA_DIR / 'hybrid.db'}")
