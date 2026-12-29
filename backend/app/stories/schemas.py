from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

# --- Responses ---

class StoryViewerResponse(BaseModel):
    user_id: str
    username: str
    avatar_url: Optional[str] = None
    viewed_at: datetime


class StoryReactionResponse(BaseModel):
    user_id: str
    username: str
    avatar_url: Optional[str] = None
    emoji: str
    created_at: datetime


class StoryStatusResponse(BaseModel):
    status: str = "ok"


class StoryResponse(BaseModel):
    id: str
    owner_id: str
    media_url: str
    thumbnail_url: Optional[str] = None
    media_type: str
    caption: Optional[str] = None
    created_at: datetime
    expires_at: datetime
    views_count: Optional[int] = None

    # Optional: If the current user has viewed it
    viewed: bool = False

    model_config = ConfigDict(populate_by_name=True)


class StoryFeedItem(BaseModel):
    user_id: str
    username: str
    avatar_url: Optional[str] = None
    stories: List[StoryResponse]


# --- Requests ---

class CreateStoryRequest(BaseModel):
    media_id: str
    caption: Optional[str] = Field(None, max_length=500)
    # Default expiry is 24h, managed by backend, not frontend


class StoryReactionRequest(BaseModel):
    emoji: str = Field(..., min_length=1, max_length=16)

    @field_validator("emoji")
    @classmethod
    def strip_and_check_emoji(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("emoji cannot be blank")
        return cleaned
