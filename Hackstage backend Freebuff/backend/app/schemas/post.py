"""Post, feed and like schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.asset import AssetRead
from app.schemas.user import UserPublic

Visibility = Literal["public", "private"]


class PostCreate(BaseModel):
    asset_id: int
    caption: str = Field(default="", max_length=2200)
    visibility: Visibility = "public"


class PostRead(BaseModel):
    id: int
    author_id: int
    asset_id: int
    caption: str
    visibility: Visibility
    created_at: datetime
    author: UserPublic
    asset: AssetRead
    likes_count: int
    liked_by_me: bool


class PostList(BaseModel):
    items: list[PostRead]
    total: int
    limit: int
    offset: int


class LikeResponse(BaseModel):
    post_id: int
    liked: bool
    likes_count: int
