"""The tools archive: open-source and paid creative tools in one list.

Entries marked tier "pro" are only shown in full to a Pro subscriber; everyone else sees name,
category, pricing and the official link, but not the notes. The subscription itself is another lane's work:
`plan_of` is the single place to connect it.
"""

import json
from functools import lru_cache
from pathlib import Path

from app.models.user import User

_FILE = Path(__file__).resolve().parent.parent / "data" / "archive.json"
LOCKED_FIELDS = ("summary", "use", "licence", "setup")  # the official link stays public


@lru_cache
def _load() -> dict:
    return json.loads(_FILE.read_text(encoding="utf-8"))


def plan_of(user: User | None) -> str:
    # shortcut: no subscription exists yet, so everyone is "free"; return the user's plan here
    # once the subscription lane lands (and drop the stub test).
    return "free"


def listing(user: User | None, q: str = "", pricing: str = "", category: str = "") -> dict:
    data = _load()
    pro = plan_of(user) == "pro"
    needle = q.strip().lower()
    out = []
    for tool in data["tools"]:
        if pricing and tool["pricing"] != pricing:
            continue
        if category and tool["category"] != category:
            continue
        if needle and needle not in " ".join(
            (tool["name"], tool["category"], tool["summary"], tool["use"])
        ).lower():
            continue
        locked = tool["tier"] == "pro" and not pro
        item = dict(tool, locked=locked)
        if locked:
            for field in LOCKED_FIELDS:
                item[field] = None
        out.append(item)
    return {
        "plan": "pro" if pro else "free",
        "checked_on": data["checked_on"],
        "note": data["note"],
        "categories": sorted({t["category"] for t in data["tools"]}),
        "tools": out,
    }
