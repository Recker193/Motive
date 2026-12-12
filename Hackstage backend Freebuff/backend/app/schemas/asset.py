"""Asset response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

AssetKind = Literal["image", "audio", "video", "text"]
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


class TextAssetCreate(BaseModel):
    """An engine-produced SVG (or other text) saved as a text asset.

    The upload route deliberately does not accept ``.svg`` because the engine
    only decodes raster images. Studio SVGs stay editable text instead.
    """

    filename: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=5_000_000)
    parent_asset_id: int | None = None


class AssetList(BaseModel):
    items: list[AssetRead]
    total: int
    limit: int
    offset: int
