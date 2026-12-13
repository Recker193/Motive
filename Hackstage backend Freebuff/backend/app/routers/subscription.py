"""Subscription plans, checkout and cancellation."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.subscription import Plan
from app.models.user import User
from app.schemas.subscription import CheckoutRequest, PlanRead, SubscriptionRead
from app.services import subscription as svc

router = APIRouter(tags=["subscription"])


@router.get("/plans", response_model=list[PlanRead], summary="List available plans")
def list_plans(db: Session = Depends(get_db)):
    """Return all subscription plans with their features."""
    plans = svc.get_plans(db)
    result = []
    for plan in plans:
        p = PlanRead.model_validate(plan, from_attributes=True)
        p.features = svc.parse_features(plan.features)
        result.append(p)
    return result


@router.get("/subscription", response_model=SubscriptionRead | None, summary="Get current subscription")
def get_subscription(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return the user's active subscription, or None if not subscribed."""
    subscription = svc.get_user_subscription(db, user)
    if subscription is None:
        return None
    result = SubscriptionRead.model_validate(subscription, from_attributes=True)
    result.plan.features = svc.parse_features(subscription.plan.features)
    return result


@router.post("/subscription/checkout", response_model=SubscriptionRead, status_code=201, summary="Demo checkout")
def checkout(
    body: CheckoutRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Demo checkout: start a subscription without real payment.

    This is a development/demo endpoint that flips the user's plan
    without processing any payment details. Never use in production.
    """
    subscription = svc.start_subscription(db, user, body.plan_id)
    result = SubscriptionRead.model_validate(subscription, from_attributes=True)
    result.plan.features = svc.parse_features(subscription.plan.features)
    return result


@router.post("/subscription/cancel", response_model=SubscriptionRead, summary="Cancel subscription")
def cancel_subscription(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Cancel the user's active subscription."""
    subscription = svc.cancel_subscription(db, user)
    result = SubscriptionRead.model_validate(subscription, from_attributes=True)
    result.plan.features = svc.parse_features(subscription.plan.features)
    return result
