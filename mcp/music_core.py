#!/usr/bin/env python3
"""Shared Motive music composition layer.

The browser Music studio and the MCP server both speak `motive.music.v1` for
patterns and `motive.music.song.v1` for playlists. Keeping the generators here
means an agent and the UI cannot drift into two different ideas of a bar, a
step, a note or an instrument preset.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any

SCHEMA = "motive.music.v1"
SONG_SCHEMA = "motive.music.song.v1"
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

# Original oscillator/filter/envelope recipes, not sample files. CC0.
INSTRUMENTS: dict[str, dict[str, Any]] = {
    "sub": {
        "name": "Sub",
        "family": "bass",
        "oscillator": "sine",
        "attack": 0.01,
        "decay": 0.38,
        "sustain": 0.62,
        "release": 0.24,
        "cutoff": 280,
        "resonance": 0.7,
        "gain": 0.26,
        "description": "Deep sine sub for trap and warehouse low end.",
    },
    "warm": {
        "name": "Warm bass",
        "family": "bass",
        "oscillator": "triangle",
        "attack": 0.012,
        "decay": 0.3,
        "sustain": 0.55,
        "release": 0.2,
        "cutoff": 640,
        "resonance": 1.1,
        "gain": 0.22,
        "description": "Rounded triangle bass that survives phone speakers.",
    },
    "upright": {
        "name": "Upright",
        "family": "bass",
        "oscillator": "triangle",
        "attack": 0.008,
        "decay": 0.2,
        "sustain": 0.35,
        "release": 0.14,
        "cutoff": 920,
        "resonance": 2,
        "gain": 0.2,
        "description": "Short, woody pluck for noir and lo-fi sections.",
    },
    "acid": {
        "name": "Acid bass",
        "family": "bass",
        "oscillator": "sawtooth",
        "attack": 0.005,
        "decay": 0.24,
        "sustain": 0.25,
        "release": 0.12,
        "cutoff": 1150,
        "resonance": 9,
        "gain": 0.16,
        "description": "Resonant saw with a fast decay for arcade lines.",
    },
    "saw": {
        "name": "Saw lead",
        "family": "lead",
        "oscillator": "sawtooth",
        "attack": 0.01,
        "decay": 0.3,
        "sustain": 0.55,
        "release": 0.22,
        "cutoff": 2400,
        "resonance": 1.2,
        "gain": 0.075,
        "description": "Bright, forward saw for choruses and lifts.",
    },
    "glass": {
        "name": "Glass",
        "family": "lead",
        "oscillator": "sine",
        "attack": 0.006,
        "decay": 0.42,
        "sustain": 0.25,
        "release": 0.28,
        "cutoff": 5200,
        "resonance": 0.8,
        "gain": 0.08,
        "description": "Clean high sine with a long tail for smoky hooks.",
    },
    "pluck": {
        "name": "Pluck",
        "family": "lead",
        "oscillator": "triangle",
        "attack": 0.004,
        "decay": 0.16,
        "sustain": 0.05,
        "release": 0.12,
        "cutoff": 3200,
        "resonance": 1.5,
        "gain": 0.1,
        "description": "Short triangle pluck for sunny, lo-fi melodies.",
    },
    "square": {
        "name": "Square lead",
        "family": "lead",
        "oscillator": "square",
        "attack": 0.006,
        "decay": 0.22,
        "sustain": 0.35,
        "release": 0.16,
        "cutoff": 1800,
        "resonance": 2,
        "gain": 0.08,
        "description": "Hollow square wave for arcade and warehouse leads.",
    },
    "pad": {
        "name": "Soft pad",
        "family": "lead",
        "oscillator": "sawtooth",
        "attack": 0.18,
        "decay": 0.8,
        "sustain": 0.65,
        "release": 0.6,
        "cutoff": 1300,
        "resonance": 1,
        "gain": 0.05,
        "description": "Slow filtered swell for intros and outros.",
    },
    "bells": {
        "name": "Bells",
        "family": "lead",
        "oscillator": "sine",
        "attack": 0.004,
        "decay": 0.6,
        "sustain": 0.15,
        "release": 0.4,
        "cutoff": 6000,
        "resonance": 1,
        "gain": 0.06,
        "description": "High decaying bell tone for cinematic motifs.",
    },
}

THEMES: dict[str, dict[str, Any]] = {
    "noir": {
        "name": "Noir",
        "mood": "smoky, late-night, cinematic",
        "tempo": 84,
        "key": "A",
        "mode": "minor",
        "style": "trap",
        "bass": "upright",
        "lead": "glass",
        "progression": [0, 5, 3, 4],
        "sections": [
            {"name": "Intro", "bars": 2, "sparse": True},
            {"name": "Groove", "bars": 4},
            {"name": "Lift", "bars": 2, "lift": True},
        ],
    },
    "sunrise": {
        "name": "Sunrise",
        "mood": "open, optimistic, warm",
        "tempo": 104,
        "key": "C",
        "mode": "major",
        "style": "four-on-floor",
        "bass": "warm",
        "lead": "pluck",
        "progression": [0, 4, 5, 3],
        "sections": [
            {"name": "Intro", "bars": 2, "sparse": True},
            {"name": "Groove", "bars": 4},
            {"name": "Lift", "bars": 2, "lift": True},
        ],
    },
    "arcade": {
        "name": "Arcade",
        "mood": "playful, fast, pixel-bright",
        "tempo": 132,
        "key": "E",
        "mode": "minor",
        "style": "breakbeat",
        "bass": "acid",
        "lead": "square",
        "progression": [0, 5, 2, 4],
        "sections": [
            {"name": "Intro", "bars": 2, "sparse": True},
            {"name": "Groove", "bars": 4},
            {"name": "Lift", "bars": 2, "lift": True},
        ],
    },
    "warehouse": {
        "name": "Warehouse",
        "mood": "dark, driving, club",
        "tempo": 128,
        "key": "F#",
        "mode": "phrygian",
        "style": "four-on-floor",
        "bass": "sub",
        "lead": "saw",
        "progression": [0, 1, 5, 4],
        "sections": [
            {"name": "Intro", "bars": 2, "sparse": True},
            {"name": "Groove", "bars": 4},
            {"name": "Lift", "bars": 2, "lift": True},
        ],
    },
    "lofi": {
        "name": "Lo-fi",
        "mood": "soft, hazy, unhurried",
        "tempo": 76,
        "key": "D",
        "mode": "dorian",
        "style": "breakbeat",
        "bass": "upright",
        "lead": "pluck",
        "progression": [0, 5, 3, 2],
        "sections": [
            {"name": "Intro", "bars": 2, "sparse": True},
            {"name": "Groove", "bars": 4},
            {"name": "Lift", "bars": 2, "lift": True},
        ],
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


def _preset(preset_id: str, family: str) -> str:
    preset = INSTRUMENTS.get(preset_id)
    if preset is None or preset["family"] != family:
        return next(key for key, value in INSTRUMENTS.items() if value["family"] == family)
    return preset_id


def compose_pattern(
    style: str = "four-on-floor",
    key: str = "C",
    mode: str = "minor",
    bpm: int = 120,
    bars: int = 1,
    title: str = "Motive beat",
    bass_preset: str = "warm",
    lead_preset: str = "saw",
    theme: str | None = None,
    sparse: bool = False,
    lift: bool = False,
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

    degrees = (0, 5, 3, 4)
    bass_notes: list[int] = [-1] * total
    lead_notes: list[int] = [-1] * total
    offsets = ((0, 0), (8, 4)) if sparse else (
        (0, 0),
        (2, 2),
        (4, 4),
        (6, 2),
        (8, 5),
        (10, 4),
        (12, 2),
        (14, 0),
    )
    for bar in range(bars):
        base = bar * STEPS_PER_BAR
        root_degree = degrees[bar % len(degrees)]
        for step in (0, 8):
            bass_notes[base + step] = scale_midi(key, mode, root_degree, -1)
        for step in (4, 12):
            bass_notes[base + step] = scale_midi(key, mode, root_degree + 2, -1)
        for offset, degree in offsets:
            lead_notes[base + offset] = scale_midi(
                key,
                mode,
                root_degree + degree,
                1 if lift else 0,
            )

    tracks.append(
        {
            "id": "bass",
            "name": "Bass",
            "instrument": "bass",
            "preset": _preset(bass_preset, "bass"),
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
            "preset": _preset(lead_preset, "lead"),
            "steps": [0] * total,
            "notes": lead_notes,
            "volume": 0.5,
            "muted": False,
        }
    )

    composition: dict[str, Any] = {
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
    if theme:
        composition["theme"] = theme
    return composition


def compose_theme(theme_id: str = "noir") -> dict[str, Any]:
    """Build a three-section playlist from a theme's key, tempo and patches."""
    theme = THEMES.get(theme_id)
    if theme is None:
        raise ValueError(f"Unknown theme '{theme_id}'. Use one of {sorted(THEMES)}")
    patterns = [
        compose_pattern(
            style=theme["style"],
            key=theme["key"],
            mode=theme["mode"],
            bpm=theme["tempo"],
            bars=section["bars"],
            title=f"{theme['name']} · {section['name']}",
            bass_preset=theme["bass"],
            lead_preset=theme["lead"],
            theme=theme_id,
            sparse=bool(section.get("sparse")),
            lift=bool(section.get("lift")),
        )
        for section in theme["sections"]
    ]
    return {
        "schema": SONG_SCHEMA,
        "title": f"{theme['name']} set",
        "patterns": patterns,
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
        if track.get("preset") is not None and not isinstance(track["preset"], str):
            raise ValueError("Instrument presets must be strings")
        steps = track.get("steps")
        if not isinstance(steps, list) or len(steps) != total:
            raise ValueError("Each track's steps array must match bars * stepsPerBar")
    return value


def validate_song(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict) or value.get("schema") != SONG_SCHEMA:
        raise ValueError(f"Expected a {SONG_SCHEMA} playlist")
    patterns = value.get("patterns")
    if not isinstance(patterns, list) or not patterns:
        raise ValueError("Playlist needs at least one pattern")
    for pattern in patterns:
        validate_composition(pattern)
    return value


def _save_json(value: dict[str, Any], out_dir: str | None, suffix: str) -> str:
    directory = os.path.abspath(out_dir or os.environ.get("MOTIVE_MUSIC_OUT", "motive-out/music"))
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, f"{_slug(str(value.get('title', 'motive-beat')))}{suffix}.json")
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(value, handle, indent=2)
    return path


def save_composition(composition: dict[str, Any], out_dir: str | None = None) -> str:
    validate_composition(composition)
    return _save_json(composition, out_dir, "")


def save_song(song: dict[str, Any], out_dir: str | None = None) -> str:
    validate_song(song)
    return _save_json(song, out_dir, "-playlist")


def presets() -> dict[str, Any]:
    return {
        "styles": sorted(STYLES),
        "scales": sorted(SCALES),
        "keys": sorted(ROOTS),
        "drums": list(DRUMS),
        "stepsPerBar": STEPS_PER_BAR,
        "schema": SCHEMA,
        "songSchema": SONG_SCHEMA,
        "themes": [
            {
                "id": key,
                "name": value["name"],
                "mood": value["mood"],
                "tempo": value["tempo"],
                "key": value["key"],
                "mode": value["mode"],
                "style": value["style"],
                "bass": value["bass"],
                "lead": value["lead"],
            }
            for key, value in THEMES.items()
        ],
        "instruments": instruments(),
    }


def instruments() -> list[dict[str, Any]]:
    return [
        {
            "id": key,
            **value,
            "license": "Motive original · CC0",
        }
        for key, value in INSTRUMENTS.items()
    ]


def theme_list() -> list[dict[str, Any]]:
    return [
        {
            "id": key,
            "name": value["name"],
            "mood": value["mood"],
            "tempo": value["tempo"],
            "key": value["key"],
            "mode": value["mode"],
            "style": value["style"],
            "bass": value["bass"],
            "lead": value["lead"],
            "sections": value["sections"],
        }
        for key, value in THEMES.items()
    ]
