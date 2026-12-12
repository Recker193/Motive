"""HTTP client for the local Rust render engine.

The engine listens on localhost only and speaks JSON. This module is the only
place that knows its URL and its error format, so routers can treat it like any
other service and keep the API's own ``{"detail", "code"}`` error shape.

Engine error (``{"error": {"code", "message"}}``) -> ``AppError`` with the
engine's message as ``detail`` and its code in lower case (``INVALID_INPUT``
becomes ``invalid_input``). An unreachable engine becomes
``503 engine_unavailable``; a 5xx from the engine becomes ``502`` so a broken
engine is not reported as a broken request.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import httpx

from app.config import get_settings
from app.core.errors import AppError

# The engine caps its request body at 20 MB and a render can take a moment, so
# the client waits considerably longer than a normal API call would.
DEFAULT_TIMEOUT_SECONDS = 10.0
UNREACHABLE_DETAIL = (
    "The render engine is not reachable. Start it from engine/ "
    f"(it listens on {get_settings().engine_url}) and try again."
)


class EngineClient:
    """Small typed wrapper around the engine's HTTP API."""

    def __init__(
        self,
        base_url: str,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        # ``transport`` lets the tests inject a fake engine without a socket.
        self._client = httpx.Client(
            base_url=base_url.rstrip("/"),
            timeout=timeout,
            transport=transport,
        )

    def render(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Composite layers. Returns ``{"image", "width", "height"}``."""
        return self._post("/v1/render", payload)

    def palette(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Extract dominant colours. Returns ``{"colors": [...]}``."""
        return self._post("/v1/palette", payload)

    def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            response = self._client.post(path, json=payload)
        except httpx.TimeoutException as exc:
            raise AppError(
                503,
                "The render engine did not answer in time.",
                "engine_unavailable",
            ) from exc
        except httpx.HTTPError as exc:
            raise AppError(503, UNREACHABLE_DETAIL, "engine_unavailable") from exc

        if response.status_code >= 400:
            raise _error_from_response(response)

        try:
            data = response.json()
        except ValueError:
            data = None
        if not isinstance(data, dict):
            raise AppError(
                502,
                "The render engine returned an invalid response.",
                "engine_error",
            )
        return data


def _error_from_response(response: httpx.Response) -> AppError:
    """Translate the engine's error shape, with a 502 fallback for 5xx."""
    try:
        body = response.json()
    except ValueError:
        body = None

    error = body.get("error") if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return AppError(
            502,
            f"The render engine failed with status {response.status_code}.",
            "engine_error",
        )

    raw_code = str(error.get("code") or "").strip()
    code = raw_code.lower() or "engine_error"
    message = str(error.get("message") or "").strip() or (
        "The render engine rejected the request."
    )
    # A 5xx describes the engine, not the caller, so the API answers 502.
    status = response.status_code if response.status_code < 500 else 502
    return AppError(status, message, code)


@lru_cache
def get_engine_client() -> EngineClient:
    """FastAPI dependency. Tests override this to inject a fake transport."""
    return EngineClient(get_settings().engine_url)
