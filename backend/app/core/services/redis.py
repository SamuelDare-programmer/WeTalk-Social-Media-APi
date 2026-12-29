import asyncio
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import redis.asyncio as redis
from app.core.auth.utils import create_url_safe_token, decode_url_safe_token, hash_token
from app.core.config import settings
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)

JTI_EXPIRY = settings.JTI_EXPIRY
_BLOCKLIST_PREFIX = "blocklist:"
_WS_TICKET_PREFIX = "ws_ticket:"

pool: Optional[redis.ConnectionPool] = None
_pool_loop: Optional[asyncio.AbstractEventLoop] = None
_client: Optional[redis.Redis] = None


def _build_pool() -> redis.ConnectionPool:
    return redis.ConnectionPool.from_url(
        settings.redis_url,
        decode_responses=True,
        max_connections=10,
        socket_timeout=5,
        health_check_interval=30,
    )


def get_redis_client() -> redis.Redis:
    """Return an async Redis client bound to the current running event loop."""
    global pool, _pool_loop, _client
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if _client is None or (current_loop is not None and _pool_loop is not current_loop):
        pool = _build_pool()
        _pool_loop = current_loop
        _client = redis.Redis(connection_pool=pool)
    return _client


# Backwards-compatible module-level attribute; prefers get_redis_client() inside async code.
pool = _build_pool()
token_blocklist = redis.Redis(connection_pool=pool)


async def ping_redis() -> bool:
    """Check Redis connectivity without raising or leaking secrets."""
    try:
        client = get_redis_client()
        return bool(await client.ping())
    except Exception as exc:
        logger.warning("Redis ping failed: %s", type(exc).__name__)
        return False


async def add_jti_to_blocklist(jti: str, ttl: int | None = None) -> bool:
    """Revoke a JWT ID in Redis with explicit TTL."""
    if not jti:
        return False
    expiry = ttl if ttl is not None and ttl > 0 else settings.JTI_EXPIRY
    try:
        client = get_redis_client()
        await client.set(name=f"{_BLOCKLIST_PREFIX}{jti}", value="1", ex=expiry)
        return True
    except Exception as exc:
        logger.error("Redis error adding jti to blocklist: %s", type(exc).__name__)
        return False


async def jti_in_blocklist(jti: str) -> bool:
    """Return True if jti is revoked, failing closed when REDIS_FAIL_CLOSED is enabled."""
    if not jti:
        return True
    try:
        client = get_redis_client()
        val = await client.get(f"{_BLOCKLIST_PREFIX}{jti}")
        return val is not None
    except Exception as exc:
        logger.warning(
            "Redis error checking blocklist (%s); fail_closed=%s",
            type(exc).__name__,
            settings.REDIS_FAIL_CLOSED,
        )
        return settings.REDIS_FAIL_CLOSED


async def create_ws_ticket(user_id: str, ttl: int = 60) -> str:
    """Create a short-lived, single-use WebSocket auth ticket."""
    uid = str(user_id)
    ticket = secrets.token_urlsafe(32)
    try:
        client = get_redis_client()
        await client.set(name=f"{_WS_TICKET_PREFIX}{ticket}", value=uid, ex=ttl)
        return ticket
    except Exception as exc:
        logger.warning("Redis unavailable while issuing WS ticket: %s", type(exc).__name__)
        if settings.ENVIRONMENT in {"development", "test"} or not settings.REDIS_FAIL_CLOSED:
            return create_url_safe_token(
                {"sub": uid, "nonce": secrets.token_urlsafe(16)},
                purpose="ws_ticket",
            )
        raise RuntimeError("WebSocket ticket service unavailable") from exc


async def _consume_hmac_ws_ticket(ticket: str, ttl: int = 60) -> Optional[str]:
    token_data = decode_url_safe_token(ticket, expected_purpose="ws_ticket", max_age=ttl)
    if not token_data:
        return None
    user_id = token_data.get("sub")
    if not user_id:
        return None

    from app.core.db.models import UsedToken

    try:
        await UsedToken(
            token_hash=hash_token(ticket),
            purpose="ws_ticket",
            expires_at=datetime.now(timezone.utc) + timedelta(seconds=ttl + 60),
        ).insert()
    except DuplicateKeyError:
        logger.warning("Rejected replayed HMAC WS ticket")
        return None
    except Exception as exc:
        logger.error("Failed to record consumed HMAC WS ticket: %s", type(exc).__name__)
        return None
    return str(user_id)


async def consume_ws_ticket(ticket: str, ttl: int = 60) -> Optional[str]:
    """Atomically consume a single-use WS ticket via Redis GETDEL (with dev/test UsedToken fallback)."""
    if not ticket or not isinstance(ticket, str):
        return None

    redis_failed = False
    try:
        client = get_redis_client()
        user_id = await client.getdel(f"{_WS_TICKET_PREFIX}{ticket}")
        if user_id is not None:
            return str(user_id)
    except Exception as exc:
        redis_failed = True
        logger.warning("Redis unavailable while consuming WS ticket: %s", type(exc).__name__)

    # Allow signed HMAC single-use fallback only when Redis is unreachable in dev/test
    # (or if Redis is disabled / fail-open), or if the ticket itself is an HMAC token issued during fallback.
    is_signed_token = "." in ticket
    if (redis_failed or is_signed_token) and (
        settings.ENVIRONMENT in {"development", "test"} or not settings.REDIS_FAIL_CLOSED
    ):
        return await _consume_hmac_ws_ticket(ticket, ttl=ttl)

    return None