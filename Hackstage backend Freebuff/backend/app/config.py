"""Application settings, loaded from environment variables or backend/.env."""

from functools import lru_cache
from pathlib import Path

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
    jwt_secret_key: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    # Comma-separated list, so it is easy to add a deployed frontend later.
    cors_origins: str = "http://localhost:5173"

    storage_dir: Path = Path("storage")
    max_upload_size_mb: int = 25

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
