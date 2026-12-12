"""Concept step: one-line brief -> concept card, written by Claude.

The API key comes from the ``X-Motive-AI-Key`` header (the web Settings page)
or from ``ANTHROPIC_API_KEY``. It is used for the one call and never stored or
logged. Without a key the route answers 503 ``ai_not_configured`` and the web
app uses its labelled offline concept instead.
"""

from collections.abc import Callable

import anthropic
from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.errors import AppError
from app.core.security import get_current_user
from app.models.user import User

router = APIRouter(tags=["concept"])

SYSTEM = (
    "You are the art director in Motive, a creative workspace. Turn the artist's "
    "one-line brief into a poster concept. title: 1-4 words, uppercase-friendly, "
    "at most 24 characters. moodWords: exactly three single evocative words. "
    "composition: one sentence on layout and focal point. colorDirection: one "
    "sentence naming the palette. Be specific to the brief; no clichés."
)


class ConceptRequest(BaseModel):
    brief: str = Field(min_length=3, max_length=500)


class ConceptCard(BaseModel):
    title: str
    moodWords: list[str]
    composition: str
    colorDirection: str


class ConceptResponse(ConceptCard):
    provider: str
    model: str


class AiStatus(BaseModel):
    server_key: bool
    model: str


ConceptWriter = Callable[[str, str, str], ConceptCard]


def claude_concept(brief: str, api_key: str, model: str) -> ConceptCard:
    client = anthropic.Anthropic(api_key=api_key, timeout=60.0)
    try:
        response = client.messages.parse(
            model=model,
            max_tokens=2000,
            system=SYSTEM,
            output_config={"effort": "low"},
            output_format=ConceptCard,
            messages=[{"role": "user", "content": brief}],
        )
    except anthropic.AuthenticationError as exc:
        raise AppError(400, "The AI key was rejected.", "ai_key_invalid") from exc
    except anthropic.RateLimitError as exc:
        raise AppError(429, "The AI provider is rate limiting; try again.", "ai_rate_limited") from exc
    except anthropic.APIStatusError as exc:
        raise AppError(502, f"The AI provider failed ({exc.status_code}).", "ai_failed") from exc
    except anthropic.APIConnectionError as exc:
        raise AppError(502, "Could not reach the AI provider.", "ai_unreachable") from exc
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise AppError(422, "The AI declined this brief.", "ai_declined")
    return response.parsed_output


def get_concept_writer() -> ConceptWriter:
    return claude_concept


@router.get("/settings/ai", response_model=AiStatus)
def ai_status(current_user: User = Depends(get_current_user)):
    settings = get_settings()
    return AiStatus(server_key=bool(settings.anthropic_api_key), model=settings.motive_ai_model)


@router.post("/generate/concept", response_model=ConceptResponse)
def generate_concept(
    payload: ConceptRequest,
    x_motive_ai_key: str | None = Header(default=None, max_length=512),
    current_user: User = Depends(get_current_user),
    write: ConceptWriter = Depends(get_concept_writer),
):
    settings = get_settings()
    key = (x_motive_ai_key or "").strip() or settings.anthropic_api_key
    if not key:
        raise AppError(503, "No AI key configured.", "ai_not_configured")
    card = write(payload.brief, key, settings.motive_ai_model)
    words = [w.strip() for w in card.moodWords if w.strip()][:3]
    while len(words) < 3:
        words.append(card.title.split()[0] if card.title.split() else "bold")
    return ConceptResponse(
        title=card.title.strip()[:40],
        moodWords=words,
        composition=card.composition.strip(),
        colorDirection=card.colorDirection.strip(),
        provider="claude",
        model=settings.motive_ai_model,
    )
