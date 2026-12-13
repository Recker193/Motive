"""The parts of the high-quality repair that need no graphics card."""

import cv2
import numpy as np

import sketch_fix
import sketch_hq
from sketch_data import good_hand


def test_guide_finds_a_turned_hand():
    hand = good_hand(np.random.default_rng(5))[0]
    hand = (hand - hand.min(0)) / np.ptp(hand, 0).max() * 200
    turn = cv2.getRotationMatrix2D((100, 100), 70, 1)
    hand = np.c_[hand, np.ones(len(hand))] @ turn.T + 60
    ink = np.zeros((320, 320), np.uint8)
    cv2.polylines(ink, [np.round(hand).astype(np.int32)], False, 255, 5)
    found = sketch_hq.guide(ink / 255)
    assert np.median(sketch_fix._nearest(found, hand)[1]) < 8
    assert sketch_hq.guide(np.zeros((50, 50))) is None


def test_paste_changes_only_the_masked_area():
    for alpha in (0, 255):  # see-through and white paper
        drawing = np.full((200, 300, 4), 255, np.uint8)
        drawing[..., 3] = alpha
        mask = np.zeros((512, 512), np.uint8)
        mask[200:300, 200:300] = 255
        left, top, side = sketch_hq._square((250, 10, 40, 60), 200, 300)  # the square leaves the picture
        crop = sketch_hq._cut(drawing, left, top, side, 0)
        black = np.zeros((512, 512, 3), np.uint8)
        image = sketch_hq._paste(drawing, crop, black, mask, left, top, side, (250, 10, 40, 60))["image"]
        assert (image[:, :200] == drawing[:, :200]).all()
        assert (image[40, 270] == [0, 0, 0, 255]).all()


def test_a_drawn_hand_is_replaced_by_clean_lines_without_the_model(monkeypatch):
    monkeypatch.setattr(sketch_hq, "_pipe", lambda: 1 / 0)
    monkeypatch.setattr(sketch_fix, "_run", lambda pictures: np.full((len(pictures), len(sketch_fix.LABELS)), 0.1))
    hand = good_hand(np.random.default_rng(5))[0]
    hand = (hand - hand.min(0)) / np.ptp(hand, 0).max() * 200 + 60
    drawing = np.full((320, 320, 4), 255, np.uint8)
    cv2.polylines(drawing, [np.round(hand).astype(np.int32)], False, (200, 30, 30, 255), 5)
    answer = sketch_hq.fix(drawing, (40, 40, 240, 240), part="hand")
    assert answer["engine"] == "geometry"
    inked = answer["image"][sketch_fix.ink_map(answer["image"]) > 0.9]
    assert np.abs(np.median(inked, 0) - [200, 30, 30, 255]).max() < 12
