"""Headless integration test for Motive Bridge.

Run with: blender -b --python blender/test_bridge.py
"""

from __future__ import annotations

import base64
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from typing import Any

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import motive_bridge  # noqa: E402

BASE_URL = "http://127.0.0.1:8788"


def _req(
    method: str,
    path: str,
    token: str | None = None,
    body: Any = None,
    extra_headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, Any]]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers: dict[str, str] = {}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if token is not None:
        headers["X-Motive-Token"] = token
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=35) as resp:
            assert resp.headers.get("X-Content-Type-Options") == "nosniff"
            assert resp.headers.get("Cache-Control") == "no-store"
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        return exc.code, json.loads(raw) if raw else {}


def _run_suite(token: str) -> None:
    # 1. /v1/status requires no auth
    status, data = _req("GET", "/v1/status")
    assert status == 200, f"Expected 200 on /v1/status, got {status}"
    assert data.get("auth_required") is True, data
    assert isinstance(data.get("blender"), str), data

    # 2. Missing / wrong token -> 401
    status, _ = _req("GET", "/v1/scene")
    assert status == 401, f"Expected 401 without token, got {status}"
    status, _ = _req("GET", "/v1/scene", token="wrong-token")
    assert status == 401, f"Expected 401 with wrong token, got {status}"

    # 2b. Disallowed Origin & Host (DNS rebinding protection) -> 403
    status, _ = _req("GET", "/v1/status", extra_headers={"Origin": "https://evil.example"})
    assert status == 403, f"Expected 403 for disallowed Origin, got {status}"
    status, _ = _req("GET", "/v1/status", extra_headers={"Host": "evil.example:8788"})
    assert status == 403, f"Expected 403 for disallowed Host, got {status}"

    # 2c. Control characters in object name -> 400
    status, _ = _req(
        "POST",
        "/v1/ops",
        token=token,
        body={"ops": [{"op": "add_primitive", "kind": "cube", "name": "Bad\nName"}]},
    )
    assert status == 400, f"Expected 400 for control chars in name, got {status}"

    # 3. Valid token -> 200 /v1/scene
    status, scene = _req("GET", "/v1/scene", token=token)
    assert status == 200, f"Expected 200 on /v1/scene, got {status}"
    assert isinstance(scene.get("objects"), list)

    # 4. Foreign object delete -> 403
    foreign_names = [o["name"] for o in scene["objects"] if not o.get("motive")]
    if foreign_names:
        status, err_body = _req(
            "POST",
            "/v1/ops",
            token=token,
            body={"ops": [{"op": "delete", "name": foreign_names[0]}]},
        )
        assert status == 403, f"Expected 403 deleting foreign object, got {status}: {err_body}"
        assert bpy.data.objects.get(foreign_names[0]) is not None

    # 5. 201st op rejected -> 400
    too_many = [{"op": "set_world_color", "color": "#2B1A12"} for _ in range(201)]
    status, _ = _req("POST", "/v1/ops", token=token, body={"ops": too_many})
    assert status == 400, f"Expected 400 for 201 ops, got {status}"

    # 5b. Oversized body (> 1 MB) rejected -> 413
    oversized_req = urllib.request.Request(
        f"{BASE_URL}/v1/ops",
        data=b"{" + b" " * (1024 * 1024 + 16) + b"}",
        headers={"Content-Type": "application/json", "X-Motive-Token": token},
        method="POST",
    )
    try:
        urllib.request.urlopen(oversized_req, timeout=10)
        raise AssertionError("Expected 413 for oversized body")
    except urllib.error.HTTPError as exc:
        assert exc.code == 413, f"Expected 413 for oversized body, got {exc.code}"

    # 6. Add motive cube, light, world color, camera
    status, res = _req(
        "POST",
        "/v1/ops",
        token=token,
        body={
            "ops": [
                {
                    "op": "add_primitive",
                    "kind": "cube",
                    "name": "MotiveCube",
                    "location": [1.0, 2.0, 0.5],
                    "color": "#E07A1F",
                },
                {
                    "op": "add_light",
                    "kind": "point",
                    "name": "MotiveKey",
                    "location": [4.0, -4.0, 5.0],
                    "energy": 500.0,
                    "color": "#F3E6D3",
                },
                {"op": "set_world_color", "color": "#2B1A12"},
                {"op": "set_camera", "location": [5.0, -5.0, 4.0], "rotation_deg": [60.0, 0.0, 45.0]},
            ]
        },
    )
    assert status == 200, f"Expected 200 adding motive objects, got {status}: {res}"

    status, scene = _req("GET", "/v1/scene", token=token)
    assert status == 200
    motive_objs = {o["name"]: o for o in scene["objects"] if o.get("motive")}
    assert "MotiveCube" in motive_objs, motive_objs
    assert motive_objs["MotiveCube"]["color"] == "#E07A1F"
    assert "MotiveCamera" in motive_objs, "Expected MotiveCamera to be created without touching foreign Camera"

    # 6b. Select op & timeline/keyframe groundwork
    status, _ = _req("POST", "/v1/ops", token=token, body={"ops": [{"op": "select", "names": ["MotiveCube"]}]})
    assert status == 200
    status, _ = _req(
        "POST",
        "/v1/ops",
        token=token,
        body={
            "ops": [
                {"op": "set_frame_range", "start": 1, "end": 48, "fps": 24},
                {"op": "set_keyframe", "name": "MotiveCube", "frame": 1, "rotation_deg": [0.0, 0.0, 0.0]},
                {"op": "set_keyframe", "name": "MotiveCube", "frame": 48, "rotation_deg": [0.0, 0.0, 360.0]},
                {"op": "set_frame", "frame": 24},
            ]
        },
    )
    assert status == 200

    # 7. Snapshot + transform + restore
    status, _ = _req("POST", "/v1/snapshot", token=token)
    assert status == 200
    status, _ = _req(
        "POST",
        "/v1/ops",
        token=token,
        body={"ops": [{"op": "set_transform", "name": "MotiveCube", "location": [9.0, 9.0, 9.0]}]},
    )
    assert status == 200
    status, _ = _req("POST", "/v1/restore", token=token)
    assert status == 200
    status, scene = _req("GET", "/v1/scene", token=token)
    restored_cube = next(o for o in scene["objects"] if o["name"] == "MotiveCube")
    assert round(restored_cube["location"][0], 2) == 1.0, restored_cube

    # 8. Viewport + render
    status, vp = _req("GET", "/v1/viewport", token=token)
    assert status == 200 and base64.b64decode(vp["png_base64"]).startswith(b"\x89PNG")
    status, rnd = _req(
        "POST",
        "/v1/render",
        token=token,
        body={"width": 128, "height": 128, "samples": 4, "engine": "WORKBENCH"},
    )
    assert status == 200 and base64.b64decode(rnd["png_base64"]).startswith(b"\x89PNG")

    # 9. Delete motive cube
    status, _ = _req("POST", "/v1/ops", token=token, body={"ops": [{"op": "delete", "name": "MotiveCube"}]})
    assert status == 200

    # 10. Rotate token invalidates old token
    new_token = motive_bridge.rotate_token()
    status, _ = _req("GET", "/v1/scene", token=token)
    assert status == 401, f"Expected 401 for rotated-out token, got {status}"
    status, _ = _req("GET", "/v1/scene", token=new_token)
    assert status == 200, f"Expected 200 for new rotated token, got {status}"


def main() -> int:
    motive_bridge.register()
    token = motive_bridge.start_bridge()
    failure: list[BaseException] = []
    done = threading.Event()

    def worker() -> None:
        try:
            _run_suite(token)
        except BaseException as exc:  # noqa: BLE001
            failure.append(exc)
        finally:
            done.set()

    t = threading.Thread(target=worker, daemon=True)
    t.start()
    while not done.is_set():
        motive_bridge.process_pending_jobs()
        time.sleep(0.01)
    t.join(timeout=5.0)
    motive_bridge.unregister()

    if failure:
        raise failure[0]
    print("test_bridge.py: all assertions passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
