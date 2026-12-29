import uuid
from datetime import datetime, timezone
from typing import Optional

from beanie import Document
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class PostLike(Document):
    post_id: str
    user_id: str
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "post_likes"
        indexes = [
            IndexModel([("post_id", ASCENDING), ("user_id", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
        ]


class Comment(Document):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, alias="_id")
    post_id: str
    user_id: str
    parent_id: Optional[uuid.UUID] = None
    content: str = Field(..., max_length=2200)
    reply_count: int = 0
    like_count: int = 0
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)
    is_deleted: bool = False

    class Settings:
        name = "comments"
        indexes = [
            IndexModel([("post_id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("parent_id", ASCENDING), ("created_at", ASCENDING)]),
        ]


class Bookmark(Document):
    user_id: str
    post_id: str
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "bookmarks"
        indexes = [
            IndexModel([("user_id", ASCENDING), ("post_id", ASCENDING)], unique=True),
            IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)]),
        ]


class CommentLike(Document):
    comment_id: str
    user_id: str
    created_at: datetime = Field(default_factory=_utc_now)

    class Settings:
        name = "comment_likes"
        indexes = [
            IndexModel([("user_id", ASCENDING), ("comment_id", ASCENDING)], unique=True),
            IndexModel([("comment_id", ASCENDING)]),
        ]