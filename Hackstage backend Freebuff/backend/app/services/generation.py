"""Generation providers and the service that stores their output.

The router only talks to ``GenerationService``. To use a real AI API later,
write a class with the same ``generate`` method, add it to the provider map, and
the endpoints stay unchanged.
"""

import html
import io
import logging
import math
import struct
import textwrap
import wave
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Protocol
from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models.asset import Asset
from app.models.project import Project
from app.models.user import User
from app.services.storage import StorageService, get_storage_service

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GeneratedFile:
    data: bytes
    extension: str
    mime_type: str


class GenerationProvider(Protocol):
    """The contract for a real or mock generation provider."""

    name: str

    def generate(
        self, kind: str, prompt: str, options: dict[str, Any]
    ) -> GeneratedFile:
        ...


class MockGenerationProvider:
    """Create harmless placeholder files without calling any paid service."""

    name = "mock"

    def generate(
        self, kind: str, prompt: str, options: dict[str, Any]
    ) -> GeneratedFile:
        if kind == "image":
            return self._image(prompt)
        if kind == "music":
            return self._music(prompt, options)
        if kind == "video":
            return self._video(prompt)
        raise AppError(400, f"Unknown generation kind '{kind}'.", "invalid_generation_kind")

    def _image(self, prompt: str) -> GeneratedFile:
        # An SVG is a real image and needs no image library. The prompt is
        # escaped because it is inserted into XML text.
        escaped = html.escape(prompt)
        wrapped = textwrap.wrap(escaped, width=38)[:7] or ["No prompt"]
        lines = "".join(
            f'<tspan x="72" dy="{84 if index else 0}">{line}</tspan>'
            for index, line in enumerate(wrapped)
        )
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#120b2e"/>
      <stop offset="0.5" stop-color="#53217a"/>
      <stop offset="1" stop-color="#0b7285"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop offset="0" stop-color="#ffd43b" stop-opacity="0.85"/>
      <stop offset="1" stop-color="#ffd43b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>
  <circle cx="780" cy="230" r="330" fill="url(#glow)"/>
  <circle cx="190" cy="820" r="260" fill="#4dabf7" opacity="0.18"/>
  <text x="72" y="110" fill="#ffffff" opacity="0.7" font-family="Segoe UI, sans-serif" font-size="27">HACKSTAGE · MOCK IMAGE</text>
  <text x="72" y="560" fill="#ffffff" font-family="Segoe UI, sans-serif" font-size="46" font-weight="600">{lines}</text>
  <text x="72" y="940" fill="#ffffff" opacity="0.55" font-family="Segoe UI, sans-serif" font-size="24">Placeholder generated locally</text>
</svg>"""
        return GeneratedFile(svg.encode("utf-8"), ".svg", "image/svg+xml")

    def _music(self, prompt: str, options: dict[str, Any]) -> GeneratedFile:
        try:
            duration = int(options.get("duration", 3))
        except (TypeError, ValueError):
            duration = 3
        duration = max(1, min(duration, 10))

        sample_rate = 22050
        buffer = io.BytesIO()
        frame_count = sample_rate * duration
        with wave.open(buffer, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(sample_rate)
            frames = bytearray()
            for index in range(frame_count):
                time = index / sample_rate
                # A quiet two-note tone with a short fade in and out.
                frequency = 220 if (index // (sample_rate // 2)) % 2 == 0 else 330
                fade = min(1.0, time * 4, (duration - time) * 4)
                amplitude = 0.22 * max(fade, 0)
                sample = int(32767 * amplitude * math.sin(2 * math.pi * frequency * time))
                frames.extend(struct.pack("<h", sample))
            audio.writeframes(bytes(frames))
        return GeneratedFile(buffer.getvalue(), ".wav", "audio/wav")

    def _video(self, prompt: str) -> GeneratedFile:
        # There is no video encoder in the standard library. This is a clearly
        # labelled placeholder; replace the provider to produce a real video.
        text = (
            "HACKSTAGE MOCK VIDEO\n"
            "====================\n\n"
            f"Prompt: {prompt}\n\n"
            "This placeholder was generated locally.\n"
            "Plug in a real video provider to return playable media.\n"
        )
        return GeneratedFile(text.encode("utf-8"), ".mp4", "video/mp4")


# Generation endpoints use "music", but the Asset model uses "audio".
ASSET_KIND_BY_GENERATION_KIND = {
    "image": "image",
    "music": "audio",
    "video": "video",
}


class GenerationService:
    def __init__(
        self,
        storage: StorageService,
        providers: dict[str, GenerationProvider],
    ) -> None:
        self.storage = storage
        self.providers = providers

    def generate(
        self,
        db: Session,
        user: User,
        project: Project,
        kind: str,
        prompt: str,
        options: dict[str, Any],
    ) -> Asset:
        provider = self.providers.get(kind)
        if provider is None:
            raise AppError(400, f"Unknown generation kind '{kind}'.", "invalid_generation_kind")

        try:
            generated = provider.generate(kind, prompt, options)
        except AppError:
            raise
        except Exception as exc:
            logger.exception("Generation provider %s failed", provider.name)
            raise AppError(
                502, "The generation provider failed.", "generation_failed"
            ) from exc

        return self.store_generated(
            db,
            user,
            project,
            kind=kind,
            prompt=prompt,
            generated=generated,
        )

    def store_generated(
        self,
        db: Session,
        user: User,
        project: Project,
        *,
        kind: str,
        prompt: str,
        generated: GeneratedFile,
        filename_prefix: str | None = None,
    ) -> Asset:
        """Store provider output as an AI asset with lineage.

        Shared by the mock provider, the Claude sketch path and any future
        provider, so storage, origin and cleanup stay in one place.
        """
        asset_kind = ASSET_KIND_BY_GENERATION_KIND[kind]
        filename = f"{filename_prefix or kind}-{uuid4().hex[:12]}{generated.extension}"
        stored = self.storage.save(
            data=generated.data,
            filename=filename,
            subdir="generated",
            mime_type=generated.mime_type,
        )

        asset = Asset(
            project_id=project.id,
            owner_id=user.id,
            kind=asset_kind,
            filename=filename,
            path=stored.relative_path,
            mime_type=generated.mime_type,
            size_bytes=stored.size_bytes,
            source="generated",
            origin="ai",
            parent_asset_id=None,
            prompt=prompt,
        )
        db.add(asset)
        try:
            db.commit()
        except Exception:
            db.rollback()
            self.storage.delete(stored.relative_path)
            raise
        db.refresh(asset)
        return asset


@lru_cache
def get_generation_service() -> GenerationService:
    """FastAPI dependency. Add real providers to this map later."""
    provider = MockGenerationProvider()
    return GenerationService(
        storage=get_storage_service(),
        providers={"image": provider, "music": provider, "video": provider},
    )
