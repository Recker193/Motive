"""Schemas for folders, tasks and organised files."""

from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.schemas.asset import AssetRead


def _utc(v: datetime | None) -> datetime | None:
    if v is None:
        return None
    return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v.astimezone(timezone.utc)


UtcTime = Annotated[datetime | None, AfterValidator(_utc)]
TaskStatus = Literal["todo", "doing", "done"]


class FolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    parent_id: int | None = None


class FolderUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    parent_id: int | None = None
    # parent_id=None means "root", so moving to root needs an explicit flag.
    to_root: bool = False


class FolderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    parent_id: int | None
    name: str


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=2000)
    assignee: str | None = Field(default=None, max_length=80)
    status: TaskStatus = "todo"
    due_at: UtcTime = None
    remind_at: UtcTime = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=2000)
    assignee: str | None = Field(default=None, max_length=80)
    status: TaskStatus | None = None
    due_at: UtcTime = None
    remind_at: UtcTime = None


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    title: str
    notes: str
    assignee: str | None
    status: TaskStatus
    due_at: datetime | None
    remind_at: datetime | None
    created_at: datetime
    file_count: int = 0


class OrganiseUpdate(BaseModel):
    """Only the fields that are sent change. Use `clear_folder` / `clear_task` to unset."""

    tags: list[str] | None = Field(default=None, max_length=20)
    folder_id: int | None = None
    task_id: int | None = None
    clear_folder: bool = False
    clear_task: bool = False


class OrganisedAsset(AssetRead):
    tags: list[str] = []
    folder_id: int | None = None
    task_id: int | None = None


class OrganisedList(BaseModel):
    items: list[OrganisedAsset]
    total: int
    limit: int
    offset: int


class AssignmentRequest(BaseModel):
    brief: str = Field(min_length=3, max_length=4000)
    people: list[str] = Field(default_factory=list, max_length=12)
