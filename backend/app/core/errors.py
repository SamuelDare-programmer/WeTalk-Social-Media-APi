import logging
from typing import Any, Callable, Optional

from bson.errors import InvalidId
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pymongo.errors import DuplicateKeyError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

_HTTP_413 = getattr(status, "HTTP_413_CONTENT_TOO_LARGE", 413)
_HTTP_422 = getattr(status, "HTTP_422_UNPROCESSABLE_CONTENT", 422)


class AuraException(Exception):
    """Base exception for Aura application."""


# Backwards-compatibility alias for any legacy references
WeTalkException = AuraException


class UserNotUpdated(AuraException):
    """Exception raised when a user update operation fails."""


class AccessTokenException(AuraException):
    """Exception raised when a refresh token is provided where an access token is required."""


class RefreshTokenException(AuraException):
    """Exception raised when an access token is provided where a refresh token is required."""


class InvalidToken(AuraException):
    """Exception raised for invalid, expired, or revoked tokens."""


class InvalidCredentials(AuraException):
    """Exception raised for invalid user credentials."""


class UserNotFoundException(AuraException):
    """Exception raised when a user is not found."""


class UserAlreadyExistsException(AuraException):
    """Exception raised when attempting to create a user that already exists."""


class EmailNotVerifiedException(AuraException):
    """Exception raised when a user's email is not verified."""

    def __init__(self, email: Optional[str] = None):
        self.email = email
        super().__init__("Email not verified")


class PostNotFoundException(AuraException):
    """Exception raised when a post is not found."""


class CommentNotFoundException(AuraException):
    """Exception raised when a comment is not found."""


class MediaValidationException(AuraException):
    """Exception raised when media validation fails."""


class UnauthorizedActionException(AuraException):
    """Exception raised when a user is not authorized to perform an action."""


class ContentValidationException(AuraException):
    """Exception raised when content validation fails (empty, profanity, etc)."""


class SelfOperationException(AuraException):
    """Exception raised when a user tries to perform an operation on themselves (follow/block)."""


class RelationshipNotFoundException(AuraException):
    """Exception raised when a relationship (follow/block) is not found."""


class PrivacyException(AuraException):
    """Exception raised when privacy settings prevent an action."""


class StoryNotFoundException(AuraException):
    """Exception raised when a story is not found."""


class FileSizeLimitException(AuraException):
    """Exception raised when a file exceeds the size limit."""


class ConversationNotFoundException(AuraException):
    """Exception raised when a conversation is not found."""


class InvalidInputException(AuraException):
    """Exception raised when request input fails domain validation."""


class RateLimitExceededException(AuraException):
    """Exception raised when a client exceeds a rate limit."""


def create_exception_handler(
    status_code: int, initial_detail: dict[str, Any]
) -> Callable[[Request, Exception], Any]:
    async def exception_handler(request: Request, exc: Exception) -> JSONResponse:
        content = initial_detail.copy()
        if exc.args and isinstance(exc.args[0], str):
            content["message"] = exc.args[0]
        if getattr(exc, "email", None):
            content["email"] = getattr(exc, "email")
        return JSONResponse(content=content, status_code=status_code)

    return exception_handler


def _sanitize_validation_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    sanitized: list[dict[str, Any]] = []
    for err in errors:
        entry: dict[str, Any] = {
            "loc": err.get("loc", ()),
            "msg": str(err.get("msg", "Invalid value")),
            "type": str(err.get("type", "value_error")),
        }
        sanitized.append(entry)
    return sanitized


def register_exceptions(app: FastAPI) -> None:
    app.add_exception_handler(
        UserNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "User not found",
                "error_code": "user_not_found",
                "resolution": "Check the user ID and try again",
            },
        ),
    )
    app.add_exception_handler(
        UserAlreadyExistsException,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "User already exists",
                "error_code": "user_already_exists",
                "resolution": "Use a different email or username",
            },
        ),
    )
    app.add_exception_handler(
        InvalidToken,
        create_exception_handler(
            status_code=status.HTTP_401_UNAUTHORIZED,
            initial_detail={
                "message": "Invalid or expired token",
                "error_code": "invalid_token",
                "resolution": "Please login again or provide a valid token",
            },
        ),
    )
    app.add_exception_handler(
        EmailNotVerifiedException,
        create_exception_handler(
            status_code=status.HTTP_403_FORBIDDEN,
            initial_detail={
                "message": "Email not verified",
                "error_code": "email_not_verified",
                "resolution": "Please verify your email to proceed",
            },
        ),
    )
    app.add_exception_handler(
        UserNotUpdated,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "User update failed",
                "error_code": "user_not_updated",
                "resolution": "Check the provided data and try again",
            },
        ),
    )
    app.add_exception_handler(
        InvalidCredentials,
        create_exception_handler(
            status_code=status.HTTP_401_UNAUTHORIZED,
            initial_detail={
                "message": "Invalid credentials",
                "error_code": "invalid_credentials",
                "resolution": "Please check your username and password",
            },
        ),
    )
    app.add_exception_handler(
        AccessTokenException,
        create_exception_handler(
            status_code=status.HTTP_401_UNAUTHORIZED,
            initial_detail={
                "message": "Access token required",
                "error_code": "access_token_required",
                "resolution": "Please provide a valid Access Token",
            },
        ),
    )
    app.add_exception_handler(
        RefreshTokenException,
        create_exception_handler(
            status_code=status.HTTP_401_UNAUTHORIZED,
            initial_detail={
                "message": "Refresh token required",
                "error_code": "refresh_token_required",
                "resolution": "Please provide a valid Refresh Token",
            },
        ),
    )
    app.add_exception_handler(
        PostNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "Post not found",
                "error_code": "post_not_found",
                "resolution": "Check the post ID",
            },
        ),
    )
    app.add_exception_handler(
        CommentNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "Comment not found",
                "error_code": "comment_not_found",
                "resolution": "Check the comment ID",
            },
        ),
    )
    app.add_exception_handler(
        MediaValidationException,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "Media validation failed",
                "error_code": "media_validation_error",
                "resolution": "Ensure media exists, belongs to you, and is active",
            },
        ),
    )
    app.add_exception_handler(
        UnauthorizedActionException,
        create_exception_handler(
            status_code=status.HTTP_403_FORBIDDEN,
            initial_detail={
                "message": "Action forbidden",
                "error_code": "unauthorized_action",
                "resolution": "You do not have permission to perform this action",
            },
        ),
    )
    app.add_exception_handler(
        ContentValidationException,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "Content validation failed",
                "error_code": "content_validation_error",
                "resolution": "Check your input content",
            },
        ),
    )
    app.add_exception_handler(
        SelfOperationException,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "Invalid operation on self",
                "error_code": "self_operation_error",
                "resolution": "You cannot perform this action on yourself",
            },
        ),
    )
    app.add_exception_handler(
        RelationshipNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "Relationship not found",
                "error_code": "relationship_not_found",
                "resolution": "The requested relationship does not exist",
            },
        ),
    )
    app.add_exception_handler(
        PrivacyException,
        create_exception_handler(
            status_code=status.HTTP_403_FORBIDDEN,
            initial_detail={
                "message": "Privacy settings prevent this action",
                "error_code": "privacy_error",
                "resolution": "The user's privacy settings do not allow this",
            },
        ),
    )
    app.add_exception_handler(
        StoryNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "Story not found",
                "error_code": "story_not_found",
                "resolution": "Check the story ID",
            },
        ),
    )
    app.add_exception_handler(
        ConversationNotFoundException,
        create_exception_handler(
            status_code=status.HTTP_404_NOT_FOUND,
            initial_detail={
                "message": "Conversation not found",
                "error_code": "conversation_not_found",
                "resolution": "Check the conversation ID",
            },
        ),
    )
    app.add_exception_handler(
        FileSizeLimitException,
        create_exception_handler(
            status_code=_HTTP_413,
            initial_detail={
                "message": "File too large",
                "error_code": "file_too_large",
                "resolution": "Ensure the file is smaller than 30MB",
            },
        ),
    )
    app.add_exception_handler(
        InvalidInputException,
        create_exception_handler(
            status_code=status.HTTP_400_BAD_REQUEST,
            initial_detail={
                "message": "Invalid input",
                "error_code": "invalid_input",
                "resolution": "Check your request parameters and try again",
            },
        ),
    )
    app.add_exception_handler(
        RateLimitExceededException,
        create_exception_handler(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            initial_detail={
                "message": "Too many requests",
                "error_code": "rate_limit_exceeded",
                "resolution": "Please wait a moment and try again",
            },
        ),
    )

    @app.exception_handler(DuplicateKeyError)
    async def duplicate_key_handler(request: Request, exc: DuplicateKeyError) -> JSONResponse:
        logger.warning("Duplicate key conflict on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={
                "message": "A resource with the same unique value already exists",
                "error_code": "duplicate_resource",
            },
        )

    @app.exception_handler(InvalidId)
    async def invalid_id_handler(request: Request, exc: InvalidId) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={
                "message": "Invalid identifier format",
                "error_code": "invalid_id",
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=_HTTP_422,
            content={
                "message": "Validation failed",
                "error_code": "validation_error",
                "detail": _sanitize_validation_errors(list(exc.errors())),
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "message": detail,
                "error_code": f"http_{exc.status_code}",
                "detail": exc.detail,
            },
            headers=exc.headers,
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled exception on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "message": "An unexpected error occurred",
                "error_code": "internal_server_error",
            },
        )
