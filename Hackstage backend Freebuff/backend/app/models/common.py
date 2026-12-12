"""Small helpers shared by ORM models."""

from datetime import datetime, timezone


def utc_now() -> datetime:
    """Return a timezone-aware UTC timestamp for new rows."""
    return datetime.now(timezone.utc)
