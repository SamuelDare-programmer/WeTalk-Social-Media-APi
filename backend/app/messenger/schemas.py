from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# --- Responses ---


class MessageResponse(BaseModel):
    id: str = Field(alias="_id")
    conversation_id: str
    sender_id: str
    content: Optional[str] = None
    media_url: Optional[str] = None
    created_at: datetime
    is_me: bool = False  # Helper flag for frontend

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class ConversationResponse(BaseModel):
    id: str = Field(alias="_id")
    participants: List[dict]  # Simplified user objects
    last_message: Optional[str] = None
    last_message_at: datetime
    is_group: bool
    group_name: Optional[str] = None
    unread_count: int = 0
    is_pinned: bool = False

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


# --- Requests ---


class StartConversationRequest(BaseModel):
    participant_ids: List[str] = Field(..., min_length=1, max_length=50)
    group_name: Optional[str] = Field(default=None, max_length=100)

    @field_validator("group_name")
    @classmethod
    def clean_group_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class SendMessageRequest(BaseModel):
    content: Optional[str] = Field(default=None, max_length=4000)
    media_id: Optional[str] = None

    @model_validator(mode="after")
    def validate_content_or_media(self) -> "SendMessageRequest":
        if self.content is not None:
            cleaned = self.content.strip()
            self.content = cleaned or None
        if self.media_id is not None:
            cleaned_media = self.media_id.strip()
            self.media_id = cleaned_media or None
        if not self.content and not self.media_id:
            raise ValueError("Either content or media_id must be provided.")
        return self
