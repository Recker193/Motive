"""Request and response models for the engine-backed project routes."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

LayerType = Literal["image", "shape", "text"]


class RenderLayer(BaseModel):
    """One layer of a render request, forwarded to the engine almost untouched.

    ``extra="allow"`` keeps engine-only fields (``fit``, ``opacity``,
    ``to_opacity``, ...) in the payload, so the UI can use an engine feature
    without a backend change. ``asset_id`` is the backend's convenience: an
    image layer may name a project asset instead of embedding base64, and the
    router swaps in the file bytes.
    """

    model_config = ConfigDict(extra="allow")

    type: LayerType
    asset_id: int | None = None
    image: str | None = None


class RenderRequest(BaseModel):
    """The engine's render body. Width, height, colours and layers are validated
    by the engine, so the backend only checks what it must resolve itself."""

    width: int
    height: int
    background: str
    layers: list[RenderLayer] = Field(min_length=1)


class PaletteRequest(BaseModel):
    asset_id: int
    # Mirrors the engine's own limit (1..=8), so a bad count fails straight away
    # with the API's validation error instead of a round trip.
    count: int = Field(default=5, ge=1, le=8)


class PaletteRead(BaseModel):
    colors: list[str]
