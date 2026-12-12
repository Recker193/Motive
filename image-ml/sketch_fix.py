"""Sketch OCR at runtime: read the parts of a drawing and subtly correct one.

Reading uses a neural network trained by us (models/sketch_reader.onnx, made by
train_sketch.py). Correcting works on hands: the drawing is compared with 2000
generated, well-proportioned hands, and its lines are moved a little towards the
closest one. Nothing is painted, so the artist's lines, colours and transparency
stay. The network then reads the result again and can refuse it.
"""

from __future__ import annotations

import math
import threading
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from sketch_data import LABELS, MAX_SHIFT, OTHER, PARTS, SIDE, good_hand

MODEL_FILE = Path(__file__).resolve().parent / "models" / "sketch_reader.onnx"
MARGIN = 0.1
MIN_BOX = 24
READ_CONFIDENCE = 0.6
INK = 0.35
GRID = 128  # working size for matching hands
MAX_MISFIT = 0.08

_session = None
_lock = threading.Lock()


class ModelMissing(RuntimeError):
    def __init__(self):
        super().__init__("Model sketch_reader.onnx is missing. Run: python train_sketch.py")


def _run(pictures: np.ndarray) -> np.ndarray:
    """(n, SIDE, SIDE) ink -> probabilities (n, labels)."""
    global _session
    with _lock:
        if _session is None:
            if not MODEL_FILE.exists():
                raise ModelMissing()
            import onnxruntime as ort

            options = ort.SessionOptions()
            options.intra_op_num_threads = 4
            _session = ort.InferenceSession(str(MODEL_FILE), options, providers=["CPUExecutionProvider"])
    scores = _session.run(None, {"ink": pictures[:, None].astype(np.float32)})[0]
    scores = np.exp(scores - scores.max(1, keepdims=True))
    return scores / scores.sum(1, keepdims=True)


def _check(rgba: np.ndarray) -> None:
    if not isinstance(rgba, np.ndarray) or rgba.dtype != np.uint8 or rgba.ndim != 3 or rgba.shape[2] != 4:
        raise ValueError("The drawing must be a uint8 RGBA array.")


def ink_map(rgba: np.ndarray) -> np.ndarray:
    """Lines as 0..1 on any paper: darker than their surroundings, or light on transparent."""
    alpha = rgba[..., 3:].astype(np.float32) / 255
    colour = rgba[..., :3].astype(np.float32) * alpha
    width = max(9, max(rgba.shape[:2]) // 25) | 1
    kernel = np.ones((width, width), np.uint8)
    on_white = cv2.cvtColor(colour + 255 * (1 - alpha), cv2.COLOR_RGB2GRAY)
    lines = cv2.morphologyEx(on_white, cv2.MORPH_BLACKHAT, kernel)
    if lines.max() < 40:
        lines = cv2.morphologyEx(cv2.cvtColor(colour, cv2.COLOR_RGB2GRAY), cv2.MORPH_TOPHAT, kernel)
    strongest = lines.max()
    return np.clip(lines / (0.7 * strongest), 0, 1) if strongest >= 40 else np.zeros_like(lines)


def _square(box: tuple[float, float, float, float]) -> tuple[int, int, int]:
    """Square view around a box with a margin: left, top, side."""
    x, y, width, height = box
    side = math.ceil(max(width, height) * (1 + 2 * MARGIN))
    return round(x + width / 2 - side / 2), round(y + height / 2 - side / 2), side


def _crop(image: np.ndarray, left: int, top: int, side: int) -> np.ndarray:
    """Cut a square that may reach outside the image; outside is empty."""
    result = np.zeros((side, side) + image.shape[2:], image.dtype)
    height, width = image.shape[:2]
    x0, y0, x1, y1 = max(left, 0), max(top, 0), min(left + side, width), min(top + side, height)
    if x1 > x0 and y1 > y0:
        result[y0 - top : y1 - top, x0 - left : x1 - left] = image[y0:y1, x0:x1]
    return result


def _picture(ink: np.ndarray, box: tuple[float, float, float, float]) -> np.ndarray:
    """What the model sees: the box as a SIDE x SIDE ink picture."""
    view = _crop(ink, *_square(box))
    way = cv2.INTER_AREA if view.shape[0] > SIDE else cv2.INTER_LINEAR
    small = cv2.resize(view, (SIDE, SIDE), interpolation=way)
    # Thin lines turn grey when a large view is made small; bring them back to full ink.
    return np.clip(small / max(0.2, float(np.percentile(small, 99))), 0, 1)


def _overlap(a: list[int], b: list[int]) -> float:
    """Shared area compared with the smaller box."""
    wide = min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0])
    high = min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    return max(wide, 0) * max(high, 0) / min(a[2] * a[3], b[2] * b[3])


def _candidates(ink: np.ndarray) -> list[list[int]]:
    """Boxes worth reading: separate shapes plus windows over the whole drawing."""
    solid = (ink > INK).astype(np.uint8)
    ys, xs = np.nonzero(solid)
    if len(xs) < 20:
        return []
    left, top, right, bottom = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    longest = int(max(right - left, bottom - top))
    boxes = [[left, top, right - left, bottom - top]]

    gap = max(3, longest // 60)
    _, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(solid, np.ones((gap, gap), np.uint8)))
    boxes += [row[:4].tolist() for row in stats[1:]]

    for part in (0.5, 0.33, 0.22):
        size = int(longest * part)
        step = max(1, size // 3)
        for y in range(int(top), max(int(top) + 1, int(bottom) - size // 2), step):
            for x in range(int(left), max(int(left) + 1, int(right) - size // 2), step):
                inside = np.nonzero(solid[y : y + size, x : x + size])
                if len(inside[0]) < 20:
                    continue
                x0, y0 = inside[1].min(), inside[0].min()
                boxes.append([x + x0, y + y0, inside[1].max() - x0 + 1, inside[0].max() - y0 + 1])
    big_enough = max(MIN_BOX, longest * 0.06)
    unique = {tuple(int(v) for v in box) for box in boxes if max(box[2], box[3]) >= big_enough}
    return [list(box) for box in sorted(unique)]


def read(rgba: np.ndarray) -> list[dict]:
    """Name the body parts in a drawing, best first."""
    _check(rgba)
    # Reading does not need full size; boxes are scaled back at the end.
    scale = min(1.0, 900 / max(rgba.shape[:2]))
    small = cv2.resize(rgba, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else rgba
    ink = ink_map(small)
    boxes = _candidates(ink)
    if not boxes:
        return []
    chances = np.concatenate(
        [_run(np.stack([_picture(ink, box) for box in boxes[i : i + 32]])) for i in range(0, len(boxes), 32)]
    )
    found: list[dict] = []
    for index in np.argsort(-chances[:, :OTHER].max(1)):
        label, confidence = int(chances[index].argmax()), float(chances[index].max())
        if label == OTHER or confidence < READ_CONFIDENCE:
            continue
        if all(_overlap(boxes[index], other["box"]) < 0.3 for other in found):
            found.append({"part": LABELS[label], "box": boxes[index], "confidence": round(confidence, 4)})
        if len(found) == 8:
            break
    height, width = rgba.shape[:2]
    for item in found:
        x, y, w, h = (int(v / scale) for v in item["box"])
        item["box"] = [x, y, min(w, width - x), min(h, height - y)]
    return found


@lru_cache(maxsize=1)
def _good_hands() -> np.ndarray:
    """(2000, 130, 2) outlines of correct hands, centred, longest side 1."""
    rng, hands = np.random.default_rng(11), []
    for _ in range(2000):
        points = good_hand(rng)[0]
        points = points[np.linspace(0, len(points) - 1, 130).astype(int)]
        low, high = points.min(0), points.max(0)
        hands.append((points - (low + high) / 2) / (high - low).max())
    return np.stack(hands)


def _nearest(points: np.ndarray, others: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    distance = ((points[:, None] - others[None]) ** 2).sum(2)
    index = distance.argmin(1)
    return index, np.sqrt(distance[np.arange(len(points)), index])


def _closest_hand(ink: np.ndarray) -> tuple[np.ndarray, np.ndarray, float]:
    """The good hand that fits a square view best: its outline, the drawn points, the misfit."""
    side = ink.shape[0]
    ys, xs = np.nonzero(ink > INK)
    pick = np.random.default_rng(0).permutation(len(xs))[:300]
    drawn = np.stack([xs[pick], ys[pick]], 1) / side
    low, high = np.percentile(drawn, 1, 0), np.percentile(drawn, 99, 0)
    paper = np.ones((GRID, GRID), np.uint8)
    cells = np.clip((drawn * GRID).astype(int), 0, GRID - 1)
    paper[cells[:, 1], cells[:, 0]] = 0
    far = np.minimum(cv2.distanceTransform(paper, cv2.DIST_L2, 5) / GRID, 0.1)

    hands = _good_hands() * (high - low).max() + (low + high) / 2
    cells = np.clip((hands * GRID).astype(int), 0, GRID - 1)
    best, misfit = hands[0], np.inf
    for index in np.argsort(far[cells[..., 1], cells[..., 0]].mean(1))[:12]:
        hand = hands[index]
        for _ in range(8):  # move, turn and stretch the good hand onto the drawing
            to_drawn, a = _nearest(hand, drawn)
            to_hand, b = _nearest(drawn, hand)
            near_a, near_b = a < max(0.03, np.median(a) * 2.5), b < max(0.03, np.median(b) * 2)
            source = np.concatenate([hand[near_a], hand[to_hand[near_b]]])
            target = np.concatenate([drawn[to_drawn[near_a]], drawn[near_b]])
            fit = np.linalg.lstsq(np.c_[source, np.ones(len(source))], target, rcond=None)[0]
            hand = np.c_[hand, np.ones(len(hand))] @ fit
        score = sum(np.minimum(_nearest(*pair)[1], 0.1).mean() for pair in ((hand, drawn), (drawn, hand)))
        if score < misfit:
            best, misfit = hand, score
    return best, drawn, float(misfit)


def _hand_field(ink: np.ndarray) -> np.ndarray | None:
    """Field (fraction of the view) that moves the drawn lines towards the closest good hand."""
    if (ink > INK).sum() < 60:
        return None
    hand, drawn, misfit = _closest_hand(ink)
    if misfit > MAX_MISFIT:
        return None
    steps = np.linspace(0, len(hand) - 1, 900)
    outline = np.stack([np.interp(steps, np.arange(len(hand)), hand[:, axis]) for axis in (0, 1)], 1)
    index, distance = _nearest(drawn, outline)
    goal = outline[index]
    weight = (1 - np.clip(distance / 0.06, 0, 1) ** 2) ** 2  # lines far from the hand, like the arm, stay
    cells = np.clip((goal * GRID).astype(int), 0, GRID - 1)
    pull, total = np.zeros((GRID, GRID, 2), np.float32), np.zeros((GRID, GRID), np.float32)
    np.add.at(pull, (cells[:, 1], cells[:, 0]), (drawn - goal) * weight[:, None])
    np.add.at(total, (cells[:, 1], cells[:, 0]), weight)
    blur = 0.035 * GRID
    return cv2.GaussianBlur(pull, (0, 0), blur) / (cv2.GaussianBlur(total, (0, 0), blur) + 1e-3)[..., None]


def _edge_fade(width: int, height: int) -> np.ndarray:
    """1 in the middle of the box, 0 on its border, so lines stay joined."""
    def ramp(size: int) -> np.ndarray:
        distance = np.minimum(np.arange(size), np.arange(size)[::-1]) / max(1.0, size * 0.12)
        near = np.clip(distance, 0, 1)
        return near * near * (3 - 2 * near)

    return np.outer(ramp(height), ramp(width)).astype(np.float32)


def _folds(field: np.ndarray) -> bool:
    """True when the moved picture would overlap itself."""
    dy, dx = np.gradient(field, axis=(0, 1))
    return bool(((1 + dx[..., 0]) * (1 + dy[..., 1]) - dx[..., 1] * dy[..., 0]).min() <= 0)


def _move(rgba: np.ndarray, field: np.ndarray) -> np.ndarray:
    """Move pixels along a field in pixels. Premultiplied, so edges get no dark halo."""
    height, width = rgba.shape[:2]
    x, y = np.meshgrid(np.arange(width, dtype=np.float32), np.arange(height, dtype=np.float32))
    alpha = rgba[..., 3:].astype(np.float32)
    source = np.concatenate([rgba[..., :3] * (alpha / 255), alpha], 2)
    moved = cv2.remap(source, x + field[..., 0], y + field[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # Divide by alpha before it is clipped: cubic sampling overshoots both in the same ratio.
    alpha = moved[..., 3:]
    colour = np.where(alpha > 0.5, moved[..., :3] * 255 / np.maximum(alpha, 0.5), 0)
    result = np.round(np.clip(np.concatenate([colour, alpha], 2), 0, 255)).astype(np.uint8)
    still = np.hypot(field[..., 0], field[..., 1]) < 0.05
    result[still] = rgba[still]
    return result


def fix(rgba: np.ndarray, box: tuple[int, int, int, int], part: str = "auto", strength: float = 0.7) -> dict:
    """Correct the part inside `box` (x, y, width, height). The input is never changed."""
    _check(rgba)
    if part != "auto" and part not in PARTS:
        raise ValueError(f"part must be 'auto' or one of: {', '.join(PARTS)}.")
    if not 0 <= strength <= 1:  # also refuses NaN
        raise ValueError("strength must be between 0 and 1.")
    if box is None or len(box) != 4:
        raise ValueError("A box x, y, width, height is needed.")
    x, y, width, height = (int(v) for v in box)
    if x < 0 or y < 0 or x + width > rgba.shape[1] or y + height > rgba.shape[0]:
        raise ValueError("The box is outside the drawing.")
    if min(width, height) < MIN_BOX:
        raise ValueError(f"The box must be at least {MIN_BOX} px on each side.")

    ink = ink_map(rgba)
    chances = _run(_picture(ink, (x, y, width, height))[None])
    label = int(chances[0].argmax()) if part == "auto" else PARTS.index(part)
    before = float(chances[0, label])
    name = LABELS[label]

    def unchanged(reason: str, after: float = before) -> dict:
        return {
            "image": rgba.copy(), "moved_mask": np.zeros(rgba.shape[:2], bool), "part": name,
            "confidence_before": round(before, 4), "confidence_after": round(after, 4),
            "max_shift_px": 0.0, "changed_percent": 0.0, "kept": False, "reason": reason,
        }

    if label == OTHER:
        return unchanged("No known body part was recognised in this box.")
    if name != "hand":
        return unchanged(f"This looks like a {name}. Only hands can be corrected for now.")

    # The field is a fraction of the square view; bring it to pixels inside the box.
    left, top, side = _square((x, y, width, height))
    field = _hand_field(_crop(ink, left, top, side))
    if field is None:
        return unchanged("This hand is too different from the hands I know, so nothing was moved.")
    field = cv2.resize(field, (side, side), interpolation=cv2.INTER_LINEAR) * side
    field = field[y - top : y - top + height, x - left : x - left + width] * strength
    longest = np.hypot(field[..., 0], field[..., 1]).max()
    field = field * min(1.0, MAX_SHIFT * max(width, height) / max(longest, 1e-6)) * _edge_fade(width, height)[..., None]
    for _ in range(3):
        if not _folds(field):
            break
        field = field / 2
    if _folds(field):
        return unchanged("The correction was not safe for these lines, so nothing was moved.")
    shift = np.hypot(field[..., 0], field[..., 1])
    if shift.max() < 0.5:
        return unchanged("The shape already looks fine, so nothing was moved.")

    result = rgba.copy()
    result[y : y + height, x : x + width] = _move(rgba[y : y + height, x : x + width], field)
    new_ink = ink_map(result)
    after = float(_run(_picture(new_ink, (x, y, width, height))[None])[0, label])
    if after < before - 0.1:
        return unchanged(f"After the correction it looked less like a {name}, so the original was kept.", after)

    moved = np.zeros(rgba.shape[:2], bool)
    moved[y : y + height, x : x + width] = shift > 1
    drawn = new_ink > INK
    moved &= drawn
    return {
        "image": result, "moved_mask": moved, "part": name,
        "confidence_before": round(before, 4), "confidence_after": round(after, 4),
        "max_shift_px": round(float(shift.max()), 2),
        "changed_percent": round(100 * moved.sum() / max(1, drawn.sum()), 1),
        "kept": True, "reason": f"The {name} was corrected; lines moved by at most {shift.max():.1f} px.",
    }
