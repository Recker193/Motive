"""Quick chat: Claude with tools that drive the Rust engine and the file/task organiser.

The loop is manual (request -> run tools -> repeat) because every tool needs the current
user and project. Tools never return images to the model: renders are saved as assets and
the model gets ids and short summaries.
"""

import base64
import json
import logging
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import anthropic
import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.errors import AppError
from app.models.asset import Asset
from app.models.organise import Task
from app.models.project import Project
from app.models.user import User
from app.services import organise as org
from app.services.storage import StorageService

logger = logging.getLogger(__name__)
settings = get_settings()

MAX_STEPS = 8
RENDER = {
    "type": "object",
    "description": "Layer document: {width, height, background:'#rrggbb', layers:[{type:'shape'|'text'|'image', ...}]}",
}


def _tool(name: str, description: str, props: dict, required: list[str]) -> dict:
    return {
        "name": name,
        "description": description,
        "input_schema": {"type": "object", "properties": props, "required": required, "additionalProperties": False},
    }


TOOLS = [
    _tool("make_variants", "Compose poster variants from a brief and save each as a PNG file in the project. Optional kit id (see list_kits) sets palette and style.",
          {"title": {"type": "string"}, "subtitle": {"type": "string"}, "details": {"type": "string"},
           "kit": {"type": "string"}, "count": {"type": "integer", "minimum": 1, "maximum": 6}}, ["title"]),
    _tool("render_poster", "Render a layer document to a PNG file saved in the project.", {"render": RENDER}, ["render"]),
    _tool("check_poster", "QA a layer document: contrast, margins, cut-off or tiny or overlapping text. Each issue has a fix to apply.", {"render": RENDER}, ["render"]),
    _tool("resize_poster", "Re-fit a layer document to square, story, landscape and A4 and save each PNG.", {"render": RENDER}, ["render"]),
    _tool("list_kits", "List brand kits: palettes and styles you can pass to make_variants.", {}, []),
    _tool("combine_palette", "Build a 5-colour palette from a base colour.",
          {"base": {"type": "string"}, "scheme": {"type": "string", "enum": ["monochrome", "analogous", "complementary", "triadic", "split"]}},
          ["base", "scheme"]),
    _tool("list_files", "Search the project's files by name, tag or kind.",
          {"q": {"type": "string"}, "tag": {"type": "string"}, "kind": {"type": "string", "enum": ["image", "audio", "video"]}}, []),
    _tool("tag_file", "Add tags to a file.", {"asset_id": {"type": "integer"}, "tags": {"type": "array", "items": {"type": "string"}}}, ["asset_id", "tags"]),
    _tool("create_task", "Create a task. due_in_days and remind_in_days are relative to now.",
          {"title": {"type": "string"}, "assignee": {"type": "string"}, "notes": {"type": "string"},
           "due_in_days": {"type": "number"}, "remind_in_days": {"type": "number"}}, ["title"]),
    _tool("list_tasks", "List the project's tasks.", {}, []),
]

SYSTEM = (
    "You are the assistant built into Motive, a creative suite for posters, motion and files. "
    "You can see which window the user is in and act on their project with your tools. "
    "Be brief. When you make or change files, say what you made. Fix poster problems found by "
    "check_poster by editing the layer document and re-checking. Never invent file ids."
)


@lru_cache
def get_client() -> anthropic.Anthropic:
    if not settings.anthropic_api_key:
        raise AppError(503, "Chat is not configured. Set ANTHROPIC_API_KEY in backend/.env.", "chat_not_configured")
    return anthropic.Anthropic(api_key=settings.anthropic_api_key)


def _engine(path: str, body: dict) -> dict:
    r = httpx.post(f"{settings.engine_url}{path}", json=body, timeout=60.0)
    if r.status_code >= 400:
        raise ValueError(f"engine {r.status_code}: {r.text[:300]}")
    return r.json()


class Tools:
    def __init__(self, db: Session, user: User, project: Project, storage: StorageService):
        self.db, self.user, self.project, self.storage = db, user, project, storage
        self.assets: list[dict] = []  # files created during this chat turn, for the UI

    def save_png(self, b64: str, name: str, prompt: str) -> Asset:
        data = base64.b64decode(b64)
        stored = self.storage.save(data=data, filename=name, subdir="generated", mime_type="image/png")
        asset = Asset(project_id=self.project.id, owner_id=self.user.id, kind="image", filename=name,
                      path=stored.relative_path, mime_type="image/png", size_bytes=stored.size_bytes,
                      source="generated", prompt=prompt[:500])
        self.db.add(asset)
        org.classify(self.db, asset)
        self.db.commit()
        self.assets.append({"id": asset.id, "filename": asset.filename})
        return asset

    def run(self, name: str, a: dict) -> object:
        return getattr(self, f"t_{name}")(**a)

    def t_make_variants(self, title, subtitle=None, details=None, kit=None, count=3):
        body = {"title": title, "count": count, "render": True}
        body.update({k: v for k, v in {"subtitle": subtitle, "details": details, "kit": kit}.items() if v})
        out = _engine("/v1/variants", body)
        made = []
        for i, v in enumerate(out["variants"]):
            asset = self.save_png(v["image"], f"{org.tokens(title)[0] if org.tokens(title) else 'poster'}-{v['layout']}-{i + 1}.png", title)
            made.append({"asset_id": asset.id, "layout": v["layout"], "document": v["document"]})
        return made

    def t_render_poster(self, render):
        out = _engine("/v1/render", render)
        asset = self.save_png(out["image"], "poster.png", "chat render")
        return {"asset_id": asset.id}

    def t_check_poster(self, render):
        return _engine("/v1/check", render)

    def t_resize_poster(self, render):
        out = _engine("/v1/resize", {"render": render})
        return [{"asset_id": self.save_png(s["image"], f"poster-{s['name']}.png", "chat resize").id, "size": s["name"]}
                for s in out["sizes"]]

    def t_list_kits(self):
        kits = _engine_get("/v1/kits")["kits"]
        return [{"id": k["id"], "name": k["name"], "palette": k["palette"],
                 "layouts": (k.get("style") or {}).get("layouts", [])} for k in kits]

    def t_combine_palette(self, base, scheme):
        return _engine("/v1/kits/combine", {"base": base, "scheme": scheme})

    def t_list_files(self, q=None, tag=None, kind=None):
        from app.routers.organise import search_files  # same filters as the file browser

        res = search_files(self.project.id, q, tag, kind, None, False, None, 30, 0, self.db, self.user)
        return [{"id": i.id, "filename": i.filename, "kind": i.kind, "tags": i.tags, "task_id": i.task_id} for i in res.items]

    def t_tag_file(self, asset_id, tags):
        asset = self.db.get(Asset, asset_id)
        if asset is None or asset.owner_id != self.user.id or asset.project_id != self.project.id:
            raise ValueError("no such file in this project")
        meta = org.get_meta(self.db, asset)
        meta.tags = org.pack_tags(org.normalise_tags([*org.unpack_tags(meta.tags), *tags]))
        self.db.commit()
        return {"tags": org.unpack_tags(meta.tags)}

    def t_create_task(self, title, assignee=None, notes="", due_in_days=None, remind_in_days=None):
        now = datetime.now(timezone.utc)
        task = Task(project_id=self.project.id, owner_id=self.user.id, title=title[:120], notes=notes[:2000],
                    assignee=(assignee or None) and assignee[:80],
                    due_at=now + timedelta(days=due_in_days) if due_in_days is not None else None,
                    remind_at=now + timedelta(days=remind_in_days) if remind_in_days is not None else None)
        self.db.add(task)
        self.db.commit()
        return {"task_id": task.id}

    def t_list_tasks(self):
        rows = self.db.scalars(select(Task).where(Task.project_id == self.project.id).order_by(Task.id)).all()
        return [{"id": t.id, "title": t.title, "status": t.status, "assignee": t.assignee,
                 "due_at": t.due_at.isoformat() if t.due_at else None} for t in rows]


def _engine_get(path: str) -> dict:
    r = httpx.get(f"{settings.engine_url}{path}", timeout=10.0)
    r.raise_for_status()
    return r.json()


def _text(response) -> str:
    return "".join(b.text for b in response.content if b.type == "text").strip()


def run_chat(client, tools: Tools, messages: list[dict], view: str | None) -> dict:
    system = SYSTEM + (f" The user is currently in the {view!r} window." if view else "")
    convo = list(messages)
    for _ in range(MAX_STEPS):
        try:
            response = client.beta.messages.create(
                model=settings.chat_model,
                max_tokens=16000,
                system=system,
                tools=TOOLS,
                messages=convo,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except anthropic.APIStatusError as e:
            logger.warning("chat API error %s", e.status_code)
            raise AppError(502, "The chat model is unavailable. Try again.", "chat_upstream_error") from e
        except anthropic.APIConnectionError as e:
            raise AppError(502, "Cannot reach the chat model.", "chat_upstream_error") from e
        if response.stop_reason == "refusal":
            return {"reply": "I can't help with that request.", "assets": tools.assets}
        if response.stop_reason != "tool_use":
            return {"reply": _text(response) or "Done.", "assets": tools.assets}
        convo.append({"role": "assistant", "content": response.content})
        results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            try:
                out = tools.run(block.name, block.input)
                results.append({"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(out)[:20000]})
            except Exception as e:  # tool errors go back to the model so it can adjust
                logger.info("tool %s failed: %s", block.name, e)
                results.append({"type": "tool_result", "tool_use_id": block.id, "is_error": True, "content": str(e)[:500]})
        convo.append({"role": "user", "content": results})
    return {"reply": "I ran out of steps before finishing. Ask me to continue.", "assets": tools.assets}


ASSIGN_SCHEMA = {
    "type": "object",
    "properties": {"tasks": {"type": "array", "items": {
        "type": "object",
        "properties": {"title": {"type": "string"}, "notes": {"type": "string"},
                       "assignee": {"type": ["string", "null"]}, "due_in_days": {"type": ["integer", "null"]}},
        "required": ["title", "notes", "assignee", "due_in_days"], "additionalProperties": False}}},
    "required": ["tasks"], "additionalProperties": False,
}


def make_assignments(client, db: Session, user: User, project: Project, brief: str, people: list[str]) -> list[Task]:
    """Turn a brief into assigned, scheduled tasks."""
    prompt = (f"Break this brief into at most 10 concrete tasks for a creative team.\nBrief: {brief}\n"
              f"People available: {', '.join(people) or 'none; leave assignee null'}.\n"
              "Assign each task to exactly one listed person (or null). due_in_days counts from today.")
    try:
        response = client.messages.create(
            model=settings.chat_model, max_tokens=16000,
            output_config={"format": {"type": "json_schema", "schema": ASSIGN_SCHEMA}},
            messages=[{"role": "user", "content": prompt}],
        )
        if response.stop_reason == "refusal":
            raise AppError(422, "The model declined this brief.", "assignment_refused")
        data = json.loads(_text(response))
    except anthropic.APIError as e:
        raise AppError(502, "The chat model is unavailable. Try again.", "chat_upstream_error") from e
    except json.JSONDecodeError as e:
        raise AppError(502, "The model returned an unreadable plan.", "chat_bad_output") from e
    now, allowed, made = datetime.now(timezone.utc), set(people), []
    for t in data["tasks"][:10]:
        days = t.get("due_in_days")
        task = Task(project_id=project.id, owner_id=user.id, title=t["title"][:120], notes=t["notes"][:2000],
                    assignee=t["assignee"] if t["assignee"] in allowed else None,
                    due_at=now + timedelta(days=days) if isinstance(days, int) and 0 <= days <= 365 else None)
        db.add(task)
        made.append(task)
    db.commit()
    return made
