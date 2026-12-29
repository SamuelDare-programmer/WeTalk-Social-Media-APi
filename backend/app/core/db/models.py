from datetime import datetime, timezone
from enum import Enum
from typing import Optional

from beanie import Document, Indexed
from pydantic import EmailStr, Field
from pymongo import ASCENDING, DESCENDING, IndexModel


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Document):
    username: str = Indexed(unique=True)
    email: EmailStr = Indexed(unique=True)
    password_hash: str
    first_name: str
    last_name: str
    middle_name: Optional[str] = None
    bio: Optional[str] = None
    avatar_url: Optional[str] = None
    created_at: datetime = Field(default_factory=_utc_now)
    is_verified: bool = False
    is_private: bool = False
    followers_count: int = 0
    following_count: int = 0
    token_version: int = 0
    role: str = "user"
    is_email_notifications_enabled: bool = True

    class Settings:
        name = "users"


class FollowStatus(str, Enum):
    ACTIVE = "active"
    PENDING = "pending"


class UserFollows(Document):
    follower_id: str
    following_id: str
    status: FollowStatus = FollowStatus.ACTIVE
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "user_follows"
        indexes = [
            IndexModel([("follower_id", ASCENDING), ("following_id", ASCENDING)], unique=True),
            IndexModel([("following_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("follower_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)]),
        ]


class UserBlocks(Document):
    blocker_id: str
    blocked_id: str
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "user_blocks"
        indexes = [
            IndexModel([("blocker_id", ASCENDING), ("blocked_id", ASCENDING)], unique=True),
            IndexModel([("blocked_id", ASCENDING)]),
        ]


class UsedToken(Document):
    """Stores hashes of consumed single-use tokens (verify_email, password_reset, email_change, ws_ticket)."""

    token_hash: str
    purpose: str
    expires_at: datetime
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "used_tokens"
        indexes = [
            IndexModel([("token_hash", ASCENDING)], unique=True),
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0),
        ]
