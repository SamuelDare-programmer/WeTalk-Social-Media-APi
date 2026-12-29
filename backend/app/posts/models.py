from datetime import datetime, timezone
from enum import Enum
from typing import List, Optional

from beanie import Document, Link
from pydantic import Field
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.discovery.models import Location

# --- Enums ---

class MediaType(str, Enum):
    IMAGE = "image"
    VIDEO = "video"

class MediaStatus(str, Enum):
    PENDING = "PENDING"   # Created in DB, waiting for upload
    ACTIVE = "ACTIVE"     # Successfully uploaded and public
    FAILED = "FAILED"     # Upload failed

# --- Database Models ---

class Media(Document):
    """
    Represents a media file (Image/Video).
    Tracks the lifecycle from local intent -> Google Drive Upload.
    """
    owner_id: str 
    status: MediaStatus = MediaStatus.PENDING

    file_type: MediaType          # Enum: "image" or "video"
    filename: str
    media_type: str               # MIME type, e.g., "image/png"
    
    # The Google Drive File ID (Important for deletions/management)
    public_id: str
    
    # Public View Link (What the frontend displays)
    view_link: str
    thumbnail_url: Optional[str] = None
    # # Direct Download Link (Good for certain <video> tags)
    # download_link: Optional[str] = None

    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    @property
    def hls_url(self) -> str:
        if self.file_type == MediaType.VIDEO and self.public_id:
            from app.core.media.cloudinary_utils import generate_hls_url
            return generate_hls_url(self.public_id)
        return ""

    @property
    def optimized_url(self) -> str:
        if self.file_type == MediaType.VIDEO and self.public_id:
            from app.core.media.cloudinary_utils import generate_optimized_mp4_url
            return generate_optimized_mp4_url(self.public_id)
        return self.view_link

    def get_thumbnail_url(self) -> str:
        if self.thumbnail_url:
            return self.thumbnail_url
        if self.file_type == MediaType.VIDEO and self.public_id:
            from app.core.media.cloudinary_utils import generate_thumbnail_url
            return generate_thumbnail_url(self.public_id)
        return self.view_link

    class Settings:
        name = "media"
        indexes = [
            IndexModel([("owner_id", ASCENDING)]),
        ]


# # Optional: Embedded model for Location to be extensible later
# class LocationData(BaseModel):
#     name: str
#     lat: Optional[float] = None
#     lng: Optional[float] = None


class Post(Document):
    owner_id: str
    caption: Optional[str] = Field(None, max_length=2200)
    tags: List[str] = Field(default_factory=list)
    location: Optional[Link[Location]] = None
    
    # List of media items (Good for carousels)
    media: List[Link[Media]] = Field(default_factory=list)
    
    # Counters for fast feed generation
    likes_count: int = 0
    comments_count: int = 0
    share_count: int = 0
    original_post: Optional[Link["Post"]] = None
    
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Settings:
        name = "posts"
        # Indexes for chronological feed, profile, location, and explore fetching
        indexes = [
            IndexModel([("created_at", DESCENDING)]),
            IndexModel([("owner_id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("location.$id", ASCENDING), ("created_at", DESCENDING)]),
            IndexModel([("likes_count", DESCENDING), ("comments_count", DESCENDING), ("created_at", DESCENDING)]),
        ]