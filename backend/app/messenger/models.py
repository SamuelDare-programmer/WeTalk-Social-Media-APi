from datetime import datetime, timezone
from typing import List, Optional

from app.posts.models import Media
from beanie import Document, Link
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Conversation(Document):
    # List of User IDs in this chat
    participants: List[str]
    # Deterministic sorted key for 1-on-1 chats to prevent duplicates under concurrency
    participants_key: Optional[str] = None

    # Metadata
    is_group: bool = False
    group_name: Optional[str] = None
    group_avatar: Optional[str] = None

    last_message_at: datetime = Field(default_factory=_utc_now)
    last_message_preview: Optional[str] = None

    # Users who have pinned this conversation
    pinned_by: List[str] = Field(default_factory=list)

    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "conversations"
        indexes = [
            IndexModel([("participants", ASCENDING), ("last_message_at", DESCENDING)]),
            IndexModel([("participants_key", ASCENDING)], unique=True, sparse=True),
        ]


class Message(Document):
    conversation_id: str
    sender_id: str

    content: Optional[str] = None
    media: Optional[Link[Media]] = None

    # Read receipts (list of user_ids who saw it)
    read_by: List[str] = Field(default_factory=list)

    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "messages"
        indexes = [
            IndexModel([("conversation_id", ASCENDING), ("created_at", ASCENDING)]),
            IndexModel([("conversation_id", ASCENDING), ("created_at", DESCENDING)]),
        ]
