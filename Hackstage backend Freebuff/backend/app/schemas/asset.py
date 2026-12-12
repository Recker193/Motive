"""Asset response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

AssetKind = Literal["image", "audio", "video"]
AssetSource = Literal["upload", "generated"]
# Who produced the file: the artist's own upload, the AI provider, or the
# render engine compositing an AI/artist reference.
AssetOrigin = Literal["artist", "ai", "engine"]


class AssetRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    owner_id: int
    parent_asset_id: int | None
    origin: AssetOrigin
    kind: AssetKind
    filename: str
    path: str
    mime_type: str
    size_bytes: int
    source: AssetSource
    prompt: str | None
    created_at: datetime


class AssetList(BaseModel):
    items: list[AssetRead]
    total: int
    limit: int
    offset: int
