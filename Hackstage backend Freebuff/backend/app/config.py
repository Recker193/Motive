"""Application settings, loaded from environment variables or backend/.env."""

import secrets
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# The directory that contains this file is backend/app, so its parent is backend/.
BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Typed application configuration.

    pydantic-settings reads each field from an environment variable with the
    same name in upper case (for example ``DATABASE_URL``). Values in
    ``backend/.env`` are used when the environment variable is not set.
    """

    app_name: str = "Hackstage API"
    api_v1_prefix: str = "/api/v1"

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'hackstage.db').as_posix()}"
    # The key that signs login tokens. Anyone who knows it can log in as any user,
    # so it must never be written in the code. Set JWT_SECRET_KEY in backend/.env.
    # Without it, a random key is made at each start, and a restart logs users out.
    jwt_secret_key: str = Field(
        default_factory=lambda: secrets.token_urlsafe(48), min_length=32
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Comma-separated list, so it is easy to add a deployed frontend later.
    cors_origins: str = "http://localhost:5173"

    storage_dir: Path = Path("storage")
    max_upload_size_mb: int = 25

    # The local Rust render engine. It binds 127.0.0.1 only, so this is never a
    # public address; change the port here if the engine was started elsewhere.
    engine_url: str = "http://127.0.0.1:8787"

    # Concept step (Claude). The key can also come per request from the web
    # Settings page (X-Motive-AI-Key header); it is never stored or logged.
    anthropic_api_key: str | None = None
    motive_ai_model: str = "claude-opus-5-5"

    # Quick chat model (the key and engine_url above are shared). Without a key chat answers 503.
    chat_model: str = "claude-opus-5-5"

    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def max_upload_size_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def storage_path(self) -> Path:
        """Make a relative storage path relative to backend/, not the shell cwd."""
        path = self.storage_dir
        if not path.is_absolute():
            path = BACKEND_DIR / path
        return path.resolve()


@lru_cache
def get_settings() -> Settings:
    """Create the settings object once and reuse it.

    ``lru_cache`` is a simple way to make a singleton in Python. FastAPI also
    caches dependency results, but settings are needed outside request handlers.
    """
    return Settings()


settings = get_settings()
