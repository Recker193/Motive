"""Resumable HTTPS downloads for the pretrained editor models.

Run this once before the demo:  python download_models.py
It never runs during a request.  Files land in models/ named exactly as the
service expects.  A partial download is kept as <name>.part and resumed with
an HTTP Range request, so a slow or interrupted network is safe.
"""

from __future__ import annotations

import shutil
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent / "models"

# (local name, url, licence, note)
MODELS = [
    (
        "deblurring_nafnet_2025may.onnx",
        "https://huggingface.co/opencv/deblurring_nafnet/resolve/main/deblurring_nafnet_2025may.onnx",
        "MIT",
        "NAFNet deblur (opencv/deblurring_nafnet), about 88 MB",
    ),
    (
        "swin2sr_lightweight_x2_64.onnx",
        "https://huggingface.co/Xenova/swin2SR-lightweight-x2-64/resolve/main/onnx/model.onnx",
        "Apache-2.0",
        "Swin2SR x2 upscale (Xenova/swin2SR-lightweight-x2-64), about 8 MB",
    ),
    (
        "u2netp.onnx",
        "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
        "Apache-2.0",
        "U2Netp background removal (rembg), about 5 MB",
    ),
    (
        "inpainting_lama_2025jan.onnx",
        "https://huggingface.co/opencv/inpainting_lama/resolve/main/inpainting_lama_2025jan.onnx",
        "Apache-2.0",
        "LaMa object removal (opencv/inpainting_lama), about 88 MB",
    ),
]

CHUNK = 1024 * 256
RETRIES = 5


def download(name: str, url: str) -> Path:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = MODELS_DIR / name
    part = target.with_suffix(target.suffix + ".part")

    if target.exists() and target.stat().st_size > 0:
        print(f"[skip] {name} already present ({target.stat().st_size / 1e6:.1f} MB)")
        return target

    for attempt in range(1, RETRIES + 1):
        have = part.stat().st_size if part.exists() else 0
        headers = {"User-Agent": "motive-image-ml/1.0"}
        if have:
            headers["Range"] = f"bytes={have}-"
        request = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                status = response.status
                if have and status != 206:
                    # Server ignored the Range header: start over.
                    have = 0
                total = response.headers.get("Content-Length")
                total = int(total) + have if total else None
                mode = "ab" if have and status == 206 else "wb"
                print(f"[get ] {name} from {have / 1e6:.1f} MB (attempt {attempt})")
                started = time.time()
                with open(part, mode) as handle:
                    while True:
                        block = response.read(CHUNK)
                        if not block:
                            break
                        handle.write(block)
                        have += len(block)
                        if total:
                            pct = 100 * have / total
                            print(f"\r        {have / 1e6:.1f}/{total / 1e6:.1f} MB ({pct:.0f}%)", end="")
                        else:
                            print(f"\r        {have / 1e6:.1f} MB", end="")
                print(f"\n        {time.time() - started:.1f} s")
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            print(f"\n[warn] {name}: {error}. Retrying...")
            time.sleep(min(2 * attempt, 10))
            continue

        size = part.stat().st_size if part.exists() else 0
        if size == 0:
            print(f"[fail] {name}: empty file")
        elif total and size < total:
            print(f"[warn] {name}: short file ({size} of {total} bytes), resuming")
            continue
        else:
            shutil.move(str(part), str(target))
            print(f"[ok  ] {name} ({size / 1e6:.1f} MB)")
            return target

    raise SystemExit(f"Could not download {name}. Resume later by running this script again.")


def main(argv: list[str]) -> int:
    wanted = set(argv[1:])
    for name, url, licence, note in MODELS:
        if wanted and name not in wanted:
            continue
        print(f"--- {note} [{licence}]")
        download(name, url)
    print("Done. Models are in models/ (git-ignored).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
