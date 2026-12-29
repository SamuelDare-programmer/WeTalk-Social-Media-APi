from typing import Optional

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core import errors
from app.core.auth import utils
from app.core.db.models import User
from app.core.services.redis import consume_ws_ticket, jti_in_blocklist

from .service import UserService

user_service = UserService()


class TokenBearer(HTTPBearer):
    def __init__(self, auto_error: bool = True):
        super().__init__(auto_error=auto_error)

    async def __call__(self, request: Request) -> dict:
        creds: Optional[HTTPAuthorizationCredentials] = await super().__call__(request)
        if creds is None or not creds.credentials:
            raise errors.InvalidToken()

        token_data = utils.decode_access_token(creds.credentials)
        if token_data is None:
            raise errors.InvalidToken()

        if not isinstance(token_data.get("refresh"), bool):
            raise errors.InvalidToken()

        self.verify_token_data(token_data)

        if await jti_in_blocklist(token_data["jti"]):
            raise errors.InvalidToken("Token has been revoked")

        return token_data

    def verify_token_data(self, token_data: dict) -> None:
        raise NotImplementedError("Please override this method")


class AccessTokenBearer(TokenBearer):
    def verify_token_data(self, token_data: dict) -> None:
        if token_data.get("refresh") is not False:
            raise errors.AccessTokenException()


class RefreshTokenBearer(TokenBearer):
    def verify_token_data(self, token_data: dict) -> None:
        if token_data.get("refresh") is not True:
            raise errors.RefreshTokenException()


async def get_current_user(token_data: dict = Depends(AccessTokenBearer())) -> User:
    user = await user_service.get_user_by_id(token_data["sub"])
    if not user:
        raise errors.InvalidToken("User no longer exists")
    if not user.is_verified:
        raise errors.EmailNotVerifiedException()
    if token_data.get("tv", 0) != user.token_version:
        raise errors.InvalidToken("Token has been revoked")
    return user


async def get_current_user_ws(
    token: Optional[str] = None,
    ticket: Optional[str] = None,
    allow_bearer_fallback: bool = False,
) -> Optional[User]:
    """
    WebSocket authentication helper.
    Prefers short-lived single-use WS tickets via `consume_ws_ticket(ticket)`.
    Legacy bearer JWT fallback is disabled unless `allow_bearer_fallback=True`.
    """
    if ticket:
        user_id = await consume_ws_ticket(ticket)
        if not user_id:
            return None
        user = await user_service.get_user_by_id(user_id)
        if not user or not user.is_verified:
            return None
        return user

    if token and allow_bearer_fallback:
        token_data = utils.decode_access_token(token)
        if not token_data or token_data.get("refresh") is not False:
            return None
        if await jti_in_blocklist(token_data["jti"]):
            return None
        user = await user_service.get_user_by_id(token_data["sub"])
        if not user or not user.is_verified:
            return None
        if token_data.get("tv", 0) != user.token_version:
            return None
        return user

    return None