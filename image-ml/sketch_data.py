"""Training drawings for Sketch OCR: Google Quick, Draw! strokes (CC BY 4.0).

Downloads only the start of each category file, keeps the strokes in compact
arrays and draws them on demand, so training fits in a small amount of memory.
Run once:  python sketch_data.py
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
import zlib
from pathlib import Path

import cv2
import numpy as np

URL = "https://storage.googleapis.com/quickdraw_dataset/full/simplified/{}.ndjson"
DATA_DIR = Path(__file__).resolve().parent / "data" / "quickdraw"

PARTS = ("hand", "foot", "arm", "face", "eye", "ear")
# Drawings that are not body parts, so the model can answer "nothing I know here".
OTHERS = ("flower", "house", "car", "star", "tree", "cat")
LABELS = PARTS + ("other",)
OTHER = len(PARTS)

SIDE = 64  # pictures the model sees are SIDE x SIDE
MAX_SHIFT = 0.06  # longest allowed move, as a fraction of the picture side
PART_BYTES = 12 * 1024 * 1024
OTHER_BYTES = 4 * 1024 * 1024


def download(name: str, limit: int) -> Path:
    """Fetch the first `limit` bytes of a category, resuming a partial file."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / f"{name}.part"
    for attempt in range(6):
        have = path.stat().st_size if path.exists() else 0
        if have >= limit:
            return path
        request = urllib.request.Request(URL.format(name), headers={"Range": f"bytes={have}-{limit - 1}"})
        try:
            with urllib.request.urlopen(request, timeout=60) as response, open(path, "ab") as handle:
                if response.status != 206:
                    raise RuntimeError("The server ignored the Range header.")
                while block := response.read(1 << 18):
                    handle.write(block)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            print(f"{name}: {error}, retrying")
            time.sleep(2 * (attempt + 1))
    raise SystemExit(f"Could not download {name}. Run this script again to resume.")


class Drawings:
    """Drawings of one category: all points in one array plus stroke and drawing offsets."""

    def __init__(self, name: str, validation: bool, limit: int = 12000):
        points, strokes, starts = [], [0], [0]
        total = 0
        with open(DATA_DIR / f"{name}.part", "rb") as handle:
            for line in handle:
                if not line.endswith(b"\n"):
                    break  # the range download cuts the last line
                row = json.loads(line)
                # Split by drawing id, so no drawing is in both sets.
                if not row["recognized"] or (zlib.crc32(row["key_id"].encode()) % 10 == 0) != validation:
                    continue
                for xs, ys in row["drawing"]:
                    points.append(np.array([xs, ys], dtype=np.uint8).T)
                    total += len(xs)
                    strokes.append(total)
                starts.append(len(strokes) - 1)
                if len(starts) > limit:
                    break
        self.points = np.concatenate(points)
        self.strokes = np.array(strokes)
        self.starts = np.array(starts)

    def __len__(self) -> int:
        return len(self.starts) - 1

    def get(self, index: int) -> list[np.ndarray]:
        first, last = self.starts[index], self.starts[index + 1]
        return [
            self.points[self.strokes[s] : self.strokes[s + 1]].astype(np.float32) for s in range(first, last)
        ]


def rounded(strokes: list[np.ndarray]) -> list[np.ndarray]:
    """Cut corners twice. The dataset has straight segments; real drawings are curved."""
    for _ in range(2):
        strokes = [
            np.concatenate([s[:1], np.stack([s[:-1] * 0.75 + s[1:] * 0.25, s[:-1] * 0.25 + s[1:] * 0.75], 1).reshape(-1, 2), s[-1:]])
            if len(s) > 2 else s
            for s in strokes
        ]
    return strokes


def good_hand(rng: np.random.Generator) -> list[np.ndarray]:
    """A well-proportioned open hand as one smooth outline, in a random pose and style.

    Quick, Draw! hands are too different from each other to show what a correct
    hand is, so the corrector learns from these.
    """
    palm, spread = rng.uniform(0.85, 1.1), rng.uniform(0.02, 0.16)
    width = palm / 4 * rng.uniform(0.62, 0.9)
    lengths = np.array([0.82, 0.97, 0.9, 0.68]) * rng.uniform(0.75, 1.15) + rng.normal(0, 0.03, 4)
    wrist, heel = palm * rng.uniform(0.28, 0.42), rng.uniform(0.95, 1.5)
    corners = [(-wrist, heel), (-palm * 0.42, heel * 0.55)]
    # Thumb: out from the side of the palm, round tip, back to the index finger.
    tilt, reach, thick = rng.uniform(0.5, 1.15), rng.uniform(0.55, 0.8), width * rng.uniform(0.9, 1.2)
    along = np.array([-np.sin(tilt), -np.cos(tilt)])
    across = np.array([-along[1], along[0]])
    root = np.array([-palm * 0.45, 0.42])
    tip = root + along * reach
    corners += [tuple(p) for p in (root - across * thick / 2 + along * 0.15, tip - across * thick / 2, tip + along * thick * 0.4,
                                   tip + across * thick / 2, root + across * thick / 2 + along * 0.22)]
    for index, length in enumerate(lengths):
        angle = (index - 1.4) * spread
        along = np.array([np.sin(angle), -np.cos(angle)])
        across = np.array([-along[1], along[0]])
        root = np.array([(index - 1.5) * palm / 4, 0.06 * (index - 1.2) ** 2 - 0.02])
        tip = root + along * length
        half = across * width / 2
        corners += [tuple(p) for p in (root - half, root - half + along * length * 0.5, tip - half * 0.9, tip + along * width * 0.45,
                                       tip + half * 0.9, root + half + along * length * 0.5, root + half)]
    corners += [(palm * 0.5, heel * 0.45), (wrist, heel)]
    points = np.array(corners)
    # Even spacing, then a short moving average rounds the corners.
    travelled = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))])
    places = np.linspace(0, travelled[-1], 260)
    line = np.stack([np.interp(places, travelled, points[:, axis]) for axis in (0, 1)], 1)
    size = int(rng.integers(5, 12))
    line = np.concatenate([np.repeat(line[:1], size, 0), line, np.repeat(line[-1:], size, 0)])
    line = np.stack([np.convolve(line[:, axis], np.ones(2 * size + 1) / (2 * size + 1), "valid") for axis in (0, 1)], 1)
    line[:, 0] *= rng.choice([-1, 1]) * rng.uniform(0.85, 1.15)
    turn = rng.normal(0, 0.5) if rng.random() < 0.7 else rng.uniform(-np.pi, np.pi)
    line = line @ np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]])
    return [(line * 100).astype(np.float32)]


def draw(canvas: np.ndarray, strokes: list[np.ndarray], x: float, y: float, size: float, thickness: int) -> None:
    """Draw strokes so that their longest side is `size` pixels, top-left at (x, y)."""
    everything = np.concatenate(strokes)
    low = everything.min(0)
    scale = size / max(1.0, float((everything.max(0) - low).max()))
    lines = [np.round(((s - low) * scale + (x, y)) * 16).astype(np.int32) for s in strokes]
    cv2.polylines(canvas, lines, False, 255, thickness, cv2.LINE_AA, 4)


class Sampler:
    """Makes random training pictures: ink = 1, paper = 0."""

    def __init__(self, validation: bool, seed: int):
        self.rng = np.random.default_rng(seed)
        limit = 1000 if validation else 12000
        self.parts = [Drawings(name, validation, limit) for name in PARTS]
        self.others = [Drawings(name, validation, limit // 4) for name in OTHERS]

    def _any(self, pool: list[Drawings]) -> list[np.ndarray]:
        drawings = pool[self.rng.integers(len(pool))]
        return drawings.get(int(self.rng.integers(len(drawings))))

    def _clutter(self, canvas: np.ndarray, thickness: int) -> None:
        """Lines that enter from the border, like the arm above a hand."""
        for _ in range(self.rng.integers(1, 4)):
            side = self.rng.integers(4)
            along, inward = self.rng.uniform(0, SIDE), self.rng.uniform(0.06, 0.27) * SIDE
            start = {0: (along, 0), 1: (along, SIDE), 2: (0, along), 3: (SIDE, along)}[int(side)]
            delta = {0: (0, inward), 1: (0, -inward), 2: (inward, 0), 3: (-inward, 0)}[int(side)]
            end = (start[0] + delta[0] + self.rng.normal(0, 6), start[1] + delta[1] + self.rng.normal(0, 6))
            line = np.round(np.array([start, end]) * 16).astype(np.int32)
            cv2.polylines(canvas, [line], False, 255, thickness, cv2.LINE_AA, 4)

    def hand_picture(self) -> np.ndarray:
        """A correct hand, half of the time with lines of the arm or body next to it."""
        rng, canvas = self.rng, np.zeros((SIDE, SIDE), dtype=np.uint8)
        size, thickness = SIDE * rng.uniform(0.72, 0.92), int(rng.integers(1, 3))
        draw(canvas, good_hand(rng), rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, thickness)
        if rng.random() < 0.5:
            self._clutter(canvas, thickness)
        return canvas

    def picture(self) -> tuple[np.ndarray, int]:
        rng = self.rng
        canvas = np.zeros((SIDE, SIDE), dtype=np.uint8)
        thickness = int(rng.integers(1, 3))
        label = int(rng.integers(len(LABELS)))
        if label != OTHER:
            size = SIDE * rng.uniform(0.6, 0.9)
            room = SIDE - size
            drawings = self.parts[label]
            strokes = drawings.get(int(rng.integers(len(drawings))))
            if rng.random() < 0.7:
                strokes = rounded(strokes)
            draw(canvas, strokes, rng.uniform(0, room), rng.uniform(0, room), size, thickness)
            if rng.random() < 0.4:
                self._clutter(canvas, thickness)
            return canvas, label

        kind = rng.random()
        if kind < 0.4:  # an object that is not a body part
            size = SIDE * rng.uniform(0.6, 0.9)
            draw(canvas, self._any(self.others), rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, thickness)
        elif kind < 0.65:  # only a fragment of something
            size = SIDE * rng.uniform(2.2, 3.5)
            draw(canvas, self._any(self.parts), -rng.uniform(0.2, 0.6) * size, -rng.uniform(0.2, 0.6) * size, size, thickness)
        elif kind < 0.95:  # several small drawings: a whole character, not one part
            for _ in range(rng.integers(2, 5)):
                size = SIDE * rng.uniform(0.2, 0.42)
                draw(canvas, self._any(self.parts), rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, min(thickness, 2))
            self._clutter(canvas, min(thickness, 2))
        else:
            self._clutter(canvas, thickness)
        return canvas, OTHER

    def batch(self, count: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Pictures, labels, and which pictures are generated hands (the second half)."""
        half = count // 2
        pictures, labels = zip(*(self.picture() for _ in range(half)))
        pictures += tuple(self.hand_picture() for _ in range(count - half))
        labels += (PARTS.index("hand"),) * (count - half)
        return np.stack(pictures)[:, None].astype(np.float32) / 255.0, np.array(labels, dtype=np.int64), np.arange(count) >= half


if __name__ == "__main__":
    for category in PARTS:
        download(category, PART_BYTES)
    for category in OTHERS:
        download(category, OTHER_BYTES)
    for category in LABELS[:-1] + OTHERS:
        print(category, len(Drawings(category, False)), "training drawings")
