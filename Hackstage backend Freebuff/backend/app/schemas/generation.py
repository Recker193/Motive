"""Request body used by all three generation endpoints."""

from typing import Any

from pydantic import BaseModel, Field


class GenerationRequest(BaseModel):
    project_id: int
    prompt: str = Field(min_length=1, max_length=2000)
    # Provider-specific settings. The mock provider understands "duration" for
    # music. A real provider can read its own keys without changing the API.
    options: dict[str, Any] = Field(default_factory=dict)
