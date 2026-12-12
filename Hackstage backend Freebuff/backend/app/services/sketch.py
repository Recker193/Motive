"""Concept-sketch provider: Claude writes a flat vector sketch as SVG.

This replaces the placeholder image on ``POST /api/v1/generate/image`` when the
caller supplies a key (``X-Motive-AI-Key`` or ``ANTHROPIC_API_KEY``). The key is
used for the one call and is never stored or logged. Without a key the router
keeps the labelled local mock, so the demo path works offline.

Claude returns text, not pixels, so the "image" is an editable SVG concept
sketch. The SVG is checked before it is stored or served: no script, no foreign
objects, no event handlers and no external references.
"""

import re
from collections.abc import Callable

import anthropic
from pydantic import BaseModel, Field

from app.core.errors import AppError

MAX_SVG_CHARS = 200_000
# Models sometimes wrap the document in a markdown fence or an XML declaration.
_FENCE = re.compile(r"^```[a-zA-Z]*\s*|\s*```$")
_XML_PROLOG = re.compile(r"^\s*<\?xml[^>]*\?>\s*", re.IGNORECASE)
_FORBIDDEN = re.compile(
    r"<\s*(script|foreignobject|iframe|object|embed|use|image)\b"
    r"|javascript:"
    r"|on[a-z]+\s*=",
    re.IGNORECASE,
)


class SvgSketch(BaseModel):
    """The provider's answer: one complete standalone SVG document."""

    svg: str = Field(min_length=1, max_length=MAX_SVG_CHARS)


SketchWriter = Callable[[str, str, str], SvgSketch]

SYSTEM = (
    "You are the illustrator inside Motive, a creative workspace. Turn the "
    "artist's image prompt into a flat, poster-like vector sketch. Return one "
    "complete standalone SVG document in the 'svg' field: width and height "
    "1024, a viewBox, a background rect, and simple shapes and paths that "
    "communicate the subject. Use a small, deliberate palette. No scripts, no "
    "foreignObject, no event attributes, no <image> or external URLs, no "
    "embedded fonts; use generic font-family names only if you include text."
)


def _client(api_key: str) -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=api_key, timeout=90.0)


def clean_svg(svg: str) -> str:
    """Return a checked SVG document or raise a provider-shaped error."""
    document = _FENCE.sub("", svg.strip())
    document = _XML_PROLOG.sub("", document).strip()
    if (
        len(document) > MAX_SVG_CHARS
        or not document.startswith("<svg")
        or not document.endswith("</svg>")
        or _FORBIDDEN.search(document)
    ):
        raise AppError(
            502, "The AI returned an unreadable image.", "ai_bad_image"
        )
    return document


def claude_sketch(prompt: str, api_key: str, model: str) -> SvgSketch:
    client = _client(api_key)
    try:
        response = client.messages.parse(
            model=model,
            max_tokens=8000,
            system=SYSTEM,
            output_config={"effort": "low"},
            output_format=SvgSketch,
            messages=[{"role": "user", "content": prompt}],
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
        raise AppError(422, "The AI declined this prompt.", "ai_declined")
    return response.parsed_output


def get_sketch_writer() -> SketchWriter:
    return claude_sketch
