"""User input/output schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserPublic(BaseModel):
    """Fields safe to show to any visitor."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    display_name: str
    bio: str
    avatar_url: str | None
    created_at: datetime


class UserPrivate(UserPublic):
    """Adds the email address for the owner's own profile."""

    email: EmailStr


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    bio: str | None = Field(default=None, max_length=2000)
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("display_name")
    @classmethod
    def display_name_cannot_be_null(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("display_name cannot be null")
        value = value.strip()
        if not value:
            raise ValueError("display_name cannot be empty")
        return value

    @field_validator("bio")
    @classmethod
    def null_bio_becomes_empty(cls, value: str | None) -> str:
        # The database column is not nullable; an explicit null clears the bio.
        return value or ""
