"""Tools archive: public list, with Pro entries locked for non-subscribers."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.core.security import get_current_user_optional
from app.models.user import User
from app.services import archive as svc

router = APIRouter(tags=["archive"])


@router.get("/archive")
def archive(
    user: Annotated[User | None, Depends(get_current_user_optional)],
    q: Annotated[str, Query(max_length=80)] = "",
    pricing: Annotated[str, Query(max_length=20)] = "",
    category: Annotated[str, Query(max_length=40)] = "",
) -> dict:
    return svc.listing(user, q, pricing, category)
