"""One error shape for the whole API.

Every failure answers with:

    {"error": {"code": "...", "message": "...", "details": ...}}

`code` is stable and safe for the frontend to switch on. `message` is for humans.
`details` is a list of field problems for validation errors, otherwise null.
Stack traces and SQL go to the log only.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

# Stable error codes. Add new ones here; never rename an existing one without an Issue.
VALIDATION_ERROR = "VALIDATION_ERROR"
PROJECT_NOT_FOUND = "PROJECT_NOT_FOUND"
ROUTE_NOT_FOUND = "ROUTE_NOT_FOUND"
METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
DATABASE_UNAVAILABLE = "DATABASE_UNAVAILABLE"
DATABASE_TIMEOUT = "DATABASE_TIMEOUT"
INTERNAL_ERROR = "INTERNAL_ERROR"


class AppError(Exception):
    """An expected failure. Raise it anywhere; a handler turns it into a response."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def error_response(
    status_code: int,
    code: str,
    message: str,
    details: Any = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "details": details}},
    )


async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
    # 5xx is our fault, so log it with the stack; 4xx is the caller's, so log a line.
    if exc.status_code >= 500:
        logger.error("app_error", extra={"code": exc.code, "status": exc.status_code})
    else:
        logger.info("client_error", extra={"code": exc.code, "status": exc.status_code})
    return error_response(exc.status_code, exc.code, exc.message, exc.details)


async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    details = [
        {
            "field": ".".join(str(part) for part in error["loc"][1:]) or str(error["loc"][0]),
            "message": error["msg"],
        }
        for error in exc.errors()
    ]
    return error_response(422, VALIDATION_ERROR, "Request validation failed", details)


async def handle_http_exception(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    codes = {404: ROUTE_NOT_FOUND, 405: METHOD_NOT_ALLOWED}
    code = codes.get(exc.status_code, "HTTP_ERROR")
    message = str(exc.detail) if exc.detail else "Request failed"
    return error_response(exc.status_code, code, message)


async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
    # Log the real cause; return a message that reveals nothing about internals.
    logger.exception("unhandled_error")
    return error_response(500, INTERNAL_ERROR, "Unexpected server error")


def register_exception_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, handle_app_error)
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(StarletteHTTPException, handle_http_exception)
    app.add_exception_handler(Exception, handle_unexpected_error)
