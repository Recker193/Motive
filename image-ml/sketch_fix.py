"""Sketch OCR at runtime: read the parts of a drawing and subtly correct one.

Reading uses a neural network trained by us (models/sketch_reader.onnx, made by
train_sketch.py). Correcting works on open hands: the drawn outline is matched
finger by finger with the closest of 2000 generated, well-proportioned hands and
drawn again a little closer to it, in the artist's own line colour and width.
Everything else stays untouched. The network then reads the result again and can
refuse it.
"""

from __future__ import annotations

import math
import threading
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from sketch_data import LABELS, OTHER, PARTS, SIDE, good_hand

MODEL_FILE = Path(__file__).resolve().parent / "models" / "sketch_reader.onnx"
MARGIN = 0.1
MIN_BOX = 24
READ_CONFIDENCE = 0.5
INK = 0.35
GRID = 128  # working size for matching hands
MAX_SHIFT = 0.12  # a line never moves further than this share of the box
MAX_BEND = 0.052  # more than this and it is not the same hand any more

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


def _cut(ink: np.ndarray, box: list[int]) -> float:
    """Share of the box border that runs across drawn lines; high when a part is cut in two."""
    x, y, width, height = box
    view = ink[y : y + height, x : x + width] > INK
    return float(view[0].sum() + view[-1].sum() + view[:, 0].sum() + view[:, -1].sum()) / (2 * (width + height))


def _whole_strokes(ink: np.ndarray, box: list[int]) -> list[int]:
    """Grow a box up to a fifth per side for strokes lying mostly inside it, plus room to move them."""
    x, y, width, height = box
    _, label, stats, _ = cv2.connectedComponentsWithStats((ink > INK).astype(np.uint8), connectivity=8)
    inside = np.bincount(label[y : y + height, x : x + width].ravel(), minlength=len(stats))
    left, top, right, bottom = x, y, x + width, y + height
    for stroke in range(1, len(stats)):
        sx, sy, sw, sh, size = stats[stroke]
        if inside[stroke] >= 0.5 * size:
            left, top, right, bottom = min(left, sx), min(top, sy), max(right, sx + sw), max(bottom, sy + sh)
    wide, high = width // 5, height // 5
    left, top, right, bottom = max(left, x - wide), max(top, y - high), min(right, x + width + wide), min(bottom, y + height + high)
    room = round(0.04 * max(right - left, bottom - top))
    left, top = max(0, left - room), max(0, top - room)
    return [int(left), int(top), int(min(right + room, ink.shape[1]) - left), int(min(bottom + room, ink.shape[0]) - top)]


def _feet_on_the_ground(ink: np.ndarray, found: list[dict], chances: list[np.ndarray]) -> None:
    """On a standing figure, a "hand" at the ground is a foot; toes look like fingers.

    The confidence becomes the reader's own for "foot", so the page shows it as not sure.
    """
    # shortcut: a figure doing a handstand or touching the ground is named wrong, needs a pose reader.
    face = next((item["box"] for item in found if item["part"] == "face"), None)
    rows = np.flatnonzero((ink > INK).any(1))
    if face is None or rows[-1] - rows[0] < 4 * face[3]:
        return
    for item, chance in zip(found, chances):
        middle = item["box"][1] + item["box"][3] / 2
        if item["part"] == "hand" and middle - rows[0] > 0.8 * (rows[-1] - rows[0]):
            item.update(part="foot", confidence=round(float(chance[LABELS.index("foot")]), 4))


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
    used: list[np.ndarray] = []
    cut = np.array([_cut(ink, box) for box in boxes])
    for index in np.argsort(-chances[:, :OTHER].max(1)):
        label, confidence = int(chances[index].argmax()), float(chances[index].max())
        if label == OTHER or confidence < READ_CONFIDENCE:
            continue
        if all(_overlap(boxes[index], other["box"]) < 0.3 for other in found):
            # Of the boxes around the same part, take one that does not cut it in two.
            size = boxes[index][2] * boxes[index][3]
            same = [
                i for i, box in enumerate(boxes)
                if chances[i].argmax() == label and box[2] * box[3] < 2.5 * size and _overlap(box, boxes[index]) > 0.8
                and all(_overlap(box, other["box"]) < 0.3 for other in found)
            ]
            best = max(same, key=lambda i: chances[i, label] - cut[i])
            found.append({"part": LABELS[label], "box": boxes[best], "confidence": round(float(chances[best, label]), 4)})
            used.append(chances[best])
        if len(found) == 8:
            break
    _feet_on_the_ground(ink, found, used)
    height, width = rgba.shape[:2]
    for item in found:
        x, y, w, h = (int(v / scale) for v in _whole_strokes(ink, item["box"]))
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


def _squared(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Squared distance between every point of a and every point of b."""
    return np.maximum((a * a).sum(1)[:, None] + (b * b).sum(1) - 2 * (a @ b.T), 0)


def _nearest(points: np.ndarray, others: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    distance = _squared(points, others)
    index = distance.argmin(1)
    return index, np.sqrt(distance[np.arange(len(points)), index])


def _hand_lines(ink: np.ndarray) -> np.ndarray:
    """The hand without short separate strokes next to it, such as the arm's."""
    count, label, stats, _ = cv2.connectedComponentsWithStats((ink > INK).astype(np.uint8), connectivity=8)
    if count < 2:
        return np.zeros_like(ink)
    sizes = stats[:, cv2.CC_STAT_AREA]
    keep = sizes >= 0.2 * sizes[1:].max()
    keep[0] = False
    return np.where(keep[label], ink, 0)


def _affine(hand: np.ndarray, drawn: np.ndarray) -> np.ndarray:
    """Move, turn and stretch a good hand onto the drawing."""
    for _ in range(8):
        to_drawn, a = _nearest(hand, drawn)
        to_hand, b = _nearest(drawn, hand)
        near_a, near_b = a < max(0.03, np.median(a) * 2.5), b < max(0.03, np.median(b) * 2)
        source = np.concatenate([hand[near_a], hand[to_hand[near_b]]])
        target = np.concatenate([drawn[to_drawn[near_a]], drawn[near_b]])
        fit = np.linalg.lstsq(np.c_[source, np.ones(len(source))], target, rcond=None)[0]
        hand = np.c_[hand, np.ones(len(hand))] @ fit
    return hand


def _bend(hand: np.ndarray, drawn: np.ndarray) -> np.ndarray:
    """Bend a good hand smoothly until it lies on the drawn lines, finger on finger.

    Coherent Point Drift (Myronenko and Song, 2010): every outline point keeps its
    place in the hand, so we know where each drawn line should have been.
    """
    count, stray = len(hand), 0.15
    near = np.exp(-_squared(hand, hand) / (2 * 0.12**2))
    bent, spread, apart = hand, 0.03**2, _squared(hand, drawn)
    for _ in range(30):
        share = np.exp(-apart / (2 * spread))
        share /= share.sum(0) + 2 * np.pi * spread * stray / (1 - stray) * count / len(drawn)
        weight = share.sum(1)
        pull = np.linalg.solve(weight[:, None] * near + 1.5 * spread * np.eye(count), share @ drawn - weight[:, None] * hand)
        bent = hand + near @ pull
        apart = _squared(bent, drawn)
        spread = max((share * apart).sum() / (2 * share.sum()), 0.004**2)
    return bent


def _hand_outline(ink: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
    """The drawn hand as one line and the same line on the closest good hand, both (500, 2) px.

    None when the drawing is not an open hand we know.
    """
    ys, xs = np.nonzero(ink > INK)
    if len(xs) < 60:
        return None
    side = max(ink.shape)
    pick = np.random.default_rng(0).permutation(len(xs))[:350]
    drawn = np.stack([xs[pick], ys[pick]], 1) / side
    low, high = np.percentile(drawn, 1, 0), np.percentile(drawn, 99, 0)
    paper = np.ones((GRID, GRID), np.uint8)
    cells = np.clip((drawn * GRID).astype(int), 0, GRID - 1)
    paper[cells[:, 1], cells[:, 0]] = 0
    far = np.minimum(cv2.distanceTransform(paper, cv2.DIST_L2, 5) / GRID, 0.1)

    hands = _good_hands() * (high - low).max() + (low + high) / 2
    cells = np.clip((hands * GRID).astype(int), 0, GRID - 1)
    fits = [_affine(hands[index], drawn) for index in np.argsort(far[cells[..., 1], cells[..., 0]].mean(1))[:12]]
    fits.sort(key=lambda hand: sum(np.minimum(_nearest(*pair)[1], 0.1).mean() for pair in ((hand, drawn), (drawn, hand))))
    pairs = [(_bend(hand, drawn), hand) for hand in fits[:3]]
    bent, good = min(pairs, key=lambda pair: np.square(pair[0] - pair[1]).sum(1).mean())

    steps = np.linspace(0, len(good) - 1, 500)
    bent, good = (np.stack([np.interp(steps, np.arange(len(line)), line[:, axis]) for axis in (0, 1)], 1) for line in (bent, good))
    changed = np.sqrt(np.square(bent - good).sum(1).mean()) / (high - low).max()
    off_line, missed = (_nearest(bent, drawn)[1] > 0.03).mean(), (_nearest(drawn, bent)[1] > 0.04).mean()
    if changed > MAX_BEND or off_line > 0.025 or missed > 0.2:
        return None
    return bent * side, good * side


def _crosses_itself(line: np.ndarray) -> bool:
    points = line[::4]
    a, b = points[:-1, None], points[1:, None]
    c, d = points[None, :-1], points[None, 1:]

    def side(p, q, r):
        return np.sign((q[..., 0] - p[..., 0]) * (r[..., 1] - p[..., 1]) - (q[..., 1] - p[..., 1]) * (r[..., 0] - p[..., 0]))

    crossing = (side(a, b, c) * side(a, b, d) < 0) & (side(c, d, a) * side(c, d, b) < 0)
    return bool(np.triu(crossing, 2).any())


def _redraw(rgba: np.ndarray, ink: np.ndarray, old: np.ndarray, new: np.ndarray) -> np.ndarray:
    """Take the line `old` out and draw it again at `new`, with its own colour and width."""
    height, width = ink.shape
    half = cv2.distanceTransform((ink > INK).astype(np.uint8), cv2.DIST_L2, 5)
    ys, xs = np.nonzero(half)
    index, _ = _nearest(old, np.stack([xs, ys], 1).astype(np.float64))
    radius = cv2.dilate(half, np.ones((5, 5)))[ys[index], xs[index]]
    usual = float(np.median(radius))
    radius = cv2.blur(np.minimum(radius, 1.5 * usual).astype(np.float32)[:, None], (1, 41))[:, 0]
    ys, xs = np.nonzero(half >= 0.8 * usual)  # the middle of the line has its true colour
    index, _ = _nearest(old, np.stack([xs, ys], 1).astype(np.float64))
    colours = rgba[ys[index], xs[index]].astype(int)

    path = np.ones((height, width), np.uint8)
    cv2.polylines(path, [np.round(old * 16).astype(np.int32)], False, 0, 1, cv2.LINE_8, 4)
    drawn = ink > 0.04
    gone = drawn & (cv2.distanceTransform(path, cv2.DIST_L2, 5) <= 2 * usual + 1.5)
    # Crumbs of the old line that stuck out go too; longer strokes stay.
    count, label, stats, _ = cv2.connectedComponentsWithStats((drawn & ~gone).astype(np.uint8), connectivity=8)
    touching = set(label[cv2.dilate(gone.astype(np.uint8), np.ones((3, 3))) > 0])
    for crumb in range(1, count):
        if crumb in touching and stats[crumb, cv2.CC_STAT_AREA] < 14 * usual**2:
            gone |= label == crumb
    hole = cv2.dilate(gone.astype(np.uint8), np.ones((3, 3))) * 255
    if rgba[..., 3].min() == 255:  # painted paper: continue the colours around the line
        base = np.dstack([cv2.inpaint(rgba[..., :3].copy(), hole, 3, cv2.INPAINT_TELEA), rgba[..., 3]])
    else:
        base = np.where(hole[..., None] > 0, 0, rgba)

    large = np.zeros((height * 4, width * 4, 4), np.uint8)
    points = np.round((new + 0.5) * 4 * 16).astype(int).tolist()
    for start, end, colour, r in zip(points, points[1:], colours.tolist(), radius):
        cv2.line(large, start, end, colour, max(1, round((2 * float(r) - 1) * 4)), cv2.LINE_8, 4)
    over = large.astype(np.float32) / 255
    over[..., :3] *= over[..., 3:]
    over = cv2.resize(over, (width, height), interpolation=cv2.INTER_AREA)
    base = base.astype(np.float32) / 255
    under = base[..., 3:] * (1 - over[..., 3:])
    alpha = over[..., 3:] + under
    colour = (over[..., :3] + base[..., :3] * under) / np.maximum(alpha, 1e-6)
    return np.round(np.concatenate([colour, alpha], 2) * 255).clip(0, 255).astype(np.uint8)


def _checked_box(rgba: np.ndarray, box: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    if box is None or len(box) != 4:
        raise ValueError("A box x, y, width, height is needed.")
    x, y, width, height = (int(v) for v in box)
    if x < 0 or y < 0 or x + width > rgba.shape[1] or y + height > rgba.shape[0]:
        raise ValueError("The box is outside the drawing.")
    if min(width, height) < MIN_BOX:
        raise ValueError(f"The box must be at least {MIN_BOX} px on each side.")
    return x, y, width, height


def fix(rgba: np.ndarray, box: tuple[int, int, int, int], part: str = "auto", strength: float = 0.7) -> dict:
    """Correct the part inside `box` (x, y, width, height). The input is never changed."""
    _check(rgba)
    if part != "auto" and part not in PARTS:
        raise ValueError(f"part must be 'auto' or one of: {', '.join(PARTS)}.")
    if not 0 <= strength <= 1:  # also refuses NaN
        raise ValueError("strength must be between 0 and 1.")
    x, y, width, height = _checked_box(rgba, box)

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

    inside = np.s_[y : y + height, x : x + width]
    lines = _hand_lines(ink[inside])
    outline = _hand_outline(lines)
    if outline is None:
        return unchanged("This is not an open hand I know, so nothing was changed.")
    old, good = outline
    ends = np.clip(np.minimum(np.arange(len(old)), np.arange(len(old))[::-1]) / 110, 0, 1)
    move = (good - old) * (strength * ends * ends * (3 - 2 * ends))[:, None]  # the wrist stays joined to the arm
    shift = np.hypot(*move.T)
    limit = MAX_SHIFT * max(width, height)
    move *= np.minimum(1, limit / np.maximum(shift, 1e-6))[:, None]
    longest = min(float(shift.max()), limit)
    if longest < 0.5:
        return unchanged("The shape already looks fine, so nothing was changed.")

    if _crosses_itself(old + move):
        return unchanged("The fingers would overlap after the correction, so nothing was changed.")

    result = rgba.copy()
    result[inside] = _redraw(rgba[inside], lines, old, old + move)
    new_ink = ink_map(result)
    after = float(_run(_picture(new_ink, (x, y, width, height))[None])[0, label])
    if after < before - 0.1:
        return unchanged(f"After the correction it looked less like a {name}, so the original was kept.", after)

    moved = np.zeros(rgba.shape[:2], bool)
    moved[inside] = cv2.distanceTransform((lines <= INK).astype(np.uint8), cv2.DIST_L2, 5) > 1
    drawn = new_ink > INK
    moved &= drawn & (result != rgba).any(2)
    return {
        "image": result, "moved_mask": moved, "part": name,
        "confidence_before": round(before, 4), "confidence_after": round(after, 4),
        "max_shift_px": round(longest, 2),
        "changed_percent": round(100 * moved.sum() / max(1, drawn.sum()), 1),
        "kept": True, "reason": f"The {name} was corrected; lines moved by at most {longest:.1f} px.",
    }
