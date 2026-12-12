"""User creation and login business logic (kept out of the HTTP layer)."""

import logging

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import hash_password, verify_password
from app.models.user import User
from app.schemas.auth import RegisterRequest

logger = logging.getLogger(__name__)


def register_user(db: Session, payload: RegisterRequest) -> User:
    username = payload.username.lower()
    email = str(payload.email).lower()

    if db.scalar(select(User).where(User.username == username)) is not None:
        raise AppError(409, "That username is already registered.", "username_taken")
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise AppError(409, "That email is already registered.", "email_taken")

    user = User(
        username=username,
        email=email,
        hashed_password=hash_password(payload.password),
        display_name=payload.display_name or username,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Two registrations can race after the checks above. The unique indexes
        # in the database are the final protection.
        db.rollback()
        raise AppError(409, "That username or email is already registered.", "user_exists")
    db.refresh(user)
    return user


def authenticate_user(db: Session, identifier: str, password: str) -> User:
    lookup = identifier.strip().lower()
    user = db.scalar(
        select(User).where(or_(User.username == lookup, User.email == lookup))
    )

    # Use one error for unknown users and bad passwords. This does not reveal
    # whether an account exists.
    if user is None or not verify_password(password, user.hashed_password):
        raise AppError(
            401,
            "Incorrect username or password.",
            "invalid_credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
