"""High-quality repair of one area. The rest of the picture is copied back unchanged.

- A painted picture, or any part: the artist says in a few words what the area shows
  ("skeleton hand") and a pretrained model (Stable Diffusion 1.5 with ControlNet)
  paints it again, loosely following what is there.
- A hand drawn in lines, with no words: a well-proportioned hand is drawn in the same
  place, size and direction, in the artist's line colour. No model is needed for this;
  Stable Diffusion filled such hands with grey.

Needs .venv-hq (PyTorch) and the files in models/hq. Without them the service
still runs and uses sketch_fix.fix().
"""

from __future__ import annotations

import threading
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

import sketch_fix

MODELS = Path(__file__).resolve().parent / "models" / "hq"
SIZE = 512

_lock = threading.Lock()


class ModelMissing(RuntimeError):
    pass


def available() -> bool:
    if not (MODELS / "sd" / "unet" / "diffusion_pytorch_model.fp16.safetensors").exists():
        return False
    try:
        import diffusers  # noqa: F401
        import torch
    except ImportError:
        return False
    return torch.cuda.is_available()


@lru_cache(maxsize=1)
def _pipe():
    if not available():
        raise ModelMissing("The high-quality model is not installed. See 'High-quality repair' in README.md.")
    import torch
    from diffusers import ControlNetModel, LCMScheduler, StableDiffusionControlNetInpaintPipeline, UNet2DConditionModel

    torch.cuda.set_per_process_memory_fraction(0.85)  # over that, Windows swaps to normal memory and it crawls
    torch.backends.cudnn.benchmark = True
    half = {"torch_dtype": torch.float16, "variant": "fp16", "use_safetensors": True, "local_files_only": True}
    # One model at a time goes to the card, so a laptop with 8 GB of memory can load them.
    lines = ControlNetModel.from_pretrained(MODELS / "lineart", **half).to("cuda")
    painter = UNet2DConditionModel.from_pretrained(MODELS / "sd", subfolder="unet", **half).to("cuda")
    pipe = StableDiffusionControlNetInpaintPipeline.from_pretrained(
        MODELS / "sd", controlnet=lines, unet=painter, safety_checker=None, feature_extractor=None, requires_safety_checker=False, **half
    )
    pipe.scheduler = LCMScheduler.from_config(pipe.scheduler.config)
    pipe.load_lora_weights(str(MODELS / "lcm"), weight_name="pytorch_lora_weights.safetensors")
    pipe.fuse_lora()
    pipe.unload_lora_weights()
    pipe.set_progress_bar_config(disable=True)
    pipe.enable_vae_tiling()
    pipe.vae.tile_sample_min_size, pipe.vae.tile_latent_min_size = 256, 32
    for model in (pipe.unet, pipe.controlnet, pipe.vae):  # GTX 16xx cards give black pictures when these run in half precision
        for layer in model.modules():
            if isinstance(layer, torch.nn.Conv2d):
                layer.forward = lambda x, layer=layer: layer._conv_forward(
                    x.float(), layer.weight.float(), None if layer.bias is None else layer.bias.float()
                ).to(x.dtype)
    reader = pipe.text_encoder.float()  # stays on the processor to save memory on the card
    pipe.register_modules(text_encoder=None)
    return pipe.to("cuda"), reader


def warm_up() -> None:
    """Load the model before the first repair. The lock keeps a request from loading it twice."""
    with _lock:
        _pipe()


@lru_cache(maxsize=16)
def _words(prompt: str):
    """The prompt as numbers, worked out on the processor."""
    import torch

    pipe, reader = _pipe()
    tokens = pipe.tokenizer(prompt, padding="max_length", max_length=77, truncation=True, return_tensors="pt").input_ids
    with torch.no_grad():
        return reader(tokens)[0].to("cuda", torch.float16)


@lru_cache(maxsize=1)
def _turned_hands() -> np.ndarray:
    """(n, 130, 2) correct hands turned to 24 directions, left and right, longest side 1."""
    hands = sketch_fix._good_hands()[:60]
    hands = np.concatenate([hands, hands * [-1, 1]])
    turns = np.arange(24) * 2 * np.pi / 24
    spin = np.stack([np.stack([np.cos(turns), np.sin(turns)], 1), np.stack([-np.sin(turns), np.cos(turns)], 1)], 1)
    hands = np.einsum("hpi,tij->thpj", hands, spin).reshape(-1, hands.shape[1], 2)
    low, high = hands.min(1, keepdims=True), hands.max(1, keepdims=True)
    return (hands - (low + high) / 2) / (high - low).max(2, keepdims=True)


def guide(ink: np.ndarray) -> np.ndarray | None:
    """A correct hand in the place, size and direction of the drawn one, (130, 2) px."""
    ys, xs = np.nonzero(ink > sketch_fix.INK)
    if len(xs) < 60:
        return None
    pick = np.random.default_rng(0).permutation(len(xs))[:350]
    drawn = np.stack([xs[pick], ys[pick]], 1).astype(np.float64)
    low, high = np.percentile(drawn, 1, 0), np.percentile(drawn, 99, 0)
    size = (high - low).max()
    hands = _turned_hands() * size + (low + high) / 2

    far = cv2.distanceTransform((ink <= sketch_fix.INK).astype(np.uint8), cv2.DIST_L2, 5)
    far = np.minimum(far, 0.12 * size)
    cells = np.clip(hands.astype(int), 0, [ink.shape[1] - 1, ink.shape[0] - 1])
    order = np.argsort(far[cells[..., 1], cells[..., 0]].mean(1))[:150]

    def apart(hand: np.ndarray) -> float:
        return sum(np.minimum(sketch_fix._nearest(*pair)[1], 0.12 * size).mean() for pair in ((hand, drawn), (drawn, hand)))

    best = sorted((hands[index] for index in order), key=apart)[:12]
    return min((_settle(hand, drawn, 0.12 * size) for hand in best), key=apart)


def _settle(hand: np.ndarray, drawn: np.ndarray, reach: float) -> np.ndarray:
    """Move, turn and scale the hand onto the drawing without changing its proportions."""
    for _ in range(12):
        to_drawn, a = sketch_fix._nearest(hand, drawn)
        to_hand, b = sketch_fix._nearest(drawn, hand)
        source = np.concatenate([hand[a < reach], hand[to_hand[b < reach]]]) @ [1, 1j]
        target = np.concatenate([drawn[to_drawn[a < reach]], drawn[b < reach]]) @ [1, 1j]
        turn = np.vdot(source - source.mean(), target - target.mean()) / np.vdot(source - source.mean(), source - source.mean())
        moved = (hand @ [1, 1j] - source.mean()) * turn + target.mean()
        hand = np.stack([moved.real, moved.imag], 1)
    return hand


def _square(box: tuple[int, int, int, int], height: int, width: int) -> tuple[int, int, int]:
    """A square around the box, with some of the picture around it, as x, y, side."""
    x, y, w, h = box
    side = round(1.7 * max(w, h))
    return round(x + w / 2 - side / 2), round(y + h / 2 - side / 2), side


def _cut(picture: np.ndarray, x: int, y: int, side: int, fill: int) -> np.ndarray:
    grid = np.float32([[1, 0, -x], [0, 1, -y]])
    return cv2.warpAffine(picture, grid, (side, side), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=(fill,) * 4)


def _hand_lines(ink: np.ndarray, around: np.ndarray, box: tuple[int, int, int, int], left: int, top: int, side: int) -> tuple[np.ndarray, np.ndarray]:
    """The area to repaint and the lines to follow, with a correct hand in place of the drawn one."""
    x, y, w, h = box
    inside = np.zeros_like(ink)
    inside[y : y + h, x : x + w] = sketch_fix._hand_lines(ink[y : y + h, x : x + w])
    old = _cut(inside, left, top, side, 0)
    outline = guide(old)
    if outline is None:
        raise ValueError("There are not enough lines in this box.")

    zoom = SIZE / side
    line = [np.round(outline * zoom * 16).astype(np.int32)]
    old = cv2.resize(old, (SIZE, SIZE), interpolation=cv2.INTER_AREA)
    half = cv2.distanceTransform((old > sketch_fix.INK).astype(np.uint8), cv2.DIST_L2, 3)
    thick = int(np.clip(round(2 * float(np.percentile(half[half > 0], 80))), 2, 14))
    body = np.zeros((SIZE, SIZE), np.uint8)
    cv2.polylines(body, line, False, 255, thick, cv2.LINE_AA, 4)
    cv2.fillPoly(body, line, 255, cv2.LINE_AA, 4)
    mask = cv2.dilate(np.maximum(body, (old > 0.1).astype(np.uint8) * 255), np.ones((2 * thick + 9,) * 2, np.uint8))

    control = np.where(mask > 0, 0, around * 255).astype(np.uint8)
    cv2.polylines(control, line, False, 255, thick, cv2.LINE_AA, 4)
    return mask, control


def fix(rgba: np.ndarray, box: tuple[int, int, int, int], part: str = "auto", what: str = "", seed: int = 1, steps: int = 6, strength: float = 0.75, follow: float = 0.5, debug: dict | None = None) -> dict:
    """Repaint the area inside `box`. Same result fields as sketch_fix.fix().

    what: what the area shows, in English. Empty means a drawn hand.
    """
    what = what.strip()[:200]
    sketch_fix._check(rgba)
    if not what and part not in ("auto", "hand"):
        raise ValueError("Write in a few words what this area shows, for example: human foot, side view.")
    x, y, w, h = box = sketch_fix._checked_box(rgba, box)
    height, width = rgba.shape[:2]
    left, top, side = _square(box, height, width)
    crop = _cut(rgba, left, top, side, 0)
    alpha = crop[..., 3:].astype(np.float32) / 255
    paper = np.round(crop[..., :3] * alpha + 255 * (1 - alpha)).astype(np.uint8)

    ink = sketch_fix.ink_map(rgba)
    around = cv2.resize(_cut(ink, left, top, side, 0), (SIZE, SIZE), interpolation=cv2.INTER_AREA)
    if what:
        mask = np.zeros((SIZE, SIZE), np.uint8)
        x0, y0, x1, y1 = (round((value - edge) * SIZE / side) for value, edge in ((x, left), (y, top), (x + w, left), (y + h, top)))
        mask[y0:y1, x0:x1] = 255
        control = np.round(around * 255).astype(np.uint8)
        prompt = f"{what}, anatomically correct, highly detailed, sharp focus, same style"
    else:
        mask, control = _hand_lines(ink, around, (x, y, w, h), left, top, side)
    start = cv2.resize(paper, (SIZE, SIZE), interpolation=cv2.INTER_CUBIC)

    if not what:
        drawn = np.where(mask > 0, around, 0)
        line, plain = (np.median(start[area], 0) for area in (drawn > 0.8, (mask > 0) & (drawn < 0.02)))
        shade = control[..., None] / 255
        out = np.where(mask[..., None] > 0, plain + (line - plain) * shade, start).astype(np.uint8)
        result = _paste(rgba, crop, out, mask, left, top, side, box)
        return result | {"engine": "geometry", "reason": "A well-proportioned hand was drawn in the same place. Check it, then Accept or Reject."}

    import torch
    from PIL import Image

    with _lock:
        pipe = _pipe()[0]
        out = pipe(
            prompt_embeds=_words(prompt), image=Image.fromarray(start), mask_image=Image.fromarray(mask),
            control_image=Image.fromarray(np.dstack([control] * 3)), height=SIZE, width=SIZE, num_inference_steps=steps,
            guidance_scale=1.0, controlnet_conditioning_scale=follow, strength=strength, generator=torch.Generator("cpu").manual_seed(seed),
        ).images[0]
        torch.cuda.empty_cache()
    out = np.asarray(out)
    if debug is not None:
        debug.update(start=start, mask=np.dstack([mask] * 3), control=np.dstack([control] * 3), out=out)
    return _paste(rgba, crop, out, mask, left, top, side, box, part if part != "auto" else "area")


def _paste(rgba, crop, out, mask, left, top, side, box, part="hand") -> dict:
    """Put the new area back; only pixels under the soft mask change."""
    height, width = rgba.shape[:2]
    new = cv2.resize(out, (side, side), interpolation=cv2.INTER_AREA if side < SIZE else cv2.INTER_CUBIC).astype(np.float32)
    soft = cv2.GaussianBlur(cv2.erode(mask, np.ones((5, 5), np.uint8)), (0, 0), 3)
    soft = cv2.resize(soft, (side, side), interpolation=cv2.INTER_LINEAR).astype(np.float32)[..., None] / 255
    if rgba[..., 3].min() < 255:  # see-through paper: white becomes see-through again
        shade = 1 - new.min(2, keepdims=True) / 255
        colour = np.where(shade > 0.02, 255 - (255 - new) / np.maximum(shade, 0.02), 0).clip(0, 255)
        new = np.concatenate([colour, 255 * shade], 2)
        old = crop.astype(np.float32)
        a = old[..., 3:] * (1 - soft) + new[..., 3:] * soft
        colour = (old[..., :3] * old[..., 3:] * (1 - soft) + new[..., :3] * new[..., 3:] * soft) / np.maximum(a, 1e-3)
        mixed = np.concatenate([colour, a], 2)
    else:
        mixed = np.concatenate([crop[..., :3] * (1 - soft) + new * soft, np.full_like(soft, 255)], 2)
    mixed = np.where(soft > 0.004, np.round(mixed).clip(0, 255), crop).astype(np.uint8)
    result = rgba.copy()
    x0, y0, x1, y1 = max(left, 0), max(top, 0), min(left + side, width), min(top + side, height)
    result[y0:y1, x0:x1] = mixed[y0 - top : y1 - top, x0 - left : x1 - left]
    moved = np.abs(result.astype(int) - rgba).max(2) > 24
    before = after = None
    if part == "hand":
        chances = [sketch_fix._run(sketch_fix._picture(sketch_fix.ink_map(picture), box)[None])[0] for picture in (rgba, result)]
        before, after = (round(float(chance[sketch_fix.LABELS.index("hand")]), 4) for chance in chances)
    return {
        "image": result, "moved_mask": moved, "part": part, "confidence_before": before, "confidence_after": after,
        "max_shift_px": None, "changed_percent": round(100 * float(moved.mean()), 2), "kept": True,
        "reason": "The area was drawn again in high quality. Check it, then Accept or Reject.",
    }
