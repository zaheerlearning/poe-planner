"""Database layer — SQLAlchemy models.

Versioning is the core idea: a Plan is a named container (a site / closet),
and every save creates an immutable PlanVersion snapshot. Nothing is ever
overwritten — restore just creates a *new* version copied from an old one,
so the full history is preserved and diffable.

Dev uses SQLite (zero setup); production swaps to Postgres via DATABASE_URL.
"""
from __future__ import annotations

import os
from datetime import datetime, timezone

from sqlalchemy import (
    create_engine, Integer, String, Text, DateTime, ForeignKey, UniqueConstraint,
)
from sqlalchemy.orm import (
    DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker,
)

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./poe.db")

# Render gives postgres:// — SQLAlchemy wants postgresql://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    plans: Mapped[list["Plan"]] = relationship(back_populates="owner", cascade="all, delete-orphan")


class Plan(Base):
    """A named site / closet container that owns a chain of versions."""
    __tablename__ = "plans"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    site: Mapped[str] = mapped_column(String(200), default="")  # e.g. "Lorain MDF"
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    owner: Mapped[User] = relationship(back_populates="plans")
    versions: Mapped[list["PlanVersion"]] = relationship(
        back_populates="plan", cascade="all, delete-orphan",
        order_by="PlanVersion.version_no",
    )


class PlanVersion(Base):
    """An immutable snapshot of a plan's full state (budget, energy, rows,
    and optionally a diagnostics run captured at save time)."""
    __tablename__ = "plan_versions"
    __table_args__ = (UniqueConstraint("plan_id", "version_no", name="uq_plan_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("plans.id"), index=True, nullable=False)
    version_no: Mapped[int] = mapped_column(Integer, nullable=False)
    data_json: Mapped[str] = mapped_column(Text, nullable=False)       # the plan state
    diagnostics_json: Mapped[str] = mapped_column(Text, default="")    # optional run snapshot
    note: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    plan: Mapped[Plan] = relationship(back_populates="versions")


def init_db():
    Base.metadata.create_all(engine)


def get_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
