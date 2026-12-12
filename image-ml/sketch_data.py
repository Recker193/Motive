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


def good_foot(rng: np.random.Generator) -> list[np.ndarray]:
    """A foot with visible toes: from above, or from the side with the ankle.

    Quick, Draw! has few of these, and without them round toes look like fingers.
    Toes are short and lie along one slanted edge; fingers are long and spread.
    """
    toes = int(rng.integers(4, 6))
    widths = np.array([1.5, 1.05, 0.95, 0.88, 0.8])[:toes] * rng.uniform(0.9, 1.1, toes)
    edges = np.concatenate([[0], np.cumsum(widths)]) / widths.sum()
    length = rng.uniform(0.1, 0.28)
    bumps = []
    above = rng.random() < 0.5
    # The row of toes: from above it crosses the foot, from the side it runs along the tip.
    first, last = ((0.0, 0.0), (0.95, rng.uniform(0.15, 0.4))) if above else ((1.75, 0.95), (1.2, rng.uniform(0.45, 0.65)))
    first, last = np.array(first), np.array(last)
    along = (last - first) / np.hypot(*(last - first))
    outward = np.array([along[1], -along[0]])
    for a, b in zip(edges[:-1], edges[1:]):
        turn = np.linspace(0, np.pi, 9)
        middle, half = first + (last - first) * (a + b) / 2, (last - first) * (b - a) / 2
        bumps.append(middle - np.cos(turn)[:, None] * half + np.sin(turn)[:, None] * outward * length * rng.uniform(0.8, 1.15))
    tips = np.concatenate(bumps)
    if above:
        heel = rng.uniform(1.8, 2.5)
        turn = np.linspace(0, np.pi, 12)
        wide = rng.uniform(0.28, 0.4)
        end = np.stack([0.5 + wide * np.cos(turn), heel + wide * np.sin(turn)], 1)
        line = np.concatenate([tips, [[0.98, 0.8], [0.8, 1.3]], end, [[0.2 - rng.uniform(0, 0.1), 1.2], [0.0, 0.5], [0.0, 0.0]]])
        strokes = [line]
    else:
        leg = -rng.uniform(0.2, 0.9)
        line = np.concatenate([[[0.0, leg], [0.02, 0.3], [-0.12, 0.75], [0.0, 0.98], [0.8, 0.95 - rng.uniform(0, 0.1)]], tips, [[0.8, 0.35], [0.55, 0.1], [0.55, leg]]])
        strokes = [line]
    tilt = rng.normal(0, 0.3)
    spin = np.array([[np.cos(tilt), np.sin(tilt)], [-np.sin(tilt), np.cos(tilt)]])
    shape = np.array([rng.choice([-1, 1]) * rng.uniform(0.85, 1.2), 1.0])
    return [((s + rng.normal(0, 0.012, s.shape)) * shape @ spin * 100).astype(np.float32) for s in strokes]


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

    def _outline(self, canvas: np.ndarray, thickness: int) -> None:
        """Some sides of a wobbly four-sided shape."""
        rng = self.rng
        wide, high = rng.uniform(0.15, 0.45, 2)
        corners = np.array([[-wide, -high], [wide, -high], [wide, high], [-wide, high], [-wide, -high]]) + rng.normal(0, 0.05, (5, 2))
        corners = np.roll(corners[:4], int(rng.integers(4)), 0) if rng.random() < 0.6 else corners
        corners = corners[: int(rng.integers(2, len(corners) + 1))]
        tilt = rng.normal(0, 0.3)
        spin = np.array([[np.cos(tilt), np.sin(tilt)], [-np.sin(tilt), np.cos(tilt)]])
        line = [(corners @ spin * 100).astype(np.float32)]
        if rng.random() < 0.5:
            line = rounded(line)
        size = SIDE * rng.uniform(0.5, 0.95)
        draw(canvas, line, rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, thickness)

    def _body(self, canvas: np.ndarray, thickness: int) -> None:
        """A random window on a trunk and two legs, without arms or feet."""
        rng = self.rng
        chest, waist, ankle = rng.uniform(0.25, 0.45), rng.uniform(0.2, 0.45), rng.uniform(0.25, 0.5)
        belt, crotch, end = rng.uniform(0.7, 1.1), rng.uniform(0.9, 1.3), rng.uniform(1.8, 2.4)
        gap = rng.uniform(0.02, 0.15)
        lines = [[(-chest, 0), (-waist, belt), (-ankle, end)], [(chest, 0), (waist, belt), (ankle, end)]]
        lines += [[(0, crotch), (-gap, end)], [(0, crotch), (gap, end)]]
        if rng.random() < 0.6:
            lines.append([(-waist, belt), (waist, belt)])
        if rng.random() < 0.3:
            lines += [[(-ankle, end), (-gap, end)], [(gap, end), (ankle, end)]]
        zoom = SIDE / rng.uniform(0.7, 2.4)
        corner = np.array([rng.uniform(-0.6, 0.0), rng.uniform(-0.2, 1.5)])
        wobble = rng.uniform(0, 0.04)
        for line in lines:
            points = (np.array(line) + rng.normal(0, wobble, (len(line), 2)) - corner) * zoom
            cv2.polylines(canvas, [np.round(points * 16).astype(np.int32)], False, 255, thickness, cv2.LINE_AA, 4)

    def made_picture(self, strokes: list[np.ndarray]) -> np.ndarray:
        """A generated hand or foot, half of the time with lines of the body next to it."""
        rng, canvas = self.rng, np.zeros((SIDE, SIDE), dtype=np.uint8)
        size, thickness = SIDE * rng.uniform(0.72, 0.92), int(rng.integers(1, 3))
        draw(canvas, strokes, rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, thickness)
        if rng.random() < 0.5:
            self._clutter(canvas, thickness)
        return canvas

    def picture(self) -> tuple[np.ndarray, int]:
        rng = self.rng
        canvas = np.zeros((SIDE, SIDE), dtype=np.uint8)
        thickness = int(rng.integers(1, 3))
        label = OTHER if rng.random() < 0.3 else int(rng.integers(OTHER))
        if label != OTHER:
            size = SIDE * rng.uniform(0.6, 0.9)
            room = SIDE - size
            drawings = self.parts[label]
            strokes = drawings.get(int(rng.integers(len(drawings))))
            if rng.random() < 0.7:
                strokes = rounded(strokes)
            tilt, flip = rng.normal(0, 0.25), rng.choice([-1, 1])  # people draw both sides, and not quite upright
            spin = np.array([[np.cos(tilt), np.sin(tilt)], [-np.sin(tilt), np.cos(tilt)]])
            strokes = [(stroke * [flip, 1]) @ spin for stroke in strokes]
            draw(canvas, strokes, rng.uniform(0, room), rng.uniform(0, room), size, thickness)
            if rng.random() < 0.4:
                self._clutter(canvas, thickness)
            return canvas, label

        kind = rng.random()
        if kind < 0.35:  # plain outlines, or a window on a body with trousers
            (self._outline if rng.random() < 0.4 else self._body)(canvas, thickness)
            if rng.random() < 0.5:
                self._clutter(canvas, thickness)
        elif kind < 0.55:  # an object that is not a body part
            size = SIDE * rng.uniform(0.6, 0.9)
            draw(canvas, self._any(self.others), rng.uniform(0, SIDE - size), rng.uniform(0, SIDE - size), size, thickness)
        elif kind < 0.72:  # only a fragment of something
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
        """Pictures, labels, and which pictures are generated: as many hands as feet, a quarter in all."""
        each = count // 8
        real = count - 2 * each
        pictures, labels = zip(*(self.picture() for _ in range(real)))
        pictures += tuple(self.made_picture(good_hand(self.rng)) for _ in range(each))
        pictures += tuple(self.made_picture(good_foot(self.rng)) for _ in range(each))
        labels += (PARTS.index("hand"),) * each + (PARTS.index("foot"),) * each
        return np.stack(pictures)[:, None].astype(np.float32) / 255.0, np.array(labels, dtype=np.int64), np.arange(count) >= real


if __name__ == "__main__":
    for category in PARTS:
        download(category, PART_BYTES)
    for category in OTHERS:
        download(category, OTHER_BYTES)
    for category in LABELS[:-1] + OTHERS:
        print(category, len(Drawings(category, False)), "training drawings")
