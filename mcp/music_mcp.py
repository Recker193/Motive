#!/usr/bin/env python3
"""Motive Music MCP Server — stdio JSON-RPC for patterns and playlists."""

from __future__ import annotations

import json
import os
import sys
from typing import Any

from music_core import (
    INSTRUMENTS,
    SCHEMA,
    SONG_SCHEMA,
    THEMES,
    chord_progression,
    compose_pattern,
    compose_theme,
    instruments,
    presets,
    save_composition,
    save_song,
    theme_list,
    validate_composition,
    validate_song,
)

SERVER_INFO = {"name": "motive-music", "version": "1.1.0"}
PROTOCOL_VERSION = "2024-11-05"
DEFAULT_OUT_DIR = os.environ.get("MOTIVE_MUSIC_OUT", "motive-out/music")


def _preset_schema(family: str) -> dict[str, Any]:
    return {
        "type": "string",
        "enum": [key for key, value in INSTRUMENTS.items() if value["family"] == family],
        "description": f"{family.capitalize()} synth patch from list_instruments",
    }


TOOLS = [
    {
        "name": "list_music_presets",
        "description": "List drum styles, scales, keys, themes, free instrument patches, schemas and grid size used by Motive's music layer.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "list_instruments",
        "description": "List the free CC0 WebAudio synth patches (id, family, oscillator, envelope, filter, description). No samples are involved.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "list_music_themes",
        "description": "List themed starter songs with their tempo, key, mode, drum style, instrument patches and sections.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "compose_pattern",
        "description": "Compose a playable four-track drum groove plus bass and lead, save it as motive.music.v1 JSON, and return the composition for the Music studio import.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "style": {
                    "type": "string",
                    "enum": ["four-on-floor", "breakbeat", "trap"],
                    "description": "Drum pattern style",
                },
                "key": {"type": "string", "description": "Root note, e.g. C, F#, A"},
                "mode": {
                    "type": "string",
                    "enum": ["minor", "major", "dorian", "phrygian"],
                },
                "bpm": {"type": "integer", "minimum": 40, "maximum": 240},
                "bars": {"type": "integer", "minimum": 1, "maximum": 8},
                "title": {"type": "string"},
                "bass_preset": _preset_schema("bass"),
                "lead_preset": _preset_schema("lead"),
                "theme": {
                    "type": "string",
                    "enum": sorted(THEMES),
                    "description": "Optional theme tag stored on the pattern",
                },
                "save": {"type": "boolean", "description": "Write the JSON to MOTIVE_MUSIC_OUT"},
            },
        },
    },
    {
        "name": "compose_theme",
        "description": "Generate a three-section motive.music.song.v1 playlist from a theme, with intro, groove and lift patterns sharing key, tempo and instrument patches.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "theme": {"type": "string", "enum": sorted(THEMES)},
                "save": {"type": "boolean", "description": "Write the playlist JSON to MOTIVE_MUSIC_OUT"},
            },
        },
    },
    {
        "name": "compose_chords",
        "description": "Return MIDI notes for a scale-degree chord progression, useful for writing a bass or lead line.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "key": {"type": "string"},
                "mode": {"type": "string", "enum": ["minor", "major", "dorian", "phrygian"]},
                "degrees": {
                    "type": "array",
                    "items": {"type": "integer"},
                    "description": "Scale degrees, e.g. [0, 5, 3, 4]",
                },
            },
        },
    },
    {
        "name": "save_music_composition",
        "description": "Validate and save a complete motive.music.v1 composition, for example after an agent edits a generated pattern.",
        "inputSchema": {
            "type": "object",
            "properties": {"composition": {"type": "object"}},
            "required": ["composition"],
        },
    },
    {
        "name": "save_music_playlist",
        "description": "Validate and save a complete motive.music.song.v1 playlist after an agent edits or reorders patterns.",
        "inputSchema": {
            "type": "object",
            "properties": {"song": {"type": "object"}},
            "required": ["song"],
        },
    },
]


def _call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "list_music_presets":
        return presets()

    if name == "list_instruments":
        return {
            "instruments": instruments(),
            "license": "Original oscillator/filter/envelope recipes; no sample files.",
            "schema": SCHEMA,
        }

    if name == "list_music_themes":
        return {"themes": theme_list(), "songSchema": SONG_SCHEMA}

    if name == "compose_pattern":
        composition = compose_pattern(
            style=str(args.get("style") or "four-on-floor"),
            key=str(args.get("key") or "C"),
            mode=str(args.get("mode") or "minor"),
            bpm=int(args.get("bpm") or 120),
            bars=int(args.get("bars") or 1),
            title=str(args.get("title") or "Motive beat"),
            bass_preset=str(args.get("bass_preset") or "warm"),
            lead_preset=str(args.get("lead_preset") or "saw"),
            theme=str(args["theme"]) if args.get("theme") else None,
        )
        saved_to = None
        if args.get("save", True):
            saved_to = save_composition(composition, DEFAULT_OUT_DIR)
        return {"composition": composition, "saved_to": saved_to, "schema": SCHEMA}

    if name == "compose_theme":
        song = compose_theme(str(args.get("theme") or "noir"))
        saved_to = None
        if args.get("save", True):
            saved_to = save_song(song, DEFAULT_OUT_DIR)
        return {"song": song, "saved_to": saved_to, "schema": SONG_SCHEMA}

    if name == "compose_chords":
        degrees = args.get("degrees")
        if not isinstance(degrees, list):
            degrees = None
        return chord_progression(
            key=str(args.get("key") or "C"),
            mode=str(args.get("mode") or "minor"),
            degrees=[int(value) for value in degrees] if degrees else None,
        )

    if name == "save_music_composition":
        composition = args.get("composition")
        validate_composition(composition)
        return {"saved_to": save_composition(composition, DEFAULT_OUT_DIR), "schema": SCHEMA}

    if name == "save_music_playlist":
        song = args.get("song")
        validate_song(song)
        return {"saved_to": save_song(song, DEFAULT_OUT_DIR), "schema": SONG_SCHEMA}

    raise ValueError(f"Unknown tool: {name}")


def _handle_request(req: dict[str, Any]) -> dict[str, Any] | None:
    req_id = req.get("id")
    method = req.get("method")
    params = req.get("params") or {}

    if method == "notifications/initialized":
        return None
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": SERVER_INFO,
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        try:
            payload = _call(name, args)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": json.dumps(payload, indent=2)}]},
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": str(exc)}], "isError": True},
            }

    if req_id is None:
        return None
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def main() -> int:
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        resp = _handle_request(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
