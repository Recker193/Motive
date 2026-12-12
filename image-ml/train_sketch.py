"""Train the Sketch OCR reader and export it to ONNX.

A small network that names the drawn body part, or says "other". It learns from
Google Quick, Draw! drawings and from generated hands (sketch_data.good_hand).

Run:  .venv-train/Scripts/python.exe train_sketch.py --minutes 15
"""

from __future__ import annotations

import argparse
import copy
import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from sketch_data import LABELS, Sampler

ROOT = Path(__file__).resolve().parent
CHECKPOINT = ROOT / "models" / "sketch_reader.pt"


def block(inputs: int, outputs: int, stride: int = 1) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(inputs, outputs, 3, stride, 1, bias=False), nn.BatchNorm2d(outputs), nn.ReLU(inplace=True)
    )


class SketchNet(nn.Module):
    """Small on purpose: it has to train in minutes on a laptop CPU."""

    def __init__(self):
        super().__init__()
        self.e1 = nn.Sequential(block(1, 12, 2), block(12, 16))  # 32
        self.e2 = nn.Sequential(block(16, 32, 2), block(32, 32))  # 16
        self.e3 = nn.Sequential(block(32, 64, 2), block(64, 64))  # 8
        self.e4 = nn.Sequential(block(64, 96, 2), block(96, 96))  # 4
        self.reader = nn.Sequential(nn.Dropout(0.1), nn.Linear(96, len(LABELS)))

    def forward(self, ink: torch.Tensor) -> torch.Tensor:
        return self.reader(self.e4(self.e3(self.e2(self.e1(ink)))).mean((2, 3)))


def make_batch(sampler: Sampler, count: int) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    return tuple(torch.from_numpy(values) for values in sampler.batch(count))


@torch.no_grad()
def evaluate(model: SketchNet, batches) -> dict:
    """Accuracy on drawings never used in training. Generated hands are not counted."""
    model.eval()
    hits = np.zeros((len(LABELS), 2))
    for ink, labels, made in batches:
        right = model(ink).argmax(1) == labels
        for label, good in zip(labels[~made].tolist(), right[~made].tolist()):
            hits[label] += good, 1
    model.train()
    per_part = {name: round(float(good / max(1, seen)), 3) for name, (good, seen) in zip(LABELS, hits)}
    return {"accuracy": round(float(hits[:, 0].sum() / hits[:, 1].sum()), 4), "drawings": int(hits[:, 1].sum()), **per_part}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--minutes", type=float, default=15)
    parser.add_argument("--batch", type=int, default=64)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--resume", action="store_true", help="continue from models/sketch_reader.pt")
    options = parser.parse_args()
    torch.set_num_threads(options.threads)
    torch.manual_seed(7)
    CHECKPOINT.parent.mkdir(exist_ok=True)

    validation_sampler = Sampler(validation=True, seed=1)
    validation = [make_batch(validation_sampler, 128) for _ in range(20)]
    model = SketchNet().to(memory_format=torch.channels_last)
    if options.resume:
        model.load_state_dict(torch.load(CHECKPOINT, weights_only=True))
    print(f"{sum(p.numel() for p in model.parameters()):,} parameters", flush=True)

    budget, step = options.minutes * 60, 0
    if budget:
        train = Sampler(validation=False, seed=8 if options.resume else 7)
        optimiser = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
        average = copy.deepcopy(model)  # averaged weights are steadier after a short training
        best, started, next_check = 0.0, time.time(), min(60.0, budget / 2)
        while (spent := time.time() - started) < budget:
            for group in optimiser.param_groups:
                group["lr"] = 2e-3 * min(1.0, (step + 1) / 100) * max(0.02, 0.5 * (1 + np.cos(np.pi * spent / budget)))
            ink, labels, _ = make_batch(train, options.batch)
            loss = F.cross_entropy(model(ink.contiguous(memory_format=torch.channels_last)), labels, label_smoothing=0.05)
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            step += 1
            with torch.no_grad():
                keep = min(0.995, step / (step + 20))
                for mine, theirs in zip(average.state_dict().values(), model.state_dict().values()):
                    mine.copy_(theirs if not mine.is_floating_point() else mine * keep + theirs * (1 - keep))
            if time.time() - started > next_check or time.time() - started >= budget:
                next_check += 120
                report = evaluate(average, validation)
                print(f"{(time.time() - started) / 60:.1f} min, step {step}, loss {loss.item():.3f}", report, flush=True)
                if report["accuracy"] > best:
                    best = report["accuracy"]
                    torch.save(average.state_dict(), CHECKPOINT)
        model.load_state_dict(torch.load(CHECKPOINT, weights_only=True))

    report = evaluate(model, validation)
    print("BEST", report)
    export(model, validation[0][0][:4])
    (ROOT / "models" / "sketch_reader.json").write_text(json.dumps(report, indent=2))


def export(model: SketchNet, sample: torch.Tensor) -> None:
    import onnx

    model.eval()
    path = ROOT / "models" / "sketch_reader.onnx"
    torch.onnx.export(
        model, (sample,), str(path), input_names=["ink"], output_names=["scores"],
        dynamic_axes={"ink": {0: "n"}, "scores": {0: "n"}}, opset_version=17, dynamo=False,
    )
    onnx.checker.check_model(str(path))
    with torch.no_grad():
        # tests/test_sketch.py compares ONNX Runtime with these numbers.
        np.savez(ROOT / "models" / "sketch_reader_check.npz", ink=sample.numpy(), scores=model(sample).numpy())
    print("exported", path.name, f"{path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
