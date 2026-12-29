from datetime import datetime, timezone
from typing import Optional

from app.posts.models import Media
from beanie import Document, Link
from pydantic import Field
from pymongo import ASCENDING, IndexModel


class Story(Document):
    owner_id: str
    media: Link[Media]
    caption: Optional[str] = Field(None, max_length=500)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    expires_at: datetime
    
    # View counter (denormalized for performance)
    views_count: int = 0

    class Settings:
        name = "stories"
        indexes = [
            # Buffer 24h after expires_at so Celery beat deletes Cloudinary assets first; queries filter expires_at > now
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=86400),
            IndexModel([("owner_id", ASCENDING), ("created_at", -1)]),
        ]


class StoryView(Document):
    """
    Tracks who viewed which story to prevent duplicate views
    and allow "seen by" lists.
    """
    story_id: str
    viewer_id: str
    viewed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "story_views"
        indexes = [
            # Unique compound index to ensure 1 view per user per story
            IndexModel([("story_id", ASCENDING), ("viewer_id", ASCENDING)], unique=True),
            # TTL: Auto-clean after 48 hours
            IndexModel([("viewed_at", ASCENDING)], expireAfterSeconds=172800),
        ]
