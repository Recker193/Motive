"""Public user profiles and the owner's profile update."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.user import UserPrivate, UserPublic, UserUpdate

router = APIRouter(prefix="/users", tags=["users"])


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
