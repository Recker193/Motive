"""Image, music and video generation endpoints.

``/generate/image`` uses Claude (the caller's key, like ``/ai/assist``) to draw
an SVG concept sketch. Without a key it keeps the labelled local mock, so the
demo path still works offline. Music and video stay mock providers.
"""

from fastapi import APIRouter, Depends, Header, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.user import User
from app.schemas.asset import AssetRead
from app.schemas.generation import GenerationRequest
from app.services.generation import GeneratedFile, GenerationService, get_generation_service
from app.services.projects import get_owned_project
from app.services.sketch import SketchWriter, clean_svg, get_sketch_writer

router = APIRouter(prefix="/generate", tags=["generate"])


class GeneratedImageRead(AssetRead):
    """An image asset plus a plain label, so the UI never has to guess."""

    ai_generated: bool
    provider: str
    model: str | None = None


def _generate(
    kind: str,
    payload: GenerationRequest,
    db: Session,
    current_user: User,
    service: GenerationService,
) -> Asset:
    project = get_owned_project(db, payload.project_id, current_user)
    return service.generate(
        db=db,
        user=current_user,
        project=project,
        kind=kind,
        prompt=payload.prompt,
        options=payload.options,
    )


# Each endpoint is a thin wrapper. Changing the provider in GenerationService
# connects a real AI API without changing these routers.
@router.post(
    "/image",
    response_model=GeneratedImageRead,
    status_code=status.HTTP_201_CREATED,
    summary="Generate an image concept sketch (Claude, or the mock without a key)",
)
def generate_image(
    payload: GenerationRequest,
    x_motive_ai_key: str | None = Header(default=None, max_length=512),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
    sketch: SketchWriter = Depends(get_sketch_writer),
):
    settings = get_settings()
    project = get_owned_project(db, payload.project_id, current_user)
    key = (x_motive_ai_key or "").strip() or settings.anthropic_api_key

    if not key:
        asset = service.generate(
            db=db,
            user=current_user,
            project=project,
            kind="image",
            prompt=payload.prompt,
            options=payload.options,
        )
        return GeneratedImageRead(
            **AssetRead.model_validate(asset).model_dump(),
            ai_generated=False,
            provider="mock",
            model=None,
        )

    card = sketch(payload.prompt, key, settings.motive_ai_model)
    svg = clean_svg(card.svg)
    asset = service.store_generated(
        db,
        current_user,
        project,
        kind="image",
        prompt=payload.prompt,
        generated=GeneratedFile(svg.encode("utf-8"), ".svg", "image/svg+xml"),
        filename_prefix="sketch",
    )
    return GeneratedImageRead(
        **AssetRead.model_validate(asset).model_dump(),
        ai_generated=True,
        provider="claude",
        model=settings.motive_ai_model,
    )


@router.post(
    "/music",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Generate music (mock provider)",
)
def generate_music(
    payload: GenerationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    return _generate("music", payload, db, current_user, service)


@router.post(
    "/video",
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Generate video (mock provider)",
)
def generate_video(
    payload: GenerationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    return _generate("video", payload, db, current_user, service)
