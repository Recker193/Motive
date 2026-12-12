"""Application settings, read from environment variables or a local .env file.

For a C++ developer: this is the equivalent of a typed, read-only config struct
that is filled once from the process environment. `BaseSettings` (pydantic-settings)
reads each field from an environment variable of the same name in upper case,
for example `database_url` <- `DATABASE_URL`. Explicitly passed values win over
environment variables, and environment variables win over the `.env` file.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # `extra="ignore"` keeps the app running if .env holds keys we do not use.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Which deployment this process is: "local", "test", "staging", "production".
    app_env: str = "local"

    # Python log level name, e.g. "INFO".
    log_level: str = "INFO"

    # Main database is PostgreSQL (asyncpg). The default is a local SQLite file so
    # a fresh clone runs with no database server; production sets DATABASE_URL.
    database_url: str = "sqlite+aiosqlite:///./hackstage.dev.db"

    # Comma separated list, because an environment variable is a single string.
    # Default is the frontend dev server of this project (Vite).
    cors_origins: str = "http://localhost:5173"

    # Upper limit in seconds for one database call before we give up.
    db_timeout_seconds: float = 5.0

    # Set to true to see the generated SQL in the logs (never in production).
    db_echo: bool = False

    @property
    def allowed_origins(self) -> list[str]:
        """Return CORS origins as a clean list of strings."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Build the settings once per process and reuse them.

    `lru_cache` on a no-argument function is the usual Python idiom for a
    singleton. Tests call `create_app(Settings(...))` directly and skip this.
    """
    return Settings()
