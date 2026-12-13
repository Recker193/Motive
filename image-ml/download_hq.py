"""Download the pretrained files of the high-quality repair into models/hq (about 3 GB)."""

import hashlib
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

FOLDER = Path(__file__).resolve().parent / "models" / "hq"
PART = 8_000_000
SD, LINES, LCM = "stable-diffusion-v1-5/stable-diffusion-inpainting", "lllyasviel/control_v11p_sd15_lineart", "latent-consistency/lcm-lora-sdv1-5"
FILES = [(SD, "sd", name) for name in (
    "model_index.json", "scheduler/scheduler_config.json", "text_encoder/config.json", "tokenizer/merges.txt", "tokenizer/vocab.json",
    "tokenizer/special_tokens_map.json", "tokenizer/tokenizer_config.json", "unet/config.json", "vae/config.json",
    "vae/diffusion_pytorch_model.fp16.safetensors", "text_encoder/model.fp16.safetensors", "unet/diffusion_pytorch_model.fp16.safetensors",
)] + [(LINES, "lineart", "config.json"), (LINES, "lineart", "diffusion_pytorch_model.fp16.safetensors"),
      (LCM, "lcm", "pytorch_lora_weights.safetensors")]


def get(url: str, first: int, last: int) -> bytes:
    for attempt in range(12):
        try:
            request = urllib.request.Request(url, headers={"Range": f"bytes={first}-{last}", "User-Agent": "python"})
            with urllib.request.urlopen(request, timeout=40) as answer:
                data = answer.read()
            if len(data) == last - first + 1:
                return data
        except OSError as error:
            print("retry", error, file=sys.stderr)
        time.sleep(1 + attempt)
    raise SystemExit(f"Could not download {url}. Run this again; finished parts are kept.")


def download(repository: str, folder: str, name: str, pool: ThreadPoolExecutor) -> None:
    target = FOLDER / folder / name
    with urllib.request.urlopen(f"https://huggingface.co/api/models/{repository}/tree/main/{Path(name).parent.as_posix()}".rstrip("./"), timeout=40) as answer:
        about = next(item for item in json.load(answer) if item["path"] == name)
    size = about["size"]
    if target.exists() and target.stat().st_size == size:
        return
    url = f"https://huggingface.co/{repository}/resolve/main/{name}"
    target.parent.mkdir(parents=True, exist_ok=True)
    parts = target.with_name(target.name + ".parts")
    parts.mkdir(exist_ok=True)

    def part(number: int) -> None:
        piece = parts / str(number)
        first, last = number * PART, min(size, (number + 1) * PART) - 1
        if not piece.exists() or piece.stat().st_size != last - first + 1:
            piece.write_bytes(get(url, first, last))

    count = -(-size // PART)
    list(pool.map(part, range(count)))
    total = hashlib.sha256()
    with open(target.with_name(target.name + ".new"), "wb") as out:
        for number in range(count):
            data = (parts / str(number)).read_bytes()
            total.update(data)
            out.write(data)
    if "lfs" in about and total.hexdigest() != about["lfs"]["oid"]:
        raise SystemExit(f"{name}: the checksum is wrong. Delete {parts} and run this again.")
    target.with_name(target.name + ".new").replace(target)
    for number in range(count):
        (parts / str(number)).unlink()
    parts.rmdir()
    print("ok", folder, name, f"{size / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    with ThreadPoolExecutor(16) as pool:
        for file in FILES:
            download(*file, pool)
    print("DONE", flush=True)
