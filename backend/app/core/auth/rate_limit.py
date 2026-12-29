import logging
import time
from collections import deque
from typing import Callable, Deque, Dict

from fastapi import Request

from app.core.config import settings
from app.core.errors import RateLimitExceededException
from app.core.services.redis import get_redis_client

logger = logging.getLogger(__name__)

# Bounded in-memory sliding window fallback used only in dev/test (or when fail-open)
_MEMORY_WINDOWS: Dict[str, Deque[float]] = {}
_MAX_MEMORY_KEYS = 10000


def _check_memory_limit(key: str, max_requests: int, window_seconds: int) -> None:
    now = time.monotonic()
    cutoff = now - window_seconds

    if len(_MEMORY_WINDOWS) >= _MAX_MEMORY_KEYS and key not in _MEMORY_WINDOWS:
        # Evict oldest expired entries to keep memory bounded
        expired = [k for k, dq in _MEMORY_WINDOWS.items() if not dq or dq[-1] <= cutoff]
        for k in expired:
            _MEMORY_WINDOWS.pop(k, None)
        if len(_MEMORY_WINDOWS) >= _MAX_MEMORY_KEYS:
            _MEMORY_WINDOWS.pop(next(iter(_MEMORY_WINDOWS)), None)

    dq = _MEMORY_WINDOWS.setdefault(key, deque())
    while dq and dq[0] <= cutoff:
        dq.popleft()

    if len(dq) >= max_requests:
        raise RateLimitExceededException(
            f"Too many requests. Please try again in {window_seconds} seconds."
        )
    dq.append(now)


async def check_rate_limit(
    key_prefix: str, identifier: str, max_requests: int, window_seconds: int
) -> None:
    """Imperative rate-limit helper backed by Redis INCR+EXPIRE with dev/test memory fallback."""
    key = f"rl:{key_prefix}:{identifier}"
    try:
        client = get_redis_client()
        count = await client.incr(key)
        if count == 1:
            await client.expire(key, window_seconds)
        elif await client.ttl(key) < 0:
            await client.expire(key, window_seconds)
        if count > max_requests:
            raise RateLimitExceededException(
                f"Too many requests. Please try again in {window_seconds} seconds."
            )
        return
    except RateLimitExceededException:
        raise
    except Exception as exc:
        logger.warning(
            "Redis unavailable for rate limiter (%s); env=%s fail_closed=%s",
            type(exc).__name__,
            settings.ENVIRONMENT,
            settings.REDIS_FAIL_CLOSED,
        )
        if settings.ENVIRONMENT in {"development", "test"} or not settings.REDIS_FAIL_CLOSED:
            _check_memory_limit(key, max_requests, window_seconds)
            return
        raise RateLimitExceededException(
            "Rate limiting service temporarily unavailable. Please try again shortly."
        ) from exc


def rate_limit(key_prefix: str, max_requests: int, window_seconds: int) -> Callable:
    """Async FastAPI dependency factory for endpoint rate limiting."""

    async def _rate_limit_dependency(request: Request) -> None:
        client_host = request.client.host if request.client else "unknown"
        await check_rate_limit(key_prefix, client_host, max_requests, window_seconds)

    return _rate_limit_dependency
