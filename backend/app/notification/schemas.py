from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict

from .models import NotificationType


class NotificationActor(BaseModel):
    id: str
    username: str
    avatar_url: Optional[str] = None


class NotificationResponse(BaseModel):
    id: str
    type: NotificationType
    actor: NotificationActor
    target_id: Optional[str] = None
    metadata: Dict[str, Any]
    is_read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class NotificationListResponse(BaseModel):
    items: List[NotificationResponse]
    unread_count: int
