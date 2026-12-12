"""Quick chat (Claude with tools) and the assignment maker."""

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.organise import AssignmentRequest, TaskRead
from app.services import chat as svc
from app.services.projects import get_owned_project
from app.services.storage import StorageService, get_storage_service

router = APIRouter(tags=["chat"])


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    project_id: int
    messages: list[ChatMessage] = Field(min_length=1, max_length=30)
    view: str | None = Field(default=None, max_length=40, description="The window the user is in")


@router.post("/chat", summary="Quick chat: ask the assistant from any window")
def chat(
    body: ChatRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    storage: StorageService = Depends(get_storage_service),
    client=Depends(svc.get_client),
):
    project = get_owned_project(db, body.project_id, user)
    tools = svc.Tools(db, user, project, storage)
    return svc.run_chat(client, tools, [m.model_dump() for m in body.messages], body.view)


@router.post("/projects/{project_id}/assignments", response_model=list[TaskRead], status_code=201, summary="Assignment maker: brief to assigned tasks")
def assignments(
    project_id: int,
    body: AssignmentRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    client=Depends(svc.get_client),
):
    project = get_owned_project(db, project_id, user)
    return [TaskRead.model_validate(t, from_attributes=True) for t in svc.make_assignments(client, db, user, project, body.brief, body.people)]
