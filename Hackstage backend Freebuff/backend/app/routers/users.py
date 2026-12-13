"""Public user profiles and the owner's profile update."""

import logging

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import get_current_user, verify_password
from app.database import get_db
from app.models.asset import Asset
from app.models.user import User
from app.services.storage import StorageService, get_storage_service
from app.schemas.user import UserPrivate, UserPublic, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])
logger = logging.getLogger(__name__)


class DeleteAccount(BaseModel):
    password: str


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT, summary="Delete your account and everything in it")
def delete_me(
    payload: DeleteAccount,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
):
    # Irreversible, so the password is asked again even though the token is valid.
    if not verify_password(payload.password, current_user.hashed_password):
        raise AppError(403, "Password is incorrect.", "wrong_password")

    paths = db.scalars(select(Asset.path).where(Asset.owner_id == current_user.id)).all()
    db.delete(current_user)  # cascades to projects, assets, posts, likes, folders, tasks, subscription
    db.commit()

    for path in paths:
        try:
            storage.delete(path)
        except OSError:
            logger.warning("Could not delete stored file %s", path, exc_info=True)



@router.patch("/me", response_model=UserPrivate, summary="Update your profile")
def update_me(
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # exclude_unset=True means "only fields that were actually sent". This lets
    # a client change the bio without sending display_name and avatar_url again.
    changes = payload.model_dump(exclude_unset=True)
    for field, value in changes.items():
        setattr(current_user, field, value)

    db.commit()
    db.refresh(current_user)
    return current_user


# This route is public. Keep it after /me for clarity, although the methods
# and paths do not conflict.
@router.get("/{username}", response_model=UserPublic, summary="Get a public profile")
def get_user(username: str, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.username == username.strip().lower()))
    if user is None:
        raise AppError(404, "User not found.", "user_not_found")
    return user
