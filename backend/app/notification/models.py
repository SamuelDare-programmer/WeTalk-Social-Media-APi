from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, Optional

from beanie import Document
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class NotificationType(str, Enum):
    FOLLOW = "follow"
    FOLLOW_REQUEST = "follow_request"
    LIKE = "like"
    COMMENT = "comment"
    MENTION = "mention"
    MESSAGE = "message"
    SHARE = "share"


class Notification(Document):
    recipient_id: str
    actor_id: str
    type: NotificationType
    target_id: Optional[str] = None  # ID of post, comment, or message
    metadata: Dict[str, Any] = Field(default_factory=dict)
    is_read: bool = False
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "notifications"
        indexes = [
            IndexModel([("recipient_id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel(
                [
                    ("recipient_id", ASCENDING),
                    ("is_read", ASCENDING),
                    ("created_at", DESCENDING),
                ]
            ),
            IndexModel([("created_at", ASCENDING)], expireAfterSeconds=7776000),
        ]
