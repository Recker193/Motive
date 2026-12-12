"""Password hashing, JWT tokens and the current-user dependency."""

from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.database import get_db
from app.models.user import User

settings = get_settings()

# Passlib chooses the bcrypt implementation and can verify older hashes later.
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# HTTPBearer puts an "Authorize" button in /docs. auto_error=False lets public
# endpoints use the optional version of the current-user dependency.
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except ValueError:
        # A malformed hash should be treated as a failed login, not a 500.
        return False


def create_access_token(user_id: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),  # JWT subjects are normally strings.
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def _user_from_credentials(
    credentials: HTTPAuthorizationCredentials,
    db: Session,
) -> User:
    unauthorized = AppError(
        401,
        "Invalid or expired authentication token.",
        "invalid_token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        subject = payload.get("sub")
        if subject is None:
            raise unauthorized
        user_id = int(subject)
    except (JWTError, TypeError, ValueError):
        raise unauthorized

    user = db.get(User, user_id)
    if user is None:
        raise unauthorized
    return user


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Dependency for endpoints that require a logged-in user.

    ``Depends`` tells FastAPI to call the dependency and inject its return value
    into the parameter. A missing or bad token becomes a 401 with our error code.
    """
    if credentials is None:
        raise AppError(
            401,
            "Authentication is required.",
            "not_authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _user_from_credentials(credentials, db)


def get_current_user_optional(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User | None:
    """Dependency for public endpoints that change when the viewer is known.

    No token means anonymous. A present but invalid token still gets a 401.
    """
    if credentials is None:
        return None
    return _user_from_credentials(credentials, db)
