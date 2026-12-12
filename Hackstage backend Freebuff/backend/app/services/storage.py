"""Local file storage behind a small interface.

To move to S3 later, write another class with the same methods and return it
from ``get_storage_service``. Routers only use the interface.
"""

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from app.config import get_settings
from app.core.errors import AppError


@dataclass(frozen=True)
class UploadType:
    """Result of checking an uploaded filename and its declared content type."""

    filename: str
    extension: str
    mime_type: str
    kind: str


@dataclass(frozen=True)
class StoredFile:
    relative_path: str
    filename: str
    mime_type: str
    size_bytes: int


# extension -> (canonical MIME type, asset kind)
_EXTENSIONS: dict[str, tuple[str, str]] = {
    ".jpg": ("image/jpeg", "image"),
    ".jpeg": ("image/jpeg", "image"),
    ".png": ("image/png", "image"),
    ".webp": ("image/webp", "image"),
    ".gif": ("image/gif", "image"),
    ".mp3": ("audio/mpeg", "audio"),
    ".wav": ("audio/wav", "audio"),
    ".m4a": ("audio/mp4", "audio"),
    ".ogg": ("audio/ogg", "audio"),
    ".mp4": ("video/mp4", "video"),
    ".webm": ("video/webm", "video"),
    ".mov": ("video/quicktime", "video"),
}

# Browsers do not always send the same MIME spelling for the same file type.
_MIME_ALIASES = {
    "image/jpg": "image/jpeg",
    "image/pjpeg": "image/jpeg",
    "audio/wave": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/mpeg3": "audio/mpeg",
    "audio/x-mpeg-3": "audio/mpeg",
    "video/quicktime": "video/quicktime",
}


def sanitize_filename(filename: str) -> str:
    """Keep only a plain, safe filename. No folders and no control characters."""
    # Accept both slash styles, then keep the last path component.
    candidate = (filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    candidate = re.sub(r"[^A-Za-z0-9._ -]", "_", candidate).strip(" .")
    if not candidate:
        return "upload"
    return candidate[:200]


def validate_upload(filename: str, content_type: str | None) -> UploadType:
    """Check the extension and declared MIME type against the allow-list."""
    safe_name = sanitize_filename(filename)
    extension = Path(safe_name).suffix.lower()
    if extension not in _EXTENSIONS:
        allowed = ", ".join(sorted(_EXTENSIONS))
        raise AppError(
            400,
            f"Unsupported file type. Allowed extensions: {allowed}.",
            "unsupported_file_type",
        )

    canonical_mime, kind = _EXTENSIONS[extension]
    declared = (content_type or "").split(";", 1)[0].strip().lower()
    declared = _MIME_ALIASES.get(declared, declared)

    # Some clients send application/octet-stream for any file. In that case the
    # extension is the only available hint, so accept it.
    if declared and declared != "application/octet-stream" and declared != canonical_mime:
        raise AppError(
            400,
            f"Content type '{declared}' does not match the '{extension}' extension.",
            "file_type_mismatch",
        )

    return UploadType(
        filename=safe_name,
        extension=extension,
        mime_type=canonical_mime,
        kind=kind,
    )


class StorageService(ABC):
    """The interface that an S3 implementation will also implement."""

    @abstractmethod
    def save(
        self, data: bytes, filename: str, subdir: str, mime_type: str
    ) -> StoredFile:
        ...

    @abstractmethod
    def resolve(self, relative_path: str) -> Path:
        """Return a local path. An S3 version would stream the object instead."""
        ...

    @abstractmethod
    def delete(self, relative_path: str) -> None:
        ...

    @abstractmethod
    def ensure_root(self) -> None:
        ...


class LocalStorageService(StorageService):
    """Store files below one root directory with random names."""

    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def ensure_root(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)

    def _resolve_relative(self, relative_path: str) -> Path:
        candidate = (self.root / relative_path).resolve()
        try:
            candidate.relative_to(self.root)
        except ValueError:
            # Reject ../ and absolute paths that try to escape storage/.
            raise AppError(400, "Invalid storage path.", "invalid_storage_path")
        return candidate

    def save(
        self, data: bytes, filename: str, subdir: str, mime_type: str
    ) -> StoredFile:
        safe_name = sanitize_filename(filename)
        extension = Path(safe_name).suffix.lower()
        # The caller supplies a known folder name. Reject anything else.
        if subdir not in {"uploads", "generated"}:
            raise ValueError("Unsupported storage subdirectory.")

        folder = self.root / subdir
        folder.mkdir(parents=True, exist_ok=True)

        # Random names prevent collisions and stop user filenames from affecting
        # the path. The original name is kept in the database for display.
        relative_path = Path(subdir) / f"{uuid4().hex}{extension}"
        destination = self._resolve_relative(relative_path.as_posix())
        temporary = destination.with_name(destination.name + ".part")

        with temporary.open("wb") as file_handle:
            file_handle.write(data)
        temporary.replace(destination)

        return StoredFile(
            relative_path=relative_path.as_posix(),
            filename=safe_name,
            mime_type=mime_type,
            size_bytes=len(data),
        )

    def resolve(self, relative_path: str) -> Path:
        return self._resolve_relative(relative_path)

    def delete(self, relative_path: str) -> None:
        path = self._resolve_relative(relative_path)
        path.unlink(missing_ok=True)


@lru_cache
def get_storage_service() -> StorageService:
    """FastAPI dependency. Swap the returned class when moving to S3."""
    service = LocalStorageService(get_settings().storage_path)
    service.ensure_root()
    return service
