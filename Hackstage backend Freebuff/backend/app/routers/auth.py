"""Registration, login and current-user endpoints."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.security import create_access_token, get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse
from app.schemas.user import UserPrivate
from app.services.auth import authenticate_user, register_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=UserPrivate,
    status_code=status.HTTP_201_CREATED,
    summary="Create an account",
)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
):
    """Create a user. The request body is validated by RegisterRequest.

    ``Depends(get_db)`` is a dependency injection marker: FastAPI calls get_db,
    puts the resulting Session here, and closes it after the response.
    """
    return register_user(db, payload)


@router.post("/login", response_model=TokenResponse, summary="Get a JWT access token")
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    # The username field also accepts an email address.
    user = authenticate_user(db, payload.username, payload.password)
    return TokenResponse(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserPrivate, summary="Get the logged-in user")
def me(current_user: User = Depends(get_current_user)):
    return current_user
