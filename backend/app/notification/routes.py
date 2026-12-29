import logging
from typing import Optional

from app.core.auth.dependencies import get_current_user, get_current_user_ws
from app.core.db.models import User
from fastapi import APIRouter, Depends, Query, Response, WebSocket, WebSocketDisconnect, status

from .schemas import NotificationListResponse
from .service import (
    MAX_WS_FRAME_BYTES,
    NotificationService,
    is_ws_origin_allowed,
    notification_manager,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/notifications", tags=["notifications"])
service = NotificationService()

_WS_1009 = getattr(status, "WS_1009_MESSAGE_TOO_BIG", 1009)


@router.get("", response_model=NotificationListResponse)
async def get_notifications(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    return await service.get_user_notifications(str(current_user.id), limit, offset)


@router.patch("/{notification_id}/read", status_code=status.HTTP_200_OK)
async def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
):
    await service.mark_as_read(notification_id, str(current_user.id))
    return {"message": "Notification marked as read"}


@router.post("/read-all", status_code=status.HTTP_200_OK)
async def mark_all_read(
    current_user: User = Depends(get_current_user),
):
    await service.mark_all_as_read(str(current_user.id))
    return {"message": "All notifications marked as read"}


@router.delete("/{notification_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_notification(
    notification_id: str,
    current_user: User = Depends(get_current_user),
):
    await service.delete_notification(notification_id, str(current_user.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.websocket("/ws")
async def notifications_websocket(
    websocket: WebSocket,
    ticket: Optional[str] = Query(default=None),
):
    """
    Real-time connection for notifications.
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
    connected = await notification_manager.connect(user_id, websocket)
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
            "Notification WS error for user_id=%s: %s", user_id, type(exc).__name__
        )
    finally:
        notification_manager.disconnect(user_id, websocket)
