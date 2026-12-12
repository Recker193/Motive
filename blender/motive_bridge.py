"""Motive Bridge — local HTTP JSON bridge between Blender 4.x and Motive 3D Studio."""

from __future__ import annotations

import base64
import hmac
import json
import math
import os
import queue
import re
import secrets
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import bpy
from mathutils import Euler

bl_info = {
    "name": "Motive Bridge",
    "author": "Motive Team (HACKSTAGE 2026)",
    "version": (1, 0, 0),
    "blender": (4, 0, 0),
    "location": "View3D > Sidebar (N-panel) > Motive",
    "description": "Localhost HTTP JSON bridge for Motive 3D Studio",
    "category": "3D View",
}

HOST = "127.0.0.1"
PORT = 8788
MAX_BODY_BYTES = 1024 * 1024  # 1 MB
MAX_OPS_PER_REQUEST = 200
MAX_MOTIVE_OBJECTS = 100
MAX_STR_LEN = 64
JOB_TIMEOUT_SECONDS = 30.0
ALLOWED_ORIGINS = frozenset({"http://localhost:5173", "http://127.0.0.1:5173"})
ALLOWED_HOSTS = frozenset({"127.0.0.1:8788", "localhost:8788", "127.0.0.1", "localhost"})
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
AUTH_FAIL_WINDOW_SECONDS = 60.0
AUTH_MAX_FAILURES = 15

_server: ThreadingHTTPServer | None = None
_server_thread: threading.Thread | None = None
_job_queue: queue.Queue[tuple[str, str, Any, queue.Queue[tuple[int, dict[str, Any]]]]] = queue.Queue()
_bridge_token: str = ""
_timer_registered = False
_snapshot_data: dict[str, Any] | None = None
_auth_failures: list[float] = []
_auth_lock = threading.Lock()


class BridgeValidationError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


def _is_finite_num(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val))


def _validate_vec3(val: Any, field: str, *, min_val: float = -1e5, max_val: float = 1e5) -> tuple[float, float, float]:
    if not isinstance(val, (list, tuple)) or len(val) != 3:
        raise BridgeValidationError(f"'{field}' must be a 3-element array")
    out: list[float] = []
    for item in val:
        if not _is_finite_num(item):
            raise BridgeValidationError(f"'{field}' elements must be finite numbers")
        f = float(item)
        if f < min_val or f > max_val:
            raise BridgeValidationError(f"'{field}' values must be between {min_val} and {max_val}")
        out.append(f)
    return (out[0], out[1], out[2])


def _validate_color(val: Any, field: str = "color") -> str:
    if not isinstance(val, str) or not HEX_COLOR_RE.match(val):
        raise BridgeValidationError(f"'{field}' must be a #RRGGBB hex color")
    return val.upper()


def _validate_name(val: Any, field: str = "name") -> str:
    if not isinstance(val, str) or not val.strip() or len(val) > MAX_STR_LEN:
        raise BridgeValidationError(f"'{field}' must be a non-empty string <= {MAX_STR_LEN} chars")
    if any(ord(ch) < 32 for ch in val):
        raise BridgeValidationError(f"'{field}' contains invalid control characters")
    return val


def _hex_to_rgba(hex_color: str) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (r, g, b, 1.0)


def _rgba_to_hex(rgba: Any) -> str:
    r = max(0, min(255, round(float(rgba[0]) * 255)))
    g = max(0, min(255, round(float(rgba[1]) * 255)))
    b = max(0, min(255, round(float(rgba[2]) * 255)))
    return f"#{r:02X}{g:02X}{b:02X}"


def _is_motive_object(obj: bpy.types.Object) -> bool:
    return obj.get("motive") == 1


def _motive_object_count() -> int:
    return sum(1 for obj in bpy.data.objects if _is_motive_object(obj))


def _set_object_color(obj: bpy.types.Object, hex_color: str) -> None:
    rgba = _hex_to_rgba(hex_color)
    if obj.type == "LIGHT" and obj.data is not None:
        obj.data.color = (rgba[0], rgba[1], rgba[2])
        return
    if obj.type != "MESH" or obj.data is None:
        return
    mat_name = f"MotiveMat_{obj.name}"
    mat = bpy.data.materials.get(mat_name)
    if mat is None:
        mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
    if bsdf is not None and "Base Color" in bsdf.inputs:
        bsdf.inputs["Base Color"].default_value = rgba
    mat.diffuse_color = rgba
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat


def _get_object_color(obj: bpy.types.Object) -> str | None:
    if obj.type == "LIGHT" and obj.data is not None:
        return _rgba_to_hex(obj.data.color)
    if obj.type == "MESH" and obj.data is not None and len(obj.data.materials) > 0:
        mat = obj.data.materials[0]
        if mat is not None:
            if mat.use_nodes and mat.node_tree:
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf is not None and "Base Color" in bsdf.inputs:
                    return _rgba_to_hex(bsdf.inputs["Base Color"].default_value)
            return _rgba_to_hex(mat.diffuse_color)
    return None


def _get_world_color(scene: bpy.types.Scene) -> str:
    world = scene.world
    if world is not None:
        if world.use_nodes and world.node_tree:
            bg = world.node_tree.nodes.get("Background")
            if bg is not None and "Color" in bg.inputs:
                return _rgba_to_hex(bg.inputs["Color"].default_value)
        return _rgba_to_hex(world.color)
    return "#2B1A12"


def _set_world_color(scene: bpy.types.Scene, hex_color: str) -> None:
    rgba = _hex_to_rgba(hex_color)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("MotiveWorld")
    world = scene.world
    world.color = (rgba[0], rgba[1], rgba[2])
    world.use_nodes = True
    if world.node_tree:
        bg = world.node_tree.nodes.get("Background")
        if bg is not None and "Color" in bg.inputs:
            bg.inputs["Color"].default_value = rgba


def _serialize_object(obj: bpy.types.Object) -> dict[str, Any]:
    rot_deg = [round(math.degrees(a), 3) for a in obj.rotation_euler]
    loc = [round(float(v), 4) for v in obj.location]
    scale = [round(float(v), 4) for v in obj.scale]
    data: dict[str, Any] = {
        "name": obj.name,
        "type": obj.type,
        "motive": _is_motive_object(obj),
        "location": loc,
        "rotation_deg": rot_deg,
        "scale": scale,
        "color": _get_object_color(obj),
        "selected": bool(obj.select_get()),
    }
    if obj.get("motive_kind"):
        data["kind"] = str(obj["motive_kind"])
    if obj.type == "LIGHT" and obj.data is not None:
        data["energy"] = round(float(obj.data.energy), 3)
    return data


def _handle_status() -> tuple[int, dict[str, Any]]:
    scene = bpy.context.scene
    filepath = bpy.data.filepath or "(unsaved)"
    return 200, {
        "blender": bpy.app.version_string.split(" ")[0],
        "file": os.path.basename(filepath) if filepath != "(unsaved)" else filepath,
        "scene": scene.name if scene else "Scene",
        "auth_required": True,
    }


def _handle_get_scene() -> tuple[int, dict[str, Any]]:
    scene = bpy.context.scene
    objects = [_serialize_object(obj) for obj in scene.objects]
    payload: dict[str, Any] = {
        "objects": objects,
        "world_color": _get_world_color(scene),
        "timeline": {
            "frame_current": int(scene.frame_current),
            "frame_start": int(scene.frame_start),
            "frame_end": int(scene.frame_end),
            "fps": int(scene.render.fps),
        },
    }
    if scene.camera is not None:
        cam = scene.camera
        payload["camera"] = {
            "name": cam.name,
            "location": [round(float(v), 4) for v in cam.location],
            "rotation_deg": [round(math.degrees(a), 3) for a in cam.rotation_euler],
        }
    return 200, payload


def _create_primitive(kind: str, name: str | None) -> bpy.types.Object:
    valid_kinds = {
        "cube": bpy.ops.mesh.primitive_cube_add,
        "sphere": bpy.ops.mesh.primitive_uv_sphere_add,
        "plane": bpy.ops.mesh.primitive_plane_add,
        "cylinder": bpy.ops.mesh.primitive_cylinder_add,
        "cone": bpy.ops.mesh.primitive_cone_add,
    }
    if kind not in valid_kinds:
        raise BridgeValidationError(f"Unsupported primitive kind: {kind}")
    valid_kinds[kind](location=(0.0, 0.0, 0.0))
    obj = bpy.context.active_object
    if obj is None:
        raise BridgeValidationError("Failed to create primitive object", status=500)
    if name:
        obj.name = name
    obj["motive"] = 1
    obj["motive_kind"] = kind
    return obj


def _apply_single_op(scene: bpy.types.Scene, op_dict: Any) -> dict[str, Any]:
    if not isinstance(op_dict, dict):
        raise BridgeValidationError("Each op must be an object")
    op_name = op_dict.get("op")
    if not isinstance(op_name, str) or len(op_name) > MAX_STR_LEN:
        raise BridgeValidationError("Missing or invalid 'op' field")

    if op_name == "add_primitive":
        if _motive_object_count() >= MAX_MOTIVE_OBJECTS:
            raise BridgeValidationError(f"Motive object limit ({MAX_MOTIVE_OBJECTS}) reached", status=400)
        kind = op_dict.get("kind")
        if not isinstance(kind, str):
            raise BridgeValidationError("'kind' is required for add_primitive")
        name = _validate_name(op_dict["name"]) if "name" in op_dict and op_dict["name"] is not None else None
        loc = _validate_vec3(op_dict["location"], "location") if "location" in op_dict else (0.0, 0.0, 0.0)
        rot = _validate_vec3(op_dict["rotation_deg"], "rotation_deg", min_val=-3600.0, max_val=3600.0) if "rotation_deg" in op_dict else (0.0, 0.0, 0.0)
        scale = _validate_vec3(op_dict["scale"], "scale", min_val=0.001, max_val=1000.0) if "scale" in op_dict else (1.0, 1.0, 1.0)
        color = _validate_color(op_dict["color"]) if "color" in op_dict and op_dict["color"] is not None else None

        obj = _create_primitive(kind, name)
        obj.location = loc
        obj.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
        obj.scale = scale
        if color:
            _set_object_color(obj, color)
        return {"op": op_name, "name": obj.name}

    if op_name == "set_transform":
        name = _validate_name(op_dict.get("name"))
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise BridgeValidationError(f"Object '{name}' not found", status=404)
        if not _is_motive_object(obj):
            raise BridgeValidationError(f"Object '{name}' is not owned by Motive (motive=1 required)", status=403)
        if "location" in op_dict and op_dict["location"] is not None:
            obj.location = _validate_vec3(op_dict["location"], "location")
        if "rotation_deg" in op_dict and op_dict["rotation_deg"] is not None:
            rot = _validate_vec3(op_dict["rotation_deg"], "rotation_deg", min_val=-3600.0, max_val=3600.0)
            obj.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
        if "scale" in op_dict and op_dict["scale"] is not None:
            obj.scale = _validate_vec3(op_dict["scale"], "scale", min_val=0.001, max_val=1000.0)
        return {"op": op_name, "name": obj.name}

    if op_name == "set_color":
        name = _validate_name(op_dict.get("name"))
        color = _validate_color(op_dict.get("color"))
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise BridgeValidationError(f"Object '{name}' not found", status=404)
        if not _is_motive_object(obj):
            raise BridgeValidationError(f"Object '{name}' is not owned by Motive (motive=1 required)", status=403)
        _set_object_color(obj, color)
        return {"op": op_name, "name": obj.name, "color": color}

    if op_name == "add_light":
        if _motive_object_count() >= MAX_MOTIVE_OBJECTS:
            raise BridgeValidationError(f"Motive object limit ({MAX_MOTIVE_OBJECTS}) reached", status=400)
        kind = op_dict.get("kind")
        if kind not in ("point", "sun", "area"):
            raise BridgeValidationError("'kind' must be point, sun, or area")
        loc = _validate_vec3(op_dict.get("location"), "location")
        energy = op_dict.get("energy")
        if not _is_finite_num(energy) or float(energy) < 0 or float(energy) > 1e6:
            raise BridgeValidationError("'energy' must be a finite number between 0 and 1e6")
        color = _validate_color(op_dict["color"]) if "color" in op_dict and op_dict["color"] is not None else "#FFFFFF"
        name = _validate_name(op_dict["name"]) if "name" in op_dict and op_dict["name"] is not None else f"MotiveLight_{kind.title()}"
        light_data = bpy.data.lights.new(name=name, type=kind.upper())
        light_data.energy = float(energy)
        rgba = _hex_to_rgba(color)
        light_data.color = (rgba[0], rgba[1], rgba[2])
        light_obj = bpy.data.objects.new(name=name, object_data=light_data)
        scene.collection.objects.link(light_obj)
        light_obj.location = loc
        if "rotation_deg" in op_dict and op_dict["rotation_deg"] is not None:
            rot = _validate_vec3(op_dict["rotation_deg"], "rotation_deg", min_val=-3600.0, max_val=3600.0)
            light_obj.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
        light_obj["motive"] = 1
        light_obj["motive_kind"] = kind
        return {"op": op_name, "name": light_obj.name}

    if op_name == "delete":
        name = _validate_name(op_dict.get("name"))
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise BridgeValidationError(f"Object '{name}' not found", status=404)
        if not _is_motive_object(obj):
            raise BridgeValidationError(f"Refusing to delete foreign object '{name}' (motive=1 required)", status=403)
        bpy.data.objects.remove(obj, do_unlink=True)
        return {"op": op_name, "name": name}

    if op_name == "select":
        names = op_dict.get("names")
        if not isinstance(names, list) or len(names) > MAX_MOTIVE_OBJECTS:
            raise BridgeValidationError("'names' must be a list of object names")
        validated = [_validate_name(n, "names[]") for n in names]
        for obj in scene.objects:
            obj.select_set(obj.name in validated)
        return {"op": op_name, "names": validated}

    if op_name == "set_world_color":
        color = _validate_color(op_dict.get("color"))
        _set_world_color(scene, color)
        return {"op": op_name, "color": color}

    if op_name == "set_camera":
        loc = _validate_vec3(op_dict.get("location"), "location")
        rot = _validate_vec3(op_dict.get("rotation_deg"), "rotation_deg", min_val=-3600.0, max_val=3600.0)
        cam = scene.camera
        if cam is None or not _is_motive_object(cam):
            # Never modify a user-owned camera; create or reuse MotiveCamera.
            existing_motive_cam = bpy.data.objects.get("MotiveCamera")
            if existing_motive_cam is not None and existing_motive_cam.type == "CAMERA" and _is_motive_object(existing_motive_cam):
                cam = existing_motive_cam
            else:
                if _motive_object_count() >= MAX_MOTIVE_OBJECTS:
                    raise BridgeValidationError(f"Motive object limit ({MAX_MOTIVE_OBJECTS}) reached", status=400)
                cam_data = bpy.data.cameras.new(name="MotiveCamera")
                cam = bpy.data.objects.new(name="MotiveCamera", object_data=cam_data)
                scene.collection.objects.link(cam)
                cam["motive"] = 1
            scene.camera = cam
        cam.location = loc
        cam.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
        return {"op": op_name, "name": cam.name}

    if op_name == "set_frame":
        frame = op_dict.get("frame")
        if not isinstance(frame, int) or isinstance(frame, bool) or frame < 1 or frame > 10000:
            raise BridgeValidationError("'frame' must be an integer between 1 and 10000")
        scene.frame_set(frame)
        return {"op": op_name, "frame": frame}

    if op_name == "set_frame_range":
        start = op_dict.get("start")
        end = op_dict.get("end")
        fps = op_dict.get("fps")
        if not isinstance(start, int) or isinstance(start, bool) or start < 1 or start > 10000:
            raise BridgeValidationError("'start' must be an integer between 1 and 10000")
        if not isinstance(end, int) or isinstance(end, bool) or end < start or end > 10000:
            raise BridgeValidationError("'end' must be an integer >= start and <= 10000")
        scene.frame_start = start
        scene.frame_end = end
        if fps is not None:
            if not isinstance(fps, int) or isinstance(fps, bool) or fps < 1 or fps > 120:
                raise BridgeValidationError("'fps' must be an integer between 1 and 120")
            scene.render.fps = fps
        return {"op": op_name, "start": start, "end": end, "fps": int(scene.render.fps)}

    if op_name == "set_keyframe":
        name = _validate_name(op_dict.get("name"))
        frame = op_dict.get("frame")
        if not isinstance(frame, int) or isinstance(frame, bool) or frame < 1 or frame > 10000:
            raise BridgeValidationError("'frame' must be an integer between 1 and 10000")
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise BridgeValidationError(f"Object '{name}' not found", status=404)
        if not _is_motive_object(obj):
            raise BridgeValidationError(f"Object '{name}' is not owned by Motive (motive=1 required)", status=403)
        scene.frame_set(frame)
        if "location" in op_dict and op_dict["location"] is not None:
            obj.location = _validate_vec3(op_dict["location"], "location")
            obj.keyframe_insert(data_path="location", frame=frame)
        if "rotation_deg" in op_dict and op_dict["rotation_deg"] is not None:
            rot = _validate_vec3(op_dict["rotation_deg"], "rotation_deg", min_val=-3600.0, max_val=3600.0)
            obj.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
            obj.keyframe_insert(data_path="rotation_euler", frame=frame)
        if "scale" in op_dict and op_dict["scale"] is not None:
            obj.scale = _validate_vec3(op_dict["scale"], "scale", min_val=0.001, max_val=1000.0)
            obj.keyframe_insert(data_path="scale", frame=frame)
        if "location" not in op_dict and "rotation_deg" not in op_dict and "scale" not in op_dict:
            obj.keyframe_insert(data_path="location", frame=frame)
            obj.keyframe_insert(data_path="rotation_euler", frame=frame)
            obj.keyframe_insert(data_path="scale", frame=frame)
        return {"op": op_name, "name": obj.name, "frame": frame}

    raise BridgeValidationError(f"Unknown op '{op_name}'")


def _handle_ops(body: Any) -> tuple[int, dict[str, Any]]:
    if not isinstance(body, dict) or not isinstance(body.get("ops"), list):
        return 400, {"error": "Request body must be {ops: [...]}"}
    ops = body["ops"]
    if len(ops) > MAX_OPS_PER_REQUEST:
        return 400, {"error": f"Too many ops ({len(ops)} > {MAX_OPS_PER_REQUEST})"}

    scene = bpy.context.scene
    applied: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    for idx, op_dict in enumerate(ops):
        try:
            res = _apply_single_op(scene, op_dict)
            applied.append(res)
        except BridgeValidationError as exc:
            errors.append({
                "index": idx,
                "op": op_dict.get("op") if isinstance(op_dict, dict) else None,
                "status": exc.status,
                "error": str(exc),
            })

    if applied:
        try:
            bpy.ops.ed.undo_push(message="Motive Bridge Ops")
        except Exception:
            pass

    if errors:
        # If any op failed with 403, surface 403 so callers see the permission rejection.
        top_status = 403 if any(e["status"] == 403 for e in errors) else int(errors[0]["status"])
        return top_status, {"ok": False, "applied": applied, "errors": errors}
    return 200, {"ok": True, "applied": applied, "errors": []}


def _resolve_eevee_engine() -> str:
    enum_items = bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys()
    if "BLENDER_EEVEE_NEXT" in enum_items:
        return "BLENDER_EEVEE_NEXT"
    if "BLENDER_EEVEE" in enum_items:
        return "BLENDER_EEVEE"
    return "BLENDER_WORKBENCH"


def _render_to_base64(width: int, height: int, samples: int, engine_choice: str) -> dict[str, Any]:
    scene = bpy.context.scene
    render = scene.render

    prev_engine = render.engine
    prev_res_x = render.resolution_x
    prev_res_y = render.resolution_y
    prev_res_pct = render.resolution_percentage
    prev_filepath = render.filepath
    prev_format = render.image_settings.file_format

    with tempfile.TemporaryDirectory() as tmpdir:
        out_path = os.path.join(tmpdir, "motive_render.png")
        try:
            render.engine = "BLENDER_WORKBENCH" if engine_choice == "WORKBENCH" else _resolve_eevee_engine()
            render.resolution_x = width
            render.resolution_y = height
            render.resolution_percentage = 100
            render.filepath = out_path
            render.image_settings.file_format = "PNG"
            if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
                scene.eevee.taa_render_samples = samples
            if scene.camera is None:
                cam_data = bpy.data.cameras.new(name="MotiveCamera")
                cam = bpy.data.objects.new(name="MotiveCamera", object_data=cam_data)
                scene.collection.objects.link(cam)
                cam["motive"] = 1
                cam.location = (5.0, -5.0, 4.0)
                cam.rotation_euler = Euler((math.radians(60.0), 0.0, math.radians(45.0)), "XYZ")
                scene.camera = cam

            bpy.ops.render.render(write_still=True)
            with open(out_path, "rb") as f:
                encoded = base64.b64encode(f.read()).decode("ascii")
        finally:
            render.engine = prev_engine
            render.resolution_x = prev_res_x
            render.resolution_y = prev_res_y
            render.resolution_percentage = prev_res_pct
            render.filepath = prev_filepath
            render.image_settings.file_format = prev_format

    return {"png_base64": encoded, "width": width, "height": height}


def _handle_render(body: Any) -> tuple[int, dict[str, Any]]:
    if body is None:
        body = {}
    if not isinstance(body, dict):
        return 400, {"error": "Request body must be a JSON object"}

    width = body.get("width", 960)
    height = body.get("height", 960)
    samples = body.get("samples", 32)
    engine = body.get("engine", "EEVEE")

    if not isinstance(width, int) or isinstance(width, bool) or width < 16 or width > 1920:
        return 400, {"error": "'width' must be an integer between 16 and 1920"}
    if not isinstance(height, int) or isinstance(height, bool) or height < 16 or height > 1920:
        return 400, {"error": "'height' must be an integer between 16 and 1920"}
    if not isinstance(samples, int) or isinstance(samples, bool) or samples < 1 or samples > 128:
        return 400, {"error": "'samples' must be an integer between 1 and 128"}
    if engine not in ("EEVEE", "WORKBENCH"):
        return 400, {"error": "'engine' must be 'EEVEE' or 'WORKBENCH'"}

    return 200, _render_to_base64(width, height, samples, engine)


def _handle_viewport() -> tuple[int, dict[str, Any]]:
    return 200, _render_to_base64(320, 320, 8, "WORKBENCH")


def _handle_snapshot() -> tuple[int, dict[str, Any]]:
    global _snapshot_data
    scene = bpy.context.scene
    motive_objs = [_serialize_object(obj) for obj in scene.objects if _is_motive_object(obj)]
    _snapshot_data = {
        "objects": motive_objs,
        "world_color": _get_world_color(scene),
    }
    return 200, {"ok": True, "count": len(motive_objs)}


def _handle_restore() -> tuple[int, dict[str, Any]]:
    if _snapshot_data is None:
        return 404, {"error": "No snapshot available to restore"}
    scene = bpy.context.scene

    for obj in list(scene.objects):
        if _is_motive_object(obj):
            bpy.data.objects.remove(obj, do_unlink=True)

    _set_world_color(scene, _snapshot_data["world_color"])

    restored = 0
    for item in _snapshot_data["objects"]:
        obj_type = item.get("type")
        name = item.get("name", "MotiveObject")
        loc = tuple(item.get("location", [0.0, 0.0, 0.0]))
        rot = tuple(item.get("rotation_deg", [0.0, 0.0, 0.0]))
        scale = tuple(item.get("scale", [1.0, 1.0, 1.0]))
        color = item.get("color")

        if obj_type == "LIGHT":
            kind = str(item.get("kind", "point")).upper()
            if kind not in ("POINT", "SUN", "AREA"):
                kind = "POINT"
            light_data = bpy.data.lights.new(name=name, type=kind)
            light_data.energy = float(item.get("energy", 100.0))
            if color:
                rgba = _hex_to_rgba(color)
                light_data.color = (rgba[0], rgba[1], rgba[2])
            obj = bpy.data.objects.new(name=name, object_data=light_data)
            scene.collection.objects.link(obj)
            obj["motive"] = 1
            obj["motive_kind"] = kind.lower()
        elif obj_type == "CAMERA":
            cam_data = bpy.data.cameras.new(name=name)
            obj = bpy.data.objects.new(name=name, object_data=cam_data)
            scene.collection.objects.link(obj)
            obj["motive"] = 1
            scene.camera = obj
        else:
            kind = str(item.get("kind", "cube"))
            if kind not in ("cube", "sphere", "plane", "cylinder", "cone"):
                kind = "cube"
            obj = _create_primitive(kind, name)
            if color:
                _set_object_color(obj, color)

        obj.location = loc
        obj.rotation_euler = Euler([math.radians(a) for a in rot], "XYZ")
        obj.scale = scale
        restored += 1

    return 200, {"ok": True, "restored": restored}


def _execute_job(method: str, path: str, body: Any) -> tuple[int, dict[str, Any]]:
    if method == "GET" and path == "/v1/status":
        return _handle_status()
    if method == "GET" and path == "/v1/scene":
        return _handle_get_scene()
    if method == "POST" and path == "/v1/ops":
        return _handle_ops(body)
    if method == "POST" and path == "/v1/render":
        return _handle_render(body)
    if method == "GET" and path == "/v1/viewport":
        return _handle_viewport()
    if method == "POST" and path == "/v1/snapshot":
        return _handle_snapshot()
    if method == "POST" and path == "/v1/restore":
        return _handle_restore()
    return 404, {"error": f"Unknown endpoint: {method} {path}"}


def process_pending_jobs() -> int:
    """Drain queued HTTP jobs on the main Blender thread. Also used in headless tests."""
    processed = 0
    while True:
        try:
            method, path, body, reply_q = _job_queue.get_nowait()
        except queue.Empty:
            break
        try:
            result = _execute_job(method, path, body)
        except Exception as exc:
            result = (500, {"error": str(exc)})
        reply_q.put(result)
        processed += 1
    return processed


def _timer_callback() -> float | None:
    if _server is None:
        return None
    process_pending_jobs()
    return 0.05


class _MotiveHandler(BaseHTTPRequestHandler):
    server_version = "MotiveBridge/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Never log tokens or request details.
        return

    def _send_cors_headers(self) -> None:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Motive-Token")
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self._send_security_headers()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _check_host_and_origin(self) -> bool:
        host = (self.headers.get("Host") or "").strip().lower()
        if host and host not in ALLOWED_HOSTS:
            self._send_json(403, {"error": "Disallowed Host header"})
            return False
        origin = (self.headers.get("Origin") or "").strip()
        if origin and origin not in ALLOWED_ORIGINS:
            self._send_json(403, {"error": "Disallowed Origin"})
            return False
        return True

    def _is_auth_rate_limited(self) -> bool:
        now = time.monotonic()
        with _auth_lock:
            _auth_failures[:] = [t for t in _auth_failures if now - t < AUTH_FAIL_WINDOW_SECONDS]
            return len(_auth_failures) >= AUTH_MAX_FAILURES

    def _record_auth_failure(self) -> None:
        now = time.monotonic()
        with _auth_lock:
            _auth_failures.append(now)

    def _check_auth(self, path: str) -> bool:
        if path == "/v1/status":
            return True
        provided = self.headers.get("X-Motive-Token", "")
        if not provided or not _bridge_token:
            return False
        return hmac.compare_digest(provided, _bridge_token)

    def _read_json_body(self) -> tuple[bool, Any]:
        te = (self.headers.get("Transfer-Encoding") or "").lower()
        if "chunked" in te:
            self._send_json(411, {"error": "Chunked transfer encoding is not supported"})
            return False, None
        length_hdr = self.headers.get("Content-Length")
        if not length_hdr:
            return True, None
        try:
            length = int(length_hdr)
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return False, None
        if length < 0:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return False, None
        if length > MAX_BODY_BYTES:
            self._send_json(413, {"error": "Request body exceeds 1 MB limit"})
            return False, None
        if length == 0:
            return True, None
        raw = self.rfile.read(length)
        try:
            return True, json.loads(raw.decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "Invalid JSON body"})
            return False, None

    def _dispatch(self, method: str) -> None:
        if not self._check_host_and_origin():
            return
        path = self.path.split("?", 1)[0]
        if path != "/v1/status" and self._is_auth_rate_limited():
            self._send_json(429, {"error": "Too many failed authentication attempts; wait 60s"})
            return
        if not self._check_auth(path):
            self._record_auth_failure()
            self._send_json(401, {"error": "Missing or invalid X-Motive-Token"})
            return
        ok, body = self._read_json_body() if method == "POST" else (True, None)
        if not ok:
            return
        reply_q: queue.Queue[tuple[int, dict[str, Any]]] = queue.Queue(maxsize=1)
        _job_queue.put((method, path, body, reply_q))
        try:
            status, payload = reply_q.get(timeout=JOB_TIMEOUT_SECONDS)
        except queue.Empty:
            self._send_json(504, {"error": "Blender main thread timed out"})
            return
        self._send_json(status, payload)

    def do_OPTIONS(self) -> None:
        if not self._check_host_and_origin():
            return
        self.send_response(204)
        self._send_cors_headers()
        self._send_security_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")


def start_bridge(token: str | None = None) -> str:
    """Start the localhost HTTP bridge and return the active token."""
    global _server, _server_thread, _bridge_token, _timer_registered
    if _server is not None:
        return _bridge_token
    _bridge_token = token or secrets.token_urlsafe(32)
    _server = ThreadingHTTPServer((HOST, PORT), _MotiveHandler)
    _server.daemon_threads = True
    _server_thread = threading.Thread(target=_server.serve_forever, daemon=True)
    _server_thread.start()
    if not _timer_registered and not bpy.app.timers.is_registered(_timer_callback):
        bpy.app.timers.register(_timer_callback, first_interval=0.05, persistent=True)
        _timer_registered = True
    return _bridge_token


def rotate_token() -> str:
    """Generate a new bridge token, invalidating the previous one."""
    global _bridge_token
    _bridge_token = secrets.token_urlsafe(32)
    with _auth_lock:
        _auth_failures.clear()
    return _bridge_token


def stop_bridge() -> None:
    """Stop the HTTP bridge and unregister the timer."""
    global _server, _server_thread, _bridge_token, _timer_registered
    if _timer_registered and bpy.app.timers.is_registered(_timer_callback):
        bpy.app.timers.unregister(_timer_callback)
    _timer_registered = False
    if _server is not None:
        _server.shutdown()
        _server.server_close()
        _server = None
    _server_thread = None
    _bridge_token = ""


class MOTIVE_OT_start_bridge(bpy.types.Operator):
    bl_idname = "motive.start_bridge"
    bl_label = "Start Bridge"
    bl_description = "Start the Motive localhost HTTP bridge on 127.0.0.1:8788"

    def execute(self, context: bpy.types.Context) -> set[str]:
        start_bridge()
        return {"FINISHED"}


class MOTIVE_OT_stop_bridge(bpy.types.Operator):
    bl_idname = "motive.stop_bridge"
    bl_label = "Stop Bridge"
    bl_description = "Stop the Motive localhost HTTP bridge"

    def execute(self, context: bpy.types.Context) -> set[str]:
        stop_bridge()
        return {"FINISHED"}


class MOTIVE_OT_copy_token(bpy.types.Operator):
    bl_idname = "motive.copy_token"
    bl_label = "Copy Token"
    bl_description = "Copy the Motive Bridge token to the clipboard"

    def execute(self, context: bpy.types.Context) -> set[str]:
        if _bridge_token:
            context.window_manager.clipboard = _bridge_token
        return {"FINISHED"}


class MOTIVE_OT_rotate_token(bpy.types.Operator):
    bl_idname = "motive.rotate_token"
    bl_label = "Rotate Token"
    bl_description = "Generate a fresh bridge token and invalidate the old one"

    def execute(self, context: bpy.types.Context) -> set[str]:
        if _server is not None:
            rotate_token()
        return {"FINISHED"}


class MOTIVE_PT_bridge_panel(bpy.types.Panel):
    bl_label = "Motive Bridge"
    bl_idname = "MOTIVE_PT_bridge_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Motive"

    def draw(self, context: bpy.types.Context) -> None:
        layout = self.layout
        running = _server is not None
        layout.label(text=f"Status: {'Running (8788)' if running else 'Stopped'}")
        if running:
            layout.operator("motive.stop_bridge", icon="PAUSE")
            box = layout.box()
            box.label(text="Token:")
            box.label(text=_bridge_token)
            row = box.row(align=True)
            row.operator("motive.copy_token", icon="COPYDOWN")
            row.operator("motive.rotate_token", icon="FILE_REFRESH")
        else:
            layout.operator("motive.start_bridge", icon="PLAY")


_CLASSES = (
    MOTIVE_OT_start_bridge,
    MOTIVE_OT_stop_bridge,
    MOTIVE_OT_copy_token,
    MOTIVE_OT_rotate_token,
    MOTIVE_PT_bridge_panel,
)


def register() -> None:
    for cls in _CLASSES:
        bpy.utils.register_class(cls)


def unregister() -> None:
    stop_bridge()
    for cls in reversed(_CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
