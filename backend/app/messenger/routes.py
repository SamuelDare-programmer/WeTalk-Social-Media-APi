import logging
from typing import List, Optional

from app.core.auth.dependencies import get_current_user, get_current_user_ws
from app.core.db.models import User
from app.messenger.schemas import (
    ConversationResponse,
    MessageResponse,
    SendMessageRequest,
    StartConversationRequest,
)
from app.messenger.service import (
    MAX_WS_FRAME_BYTES,
    MessengerService,
    is_ws_origin_allowed,
    manager,
)
from beanie import PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, Query, Response, WebSocket, WebSocketDisconnect, status

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/conversations", tags=["Messenger"])

_WS_1009 = getattr(status, "WS_1009_MESSAGE_TOO_BIG", 1009)


# --- REST Endpoints ---


@router.post("/", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
async def start_conversation(
    req: StartConversationRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Start a new chat (1-on-1 or Group).
    If 1-on-1 exists, returns existing conversation.
    """
    uid = str(current_user.id)
    conv = await MessengerService.start_conversation(uid, req)

    other_ids = [pid for pid in conv.participants if pid != uid]
    p_ids: List[PydanticObjectId] = []
    for pid in other_ids:
        try:
            p_ids.append(PydanticObjectId(pid))
        except (InvalidId, TypeError, ValueError):
            continue

    display_participants = []
    if p_ids:
        users = await User.find(In(User.id, p_ids)).to_list()
        display_participants = [
            {
                "user_id": str(u.id),
                "username": u.username,
                "avatar_url": u.avatar_url,
            }
            for u in users
        ]

    return ConversationResponse(
        _id=str(conv.id),
        participants=display_participants,
        last_message=conv.last_message_preview,
        last_message_at=conv.last_message_at,
        is_group=conv.is_group,
        group_name=conv.group_name,
        unread_count=0,
        is_pinned=(uid in (conv.pinned_by or [])),
    )


@router.get("/", response_model=List[ConversationResponse])
async def get_inbox(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get paginated conversations for the current user."""
    return await MessengerService.get_inbox(str(current_user.id), limit=limit, offset=offset)


@router.get("/{conversation_id}/messages", response_model=List[MessageResponse])
async def get_chat_history(
    conversation_id: str,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get paginated message history for a conversation."""
    return await MessengerService.get_messages(
        conversation_id, str(current_user.id), limit=limit, offset=offset
    )


@router.post(
    "/{conversation_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    conversation_id: str,
    req: SendMessageRequest,
    current_user: User = Depends(get_current_user),
):
    """Send a message via REST (triggers WebSocket broadcast)."""
    return await MessengerService.send_message(str(current_user.id), conversation_id, req)


@router.post("/{conversation_id}/read", status_code=status.HTTP_200_OK)
async def mark_conversation_read(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
):
    """Mark all unread messages in a conversation as read by the current user."""
    return await MessengerService.mark_conversation_read(
        str(current_user.id), conversation_id
    )


@router.patch("/{conversation_id}/pin")
async def toggle_pin(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
):
    """Toggle pin status for a conversation."""
    is_pinned = await MessengerService.toggle_pin(str(current_user.id), conversation_id)
    return {"is_pinned": is_pinned}


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete a conversation. If all participants delete it, the data is wiped."""
    await MessengerService.delete_conversation(str(current_user.id), conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/{conversation_id}/messages/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_message(
    conversation_id: str,
    message_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete a specific message owned by the current user."""
    await MessengerService.delete_message(
        str(current_user.id), conversation_id, message_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- WebSocket Endpoint ---


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    ticket: Optional[str] = Query(default=None),
):
    """
    Real-time connection for internal messaging.
    Authenticate via short-lived single-use query param `ticket`.
    """
    if not is_ws_origin_allowed(websocket):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    if not ticket:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user = await get_current_user_ws(ticket=ticket)
    if not user:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user_id = str(user.id)
    connected = await manager.connect(user_id, websocket)
    if not connected:
        return

    try:
        while True:
            data = await websocket.receive_text()
            if len(data.encode("utf-8")) > MAX_WS_FRAME_BYTES:
                await websocket.close(code=_WS_1009)
                break
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning(
            "Messenger WS error for user_id=%s: %s", user_id, type(exc).__name__
        )
    finally:
        manager.disconnect(user_id, websocket)
