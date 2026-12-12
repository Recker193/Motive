"""Asset model: one uploaded or generated file."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.common import utc_now

if TYPE_CHECKING:
    from app.models.post import Post
    from app.models.project import Project
    from app.models.user import User


class Asset(Base):
    __tablename__ = "assets"

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False
    )
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Lineage: what this asset was derived from (a render names the reference
    # image layer it was built on) and who made it. ``origin`` answers "artist
    # or AI?" for the UI; ``source`` keeps the older upload/generated split.
    parent_asset_id: Mapped[int | None] = mapped_column(
        ForeignKey("assets.id", ondelete="SET NULL"), index=True, nullable=True
    )
    origin: Mapped[str] = mapped_column(
        String(20), nullable=False, default="artist", server_default="artist"
    )
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    # Relative to the storage root, never an absolute machine path.
    path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    project: Mapped["Project"] = relationship(back_populates="assets")
    owner: Mapped["User"] = relationship(back_populates="assets")
    posts: Mapped[list["Post"]] = relationship(
        back_populates="asset",
        cascade="all, delete-orphan",
    )
