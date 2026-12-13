"""Schemas for subscription plans and user subscriptions."""

from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field


def _utc(v: datetime | None) -> datetime | None:
    if v is None:
        return None
    return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v.astimezone(timezone.utc)


UtcTime = Annotated[datetime | None, AfterValidator(_utc)]


class PlanRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    display_name: str
    price_monthly: int
    features: list[str] = []


class SubscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    plan_id: int
    status: str
    started_at: datetime
    cancelled_at: datetime | None
    plan: PlanRead


class CheckoutRequest(BaseModel):
    plan_id: int = Field(..., gt=0)
