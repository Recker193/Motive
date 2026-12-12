"""Database models for projects and asset metadata.

For a C++ developer: these classes are the table definitions. `Mapped[...]`
declares the Python type and `mapped_column(...)` declares the SQL column.
Values are typed and checked; no SQL strings are written by hand anywhere.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

ASSET_KINDS = ("image", "audio", "video")


def utc_now() -> datetime:
    """Timezone-aware UTC timestamp. Stored in UTC, shown in the caller's zone."""
    return datetime.now(UTC)


class Project(Base):
    """An artist's project: one place that groups images, audio and video."""

    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    assets: Mapped[list[Asset]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Asset(Base):
    """Metadata of one media file that belongs to a project.

    There is no file upload yet: only the description of a file is stored.
    """

    __tablename__ = "assets"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('image', 'audio', 'video')",
            name="kind_allowed",
        ),
        CheckConstraint("size_bytes > 0", name="size_positive"),
        Index("ix_assets_project_id", "project_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
    )
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    project: Mapped[Project] = relationship(back_populates="assets")
