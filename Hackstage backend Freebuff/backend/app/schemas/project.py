"""Project request and response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ProjectType = Literal["image", "music", "video", "mixed"]


class ProjectCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120, examples=["Neon postcards"])
    description: str = Field(default="", max_length=2000)
    type: ProjectType = "mixed"

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title cannot be empty")
        return value

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str) -> str:
        return value.strip()


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    type: ProjectType | None = None

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("title cannot be null")
        value = value.strip()
        if not value:
            raise ValueError("title cannot be empty")
        return value

    @field_validator("description")
    @classmethod
    def null_description_becomes_empty(cls, value: str | None) -> str:
        return (value or "").strip()

    @field_validator("type")
    @classmethod
    def type_cannot_be_null(cls, value: ProjectType | None) -> ProjectType:
        if value is None:
            raise ValueError("type cannot be null")
        return value


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    title: str
    description: str
    type: ProjectType
    created_at: datetime
    updated_at: datetime


class ProjectList(BaseModel):
    items: list[ProjectRead]
    total: int
    limit: int
    offset: int
