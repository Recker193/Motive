"""AI co-pilot shared by every Motive app (2D, 3D, video, promo).

The artist sends the app's current document and an instruction; Claude returns
the edited document plus a one-line summary. The web app validates the result
against its own document type and applies it as one undoable "AI" step, so the
artist and the AI edit the same document. Large values (embedded images) are
replaced by ``@asset:N`` tokens in the browser before they are sent.
"""

import json

import anthropic
from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from app.config import get_settings
from app.core.errors import AppError
from app.core.security import get_current_user
from app.models.user import User

router = APIRouter(prefix="/ai", tags=["ai"])

COMMON = (
    "You are the AI collaborator inside Motive, a creative suite where an artist and "
    "an AI edit the same document. Apply the artist's instruction to the document and "
    "return the COMPLETE edited document as JSON in document_json, keeping every field "
    "you did not need to change exactly as it was (ids, order, @asset:N tokens). Make "
    "focused, tasteful edits; never delete the artist's work unless asked. summary: one "
    "short sentence saying what you changed."
)

# Each app documents its own format here. Keep the guides short and exact.
STUDIO_GUIDES: dict[str, str] = {
    "vector": (
        "Document: a 2D poster {width, height, background:'#rrggbb', layers:[...]} drawn "
        "in order. Every layer may have rotation (degrees, clockwise, around its box centre). "
        "Layer types: shape {type:'shape', shape:'rect'|'ellipse'|'polygon', x, y, w, h, color, path? (polygon only: contours [[x,y],...] in 0..1 box coordinates, even-odd, so a nested contour is a hole), "
        "opacity?, to_opacity?, gradient?:{to:'#rrggbb', angle?:0-360 (90=top to bottom), "
        "kind?:'linear'|'radial'}, texture?:{kind:'stripes'|'dots'|'grid'|'checker'|'noise', "
        "color:'#rrggbb', opacity?:0-1, scale?:2-200, angle?, overlay?:true for pattern only}}, text {type:'text', text (<=200 chars), x, y (top of the "
        "text box), size (8-512), color}, image {type:'image', image:'@asset:N', x, y, w, "
        "h, fit?:'cover'|'fill', filter?:'neon'|'noir'|'warm'|'posterize', grade?}. Colours "
        "are #rrggbb. Keep everything inside the canvas unless asked."
    ),
    "scene": "Document: a 3D scene. The 3D app's format is described in the document's 'schema' field.",
    "video": "Document: a video timeline. The video app's format is described in the document's 'schema' field.",
    "promo": (
        "Document: promotional posts {brief, posts:[{title, caption, accent:'#rrggbb'}]}. "
        "Write punchy titles (<=24 chars) and captions (<=200 chars) true to the brief."
    ),
}

MAX_DOCUMENT_CHARS = 60_000


class AssistRequest(BaseModel):
    studio: str = Field(pattern="^(vector|scene|video|promo)$")
    instruction: str = Field(min_length=2, max_length=1000)
    document: dict


class AssistOutput(BaseModel):
    summary: str
    document_json: str


class AssistResponse(BaseModel):
    summary: str
    document: dict
    model: str


def claude_assist(system: str, user: str, api_key: str, model: str) -> AssistOutput:
    client = anthropic.Anthropic(api_key=api_key, timeout=90.0)
    try:
        response = client.messages.parse(
            model=model,
            max_tokens=16000,
            system=system,
            output_config={"effort": "low"},
            output_format=AssistOutput,
            messages=[{"role": "user", "content": user}],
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
        raise AppError(422, "The AI declined this instruction.", "ai_declined")
    return response.parsed_output


def get_assistant():
    return claude_assist


@router.post("/assist", response_model=AssistResponse)
def assist(
    payload: AssistRequest,
    x_motive_ai_key: str | None = Header(default=None, max_length=512),
    current_user: User = Depends(get_current_user),
    run=Depends(get_assistant),
):
    settings = get_settings()
    key = (x_motive_ai_key or "").strip() or settings.anthropic_api_key
    if not key:
        raise AppError(503, "No AI key configured.", "ai_not_configured")
    document = json.dumps(payload.document, separators=(",", ":"))
    if len(document) > MAX_DOCUMENT_CHARS:
        raise AppError(413, "The document is too large for the AI step.", "ai_document_too_large")
    system = f"{COMMON}\n\n{STUDIO_GUIDES[payload.studio]}"
    user = f"Document:\n{document}\n\nInstruction: {payload.instruction}"
    out = run(system, user, key, settings.motive_ai_model)
    try:
        edited = json.loads(out.document_json)
    except json.JSONDecodeError as exc:
        raise AppError(502, "The AI returned an unreadable document.", "ai_bad_document") from exc
    if not isinstance(edited, dict):
        raise AppError(502, "The AI returned an unreadable document.", "ai_bad_document")
    return AssistResponse(summary=out.summary.strip(), document=edited, model=settings.motive_ai_model)
