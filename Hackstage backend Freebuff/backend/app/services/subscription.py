"""Subscription management service."""

import json
import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.subscription import Plan, Subscription
from app.models.user import User

logger = logging.getLogger(__name__)


def get_plans(db: Session) -> list[Plan]:
    """Return all available plans."""
    return db.scalars(select(Plan).order_by(Plan.price_monthly)).all()


def get_user_subscription(db: Session, user: User) -> Subscription | None:
    """Return the user's active subscription, or None."""
    return db.scalars(
        select(Subscription)
        .where(Subscription.user_id == user.id, Subscription.status == "active")
        .order_by(Subscription.started_at.desc())
    ).first()


def start_subscription(db: Session, user: User, plan_id: int) -> Subscription:
    """Start a new subscription for the user.

    This is a demo checkout: no real payment is processed.
    It simply creates or updates the subscription to the specified plan.
    """
    plan = db.get(Plan, plan_id)
    if plan is None:
        raise AppError(404, "Plan not found.", "plan_not_found")

    # Cancel any existing active subscription
    existing = get_user_subscription(db, user)
    if existing:
        existing.status = "cancelled"
        existing.cancelled_at = existing.started_at  # Use same time for demo

    # Create new subscription
    subscription = Subscription(user_id=user.id, plan_id=plan_id, status="active")
    db.add(subscription)
    db.commit()
    db.refresh(subscription)
    return subscription


def cancel_subscription(db: Session, user: User) -> Subscription:
    """Cancel the user's active subscription."""
    subscription = get_user_subscription(db, user)
    if subscription is None:
        raise AppError(404, "No active subscription found.", "no_subscription")

    subscription.status = "cancelled"
    from app.models.common import utc_now

    subscription.cancelled_at = utc_now()
    db.commit()
    db.refresh(subscription)
    return subscription


def parse_features(features_json: str) -> list[str]:
    """Parse the JSON features string into a list."""
    if not features_json:
        return []
    try:
        return json.loads(features_json)
    except json.JSONDecodeError:
        logger.warning(f"Failed to parse features JSON: {features_json}")
        return []


def is_pro_user(db: Session, user: User) -> bool:
    """Check if the user has an active pro subscription."""
    subscription = get_user_subscription(db, user)
    if subscription is None:
        return False
    return subscription.plan.name == "pro" and subscription.status == "active"


def require_pro(db: Session, user: User) -> None:
    """Raise an error if the user is not a pro subscriber."""
    if not is_pro_user(db, user):
        raise AppError(
            402,
            "This feature requires a Pro subscription. Upgrade to unlock.",
            "upgrade_required",
        )
