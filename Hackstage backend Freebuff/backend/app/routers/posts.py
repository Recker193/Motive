"""Publishing assets to the public feed and liking posts."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.errors import AppError
from app.core.security import get_current_user, get_current_user_optional
from app.database import get_db
from app.models.asset import Asset
from app.models.like import Like
from app.models.post import Post
from app.models.user import User
from app.schemas.asset import AssetRead
from app.schemas.post import LikeResponse, PostCreate, PostList, PostRead
from app.schemas.user import UserPublic

router = APIRouter(tags=["posts"])


def _to_read(post: Post, viewer_id: int | None) -> PostRead:
    """Add counts that are not plain database columns."""
    return PostRead(
        id=post.id,
        author_id=post.author_id,
        asset_id=post.asset_id,
        caption=post.caption,
        visibility=post.visibility,
        created_at=post.created_at,
        author=UserPublic.model_validate(post.author),
        asset=AssetRead.model_validate(post.asset),
        likes_count=len(post.likes),
        liked_by_me=viewer_id is not None
        and any(like.user_id == viewer_id for like in post.likes),
    )


def _like_count(db: Session, post_id: int) -> int:
    return (
        db.scalar(select(func.count()).select_from(Like).where(Like.post_id == post_id))
        or 0
    )


@router.post(
    "/posts",
    response_model=PostRead,
    status_code=status.HTTP_201_CREATED,
    summary="Publish one of your assets",
)
def create_post(
    payload: PostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    asset = db.get(Asset, payload.asset_id)
    if asset is None or asset.owner_id != current_user.id:
        raise AppError(404, "Asset not found.", "asset_not_found")

    post = Post(
        author_id=current_user.id,
        asset_id=asset.id,
        caption=payload.caption,
        visibility=payload.visibility,
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return _to_read(post, current_user.id)


@router.get("/feed", response_model=PostList, summary="Public feed, newest first")
def get_feed(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    condition = Post.visibility == "public"
    total = db.scalar(select(func.count()).select_from(Post).where(condition)) or 0

    # joinedload avoids a query per post for author and asset. selectinload does
    # the same for the list of likes in one extra query.
    posts = db.scalars(
        select(Post)
        .where(condition)
        .options(
            joinedload(Post.author),
            joinedload(Post.asset),
            selectinload(Post.likes),
        )
        .order_by(Post.created_at.desc(), Post.id.desc())
        .limit(limit)
        .offset(offset)
    ).unique().all()

    viewer_id = current_user.id if current_user else None
    return PostList(
        items=[_to_read(post, viewer_id) for post in posts],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/posts/{post_id}/like",
    response_model=LikeResponse,
    summary="Like a public post",
)
def like_post(
    post_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.get(Post, post_id)
    if post is None or post.visibility != "public":
        raise AppError(404, "Post not found.", "post_not_found")

    existing = db.get(Like, {"user_id": current_user.id, "post_id": post.id})
    if existing is None:
        db.add(Like(user_id=current_user.id, post_id=post.id))
        try:
            db.commit()
        except IntegrityError:
            # Another request created the same like. That is still success.
            db.rollback()

    return LikeResponse(
        post_id=post.id,
        liked=True,
        likes_count=_like_count(db, post.id),
    )


@router.delete(
    "/posts/{post_id}/like",
    response_model=LikeResponse,
    summary="Remove your like from a post",
)
def unlike_post(
    post_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.get(Post, post_id)
    if post is None or post.visibility != "public":
        raise AppError(404, "Post not found.", "post_not_found")

    existing = db.get(Like, {"user_id": current_user.id, "post_id": post.id})
    if existing is not None:
        db.delete(existing)
        db.commit()

    return LikeResponse(
        post_id=post.id,
        liked=False,
        likes_count=_like_count(db, post.id),
    )
