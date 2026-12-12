"""Mock image, music and video generation endpoints."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.asset import Asset
from app.models.user import User
from app.schemas.asset import AssetRead
from app.schemas.generation import GenerationRequest
from app.services.generation import GenerationService, get_generation_service
from app.services.projects import get_owned_project

router = APIRouter(prefix="/generate", tags=["generate"])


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
    response_model=AssetRead,
    status_code=status.HTTP_201_CREATED,
    summary="Generate an image (mock provider)",
)
def generate_image(
    payload: GenerationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    service: GenerationService = Depends(get_generation_service),
):
    return _generate("image", payload, db, current_user, service)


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
