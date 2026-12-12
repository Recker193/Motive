#!/usr/bin/env python3
"""Shared Motive music composition layer.

The browser Music studio and the MCP server both speak `motive.music.v1`.
Keeping the generators here means an agent and the UI cannot drift into two
different ideas of a bar, a step or a note.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

SCHEMA = "motive.music.v1"
STEPS_PER_BAR = 16

SCALES: dict[str, list[int]] = {
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "major": [0, 2, 4, 5, 7, 9, 11],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
    "phrygian": [0, 1, 3, 5, 7, 8, 10],
}

ROOTS: dict[str, int] = {
    "C": 60,
    "C#": 61,
    "D": 62,
    "D#": 63,
    "E": 64,
    "F": 65,
    "F#": 66,
    "G": 67,
    "G#": 68,
    "A": 69,
    "A#": 70,
    "B": 71,
}

DRUMS = ("kick", "snare", "hat", "clap")

# One bar, sixteen sixteenth-note steps. The browser uses the same grid.
STYLES: dict[str, dict[str, list[int]]] = {
    "four-on-floor": {
        "kick": [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
        "snare": [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        "hat": [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
        "clap": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    },
    "breakbeat": {
        "kick": [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0],
        "snare": [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
        "hat": [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0],
        "clap": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    },
    "trap": {
        "kick": [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        "snare": [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        "hat": [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
        "clap": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    },
}


def _slug(value: str) -> str:
    return re.sub(r"[^a-z0-9-]+", "-", value.lower()).strip("-") or "motive-beat"


def _repeat(bar: list[int], bars: int) -> list[int]:
    return [value for _ in range(bars) for value in bar]


def scale_midi(root: str, mode: str, degree: int, octave: int = 0) -> int:
    """Scale degree -> MIDI note, degrees may exceed one octave."""
    intervals = SCALES.get(mode, SCALES["minor"])
    base = ROOTS.get(root, 60)
    octave_shift, index = divmod(degree, len(intervals))
    return base + intervals[index] + (octave_shift + octave) * 12


def compose_pattern(
    style: str = "four-on-floor",
    key: str = "C",
    mode: str = "minor",
    bpm: int = 120,
    bars: int = 1,
    title: str = "Motive beat",
) -> dict[str, Any]:
    """A playable composition: four drums plus bass and lead rows."""
    if style not in STYLES:
        raise ValueError(f"Unknown style '{style}'. Use one of {sorted(STYLES)}")
    if mode not in SCALES:
        raise ValueError(f"Unknown mode '{mode}'. Use one of {sorted(SCALES)}")
    if key not in ROOTS:
        raise ValueError(f"Unknown key '{key}'. Use one of {sorted(ROOTS)}")
    bars = max(1, min(8, int(bars)))
    bpm = max(40, min(240, int(bpm)))
    total = bars * STEPS_PER_BAR

    tracks: list[dict[str, Any]] = []
    for drum in DRUMS:
        tracks.append(
            {
                "id": drum,
                "name": drum.capitalize(),
                "instrument": drum,
                "steps": _repeat(STYLES[style][drum], bars),
                "volume": 0.9 if drum != "hat" else 0.55,
                "muted": False,
            }
        )

    # A simple four-chord loop. Melody uses the same scale as the bass.
    degrees = (0, 5, 3, 4)
    bass_notes: list[int] = [-1] * total
    lead_notes: list[int] = [-1] * total
    for bar in range(bars):
        base = bar * STEPS_PER_BAR
        root_degree = degrees[bar % len(degrees)]
        for step in (0, 8):
            bass_notes[base + step] = scale_midi(key, mode, root_degree, -1)
        for step in (4, 12):
            bass_notes[base + step] = scale_midi(key, mode, root_degree + 2, -1)
        for offset, degree in ((0, 0), (2, 2), (4, 4), (6, 2), (8, 5), (10, 4), (12, 2), (14, 0)):
            lead_notes[base + offset] = scale_midi(key, mode, root_degree + degree, 0)

    tracks.append(
        {
            "id": "bass",
            "name": "Bass",
            "instrument": "bass",
            "steps": [0] * total,
            "notes": bass_notes,
            "volume": 0.75,
            "muted": False,
        }
    )
    tracks.append(
        {
            "id": "lead",
            "name": "Lead",
            "instrument": "lead",
            "steps": [0] * total,
            "notes": lead_notes,
            "volume": 0.5,
            "muted": False,
        }
    )

    return {
        "schema": SCHEMA,
        "title": title,
        "tempo": bpm,
        "bars": bars,
        "stepsPerBar": STEPS_PER_BAR,
        "key": key,
        "mode": mode,
        "tracks": tracks,
        "source": {"kind": "mcp", "style": style},
    }


def chord_progression(
    key: str = "C",
    mode: str = "minor",
    degrees: list[int] | None = None,
) -> dict[str, Any]:
    """Return the MIDI notes and names for a scale-degree progression."""
    if mode not in SCALES:
        raise ValueError(f"Unknown mode '{mode}'")
    if key not in ROOTS:
        raise ValueError(f"Unknown key '{key}'")
    progression = degrees or [0, 5, 3, 4]
    chords = []
    for degree in progression:
        notes = [
            scale_midi(key, mode, degree, 0),
            scale_midi(key, mode, degree + 2, 0),
            scale_midi(key, mode, degree + 4, 0),
        ]
        chords.append({"degree": degree, "notes": notes})
    return {"key": key, "mode": mode, "chords": chords}


def validate_composition(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict) or value.get("schema") != SCHEMA:
        raise ValueError(f"Expected a {SCHEMA} composition")
    tracks = value.get("tracks")
    if not isinstance(tracks, list) or not tracks:
        raise ValueError("Composition needs at least one track")
    total = int(value.get("bars", 1)) * int(value.get("stepsPerBar", STEPS_PER_BAR))
    for track in tracks:
        if not isinstance(track, dict) or track.get("instrument") not in (*DRUMS, "bass", "lead"):
            raise ValueError("Each track needs a known instrument")
        steps = track.get("steps")
        if not isinstance(steps, list) or len(steps) != total:
            raise ValueError("Each track's steps array must match bars * stepsPerBar")
    return value


def save_composition(composition: dict[str, Any], out_dir: str | None = None) -> str:
    validate_composition(composition)
    directory = os.path.abspath(out_dir or os.environ.get("MOTIVE_MUSIC_OUT", "motive-out/music"))
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, f"{_slug(str(composition.get('title', 'motive-beat')))}.json")
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(composition, handle, indent=2)
    return path


def presets() -> dict[str, Any]:
    return {
        "styles": sorted(STYLES),
        "scales": sorted(SCALES),
        "keys": sorted(ROOTS),
        "drums": list(DRUMS),
        "stepsPerBar": STEPS_PER_BAR,
        "schema": SCHEMA,
    }
