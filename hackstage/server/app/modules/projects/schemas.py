"""Request and response shapes for the projects module.

These are the API contract. Once the first PR is merged, field names change only
with an Issue.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

AssetKind = Literal["image", "audio", "video"]


def _iso_utc(value: datetime) -> str:
    """Always answer with an explicit UTC timestamp, e.g. 2026-12-12T11:20:35Z.

    SQLite drops the timezone on the way out, so a naive value is treated as UTC.
    Without this, a JavaScript client would read the time as local time.
    """
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


# A datetime that is always serialized as an ISO string with a trailing Z.
UtcDateTime = Annotated[datetime, PlainSerializer(_iso_utc, return_type=str)]

# Shared behaviour: strip spaces around text, and reject unknown JSON fields so a
# frontend typo fails loudly at the boundary instead of being ignored.
STRICT = ConfigDict(str_strip_whitespace=True, extra="forbid")


class ProjectCreate(BaseModel):
    model_config = STRICT

    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)


class ProjectUpdate(BaseModel):
    """PATCH body: send only what you want to change."""

    model_config = STRICT

    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str | None
    created_at: UtcDateTime
    updated_at: UtcDateTime


class AssetCreate(BaseModel):
    model_config = STRICT

    kind: AssetKind
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=120)
    size_bytes: int = Field(gt=0)


class AssetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    kind: AssetKind
    filename: str
    mime_type: str
    size_bytes: int
    created_at: UtcDateTime


class ProjectList(BaseModel):
    """One page of projects, with enough information to page through the rest."""

    items: list[ProjectRead]
    total: int
    limit: int
    offset: int


class AssetList(BaseModel):
    items: list[AssetRead]
    total: int
    limit: int
    offset: int
