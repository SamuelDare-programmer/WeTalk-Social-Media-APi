import hashlib
import logging
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from pwdlib import PasswordHash

from app.core.config import settings

logger = logging.getLogger(__name__)

# Initialize Password Hasher (Argon2id recommended default)
pwd_context = PasswordHash.recommended()

# Used during login when an account does not exist to equalize verification timing
DUMMY_PASSWORD_HASH: str = pwd_context.hash("aura-constant-time-dummy-password-value")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False


def create_access_token(
    data: dict, expiry: timedelta | None = None, refresh: bool = False
) -> str:
    payload = data.copy()
    now = datetime.now(timezone.utc)
    if expiry is not None:
        expire = now + expiry
    else:
        minutes = (
            settings.REFRESH_TOKEN_EXPIRE_MINUTES
            if refresh
            else settings.ACCESS_TOKEN_EXPIRE_MINUTES
        )
        expire = now + timedelta(minutes=minutes)

    payload.update(
        {
            "exp": expire,
            "iat": now,
            "jti": str(uuid.uuid4()),
            "refresh": refresh,
        }
    )
    if "sub" in payload:
        payload["sub"] = str(payload["sub"])

    return jwt.encode(
        payload=payload,
        key=settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )


def decode_access_token(token: str) -> dict | None:
    try:
        token_data = jwt.decode(
            jwt=token,
            key=settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub", "refresh", "jti"]},
        )
        return token_data
    except jwt.PyJWTError as exc:
        logger.warning("JWT decode failed: %s", type(exc).__name__)
        return None


def _get_serializer(purpose: str) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        secret_key=settings.SECRET_KEY,
        salt=f"{settings.URL_SAFE_SERIALIZER_SALT}:{purpose}",
    )


def create_url_safe_token(data: dict, purpose: str) -> str:
    payload = {**data, "purpose": purpose}
    return _get_serializer(purpose).dumps(payload)


def decode_url_safe_token(
    token: str, expected_purpose: str, max_age: int = 1800
) -> dict | None:
    try:
        token_details = _get_serializer(expected_purpose).loads(token, max_age=max_age)
        if not isinstance(token_details, dict):
            return None
        if token_details.get("purpose") != expected_purpose:
            logger.warning("URL-safe token purpose mismatch for expected=%s", expected_purpose)
            return None
        return token_details
    except (BadSignature, SignatureExpired) as exc:
        logger.warning(
            "URL-safe token validation failed (purpose=%s): %s",
            expected_purpose,
            type(exc).__name__,
        )
        return None
    except Exception as exc:
        logger.warning(
            "Unexpected token decode error (purpose=%s): %s",
            expected_purpose,
            type(exc).__name__,
        )
        return None


def hash_token(token: str) -> str:
    """Return SHA-256 hex digest suitable for UsedToken storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
