"""Sketch OCR logic with a fake model: no network, no trained file needed."""

import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import sketch_fix  # noqa: E402
from sketch_data import LABELS, OTHER, PARTS, SIDE, good_hand  # noqa: E402

BOX = (60, 50, 120, 100)


@pytest.fixture
def drawing() -> np.ndarray:
    """Dark red lines on transparent paper, inside and outside the box."""
    image = np.zeros((260, 300, 4), np.uint8)
    cv2.circle(image, (120, 100), 34, (120, 10, 20, 255), 4, cv2.LINE_AA)
    cv2.line(image, (120, 134), (250, 240), (120, 10, 20, 255), 4, cv2.LINE_AA)
    image[image[..., 3] > 0, :3] = (120, 10, 20)  # OpenCV darkens the soft edge pixels
    return image


def use_model(monkeypatch, shift=(0.0, 0.0), confidences=(0.9, 0.95), label="hand"):
    """A reader with one confidence per call, and a hand outline (the circle) that should move by `shift` px."""
    answers = list(confidences)

    def run(pictures):
        assert pictures.shape[1:] == (SIDE, SIDE)
        sure = answers.pop(0) if len(answers) > 1 else answers[0]
        chances = np.full((len(pictures), len(LABELS)), (1 - sure) / (len(LABELS) - 1))
        chances[:, LABELS.index(label)] = sure
        return chances

    turn = np.linspace(0, 2 * np.pi, 500)
    circle = np.stack([60 + 34 * np.cos(turn), 50 + 34 * np.sin(turn)], 1)  # inside BOX
    monkeypatch.setattr(sketch_fix, "_run", run)
    monkeypatch.setattr(sketch_fix, "_hand_outline", lambda ink: (circle, circle + shift))


def test_a_good_hand_stays_as_it_is(monkeypatch, drawing):
    use_model(monkeypatch)
    result = sketch_fix.fix(drawing, BOX)
    assert np.array_equal(result["image"], drawing)
    assert result["kept"] is False and result["changed_percent"] == 0


def test_zero_strength_changes_nothing(monkeypatch, drawing):
    use_model(monkeypatch, shift=(6, 0))
    assert np.array_equal(sketch_fix.fix(drawing, BOX, strength=0)["image"], drawing)


def test_correction_stays_in_the_box_and_under_the_limit(monkeypatch, drawing):
    original = drawing.copy()
    use_model(monkeypatch, shift=(60, 0))  # far more than allowed
    result = sketch_fix.fix(drawing, BOX, strength=1)
    x, y, width, height = BOX
    outside = np.ones(drawing.shape[:2], bool)
    outside[y : y + height, x : x + width] = False
    assert result["kept"] and not np.array_equal(result["image"], original)
    assert np.array_equal(result["image"][outside], original[outside])
    assert 1 < result["max_shift_px"] <= sketch_fix.MAX_SHIFT * max(width, height) + 0.01
    assert 0 < result["changed_percent"] < 100 and result["moved_mask"].any()
    assert np.array_equal(drawing, original), "the input must never be changed"


def test_colour_and_transparency_survive(monkeypatch, drawing):
    use_model(monkeypatch, shift=(5, 3))
    image = sketch_fix.fix(drawing, BOX, strength=1)["image"]
    assert image.shape == drawing.shape
    assert (image[..., 3] == 0).mean() > 0.9
    solid = image[image[..., 3] == 255][:, :3].astype(int)
    assert np.abs(solid - (120, 10, 20)).max() <= 3  # no dark or light halo


def test_old_line_is_taken_out_on_painted_paper(monkeypatch, drawing):
    paper = np.array([240, 230, 210])
    share = drawing[..., 3:] / 255
    painted = np.dstack([np.round(drawing[..., :3] * share + paper * (1 - share)), np.full(drawing.shape[:2], 255)]).astype(np.uint8)
    use_model(monkeypatch, shift=(12, 0))
    image = sketch_fix.fix(painted, BOX, strength=1)["image"]
    assert (image[..., 3] == 255).all()
    assert np.abs(image[100, 86, :3].astype(int) - paper).max() < 12  # where the line was
    assert np.abs(image[100, 98, :3].astype(int) - (120, 10, 20)).max() < 12  # where it is now


def test_worse_reading_returns_the_original(monkeypatch, drawing):
    use_model(monkeypatch, shift=(5, 0), confidences=(0.9, 0.5))
    result = sketch_fix.fix(drawing, BOX)
    assert result["kept"] is False and "less like a hand" in result["reason"]
    assert np.array_equal(result["image"], drawing)


@pytest.mark.parametrize("label", ["other", "face"])
def test_only_hands_are_changed(monkeypatch, drawing, label):
    use_model(monkeypatch, shift=(5, 0), label=label)
    assert np.array_equal(sketch_fix.fix(drawing, BOX)["image"], drawing)


@pytest.mark.parametrize("box", [(-1, 0, 50, 50), (280, 0, 50, 50), (0, 0, 5, 50), (0, 0, 0, 0)])
def test_bad_box(monkeypatch, drawing, box):
    use_model(monkeypatch)
    with pytest.raises(ValueError):
        sketch_fix.fix(drawing, box)


@pytest.mark.parametrize("wrong", [{"part": "tail"}, {"strength": 2}, {"strength": float("nan")}])
def test_bad_options(monkeypatch, drawing, wrong):
    use_model(monkeypatch)
    with pytest.raises(ValueError):
        sketch_fix.fix(drawing, BOX, **wrong)


def test_missing_model_names_the_script(monkeypatch, drawing, tmp_path):
    monkeypatch.setattr(sketch_fix, "_session", None)
    monkeypatch.setattr(sketch_fix, "MODEL_FILE", tmp_path / "none.onnx")
    with pytest.raises(sketch_fix.ModelMissing, match="train_sketch.py"):
        sketch_fix.fix(drawing, BOX)


def test_read_returns_separate_boxes_in_the_drawing(monkeypatch, drawing):
    use_model(monkeypatch)
    parts = sketch_fix.read(drawing)
    assert parts and parts[0]["part"] in PARTS
    for item in parts:
        x, y, width, height = item["box"]
        assert x >= 0 and y >= 0 and x + width <= 300 and y + height <= 260
    for i, a in enumerate(parts):
        assert all(sketch_fix._overlap(a["box"], b["box"]) < 0.3 for b in parts[i + 1 :])


def test_read_ignores_empty_paper_and_unknown_shapes(monkeypatch, drawing):
    use_model(monkeypatch, label=LABELS[OTHER])
    assert sketch_fix.read(drawing) == []
    assert sketch_fix.read(np.full((200, 200, 4), 255, np.uint8)) == []


def test_ink_is_found_on_white_and_on_transparent_paper(drawing):
    white = drawing.copy()
    white[drawing[..., 3] == 0] = 255
    light = drawing.copy()
    light[..., :3] = np.where(drawing[..., 3:] > 0, 255, 0)
    for image in (drawing, white, light):
        ink = sketch_fix.ink_map(image)
        assert ink[100, 86] > 0.8 and ink[20, 20] == 0


@pytest.mark.skipif(not sketch_fix.MODEL_FILE.with_name("sketch_reader_check.npz").exists(), reason="model not trained here")
def test_onnx_matches_pytorch():
    import onnxruntime as ort

    saved = np.load(sketch_fix.MODEL_FILE.with_name("sketch_reader_check.npz"))
    session = ort.InferenceSession(str(sketch_fix.MODEL_FILE), providers=["CPUExecutionProvider"])
    scores = session.run(None, {"ink": saved["ink"]})[0]
    assert np.abs(scores - saved["scores"]).max() < 1e-3


def test_shaky_hands_move_closer_to_the_true_shape():
    """Bend correct hands, correct them, and measure the distance to the unbent drawing."""
    rng, side = np.random.default_rng(5), 300
    before, after = [], []
    for _ in range(6):
        points = good_hand(rng)[0]
        low, high = points.min(0), points.max(0)
        points = (points - low) / (high - low).max() * 240 + 30
        wave = sum(
            np.sin(np.linspace(0, 2 * np.pi * turns, len(points)) + rng.uniform(0, 6))[:, None] * rng.normal(0, 3.5, 2)
            for turns in (4, 7, 10)
        )
        true, bent = (np.zeros((side, side), np.uint8) for _ in range(2))
        for canvas, line in ((true, points), (bent, points + wave)):
            cv2.polylines(canvas, [np.round(line * 16).astype(np.int32)], False, 255, 4, cv2.LINE_AA, 4)
        rgba = np.dstack([np.zeros((side, side, 3), np.uint8), bent])
        old, good = sketch_fix._hand_outline(bent / 255.0)
        fixed = sketch_fix._redraw(rgba, bent / 255.0, old, old + 0.7 * (good - old))[..., 3]
        away = cv2.distanceTransform((true < 128).astype(np.uint8), cv2.DIST_L2, 5)
        before.append(away[bent > 128].mean())
        after.append(away[fixed > 128].mean())
    assert np.mean(after) < 0.85 * np.mean(before), (before, after)


def test_crossing_fingers_are_noticed():
    turn = np.linspace(0, 2 * np.pi, 500)
    assert sketch_fix._crosses_itself(np.stack([np.sin(turn + 0.3), np.sin(2 * turn)], 1) * 50)
    assert not sketch_fix._crosses_itself(np.stack([np.cos(turn * 0.9), np.sin(turn * 0.9)], 1) * 50)


def test_other_shapes_are_not_turned_into_hands():
    ink = np.zeros((200, 200), np.float32)
    cv2.circle(ink, (100, 100), 70, 1.0, 4)
    assert sketch_fix._hand_outline(ink) is None


def test_on_a_standing_figure_a_hand_at_the_ground_is_an_unsure_foot():
    ink = np.zeros((600, 300), np.float32)
    ink[10:590, 150] = 1
    chance = np.zeros(len(LABELS))
    chance[[LABELS.index("hand"), LABELS.index("foot")]] = 0.8, 0.1
    face = {"part": "face", "box": [100, 10, 80, 100], "confidence": 0.9}

    def names(*others):
        hands = [{"part": "hand", "box": box, "confidence": 0.8} for box in ([100, 530, 80, 60], [10, 280, 60, 60])]
        found = [*others, *hands]
        sketch_fix._feet_on_the_ground(ink, found, [chance] * len(found))
        return [(item["part"], item["confidence"]) for item in hands]

    assert names(face) == [("foot", 0.1), ("hand", 0.8)]
    assert names() == [("hand", 0.8), ("hand", 0.8)]  # a lone hand stays a hand
