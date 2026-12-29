import asyncio
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional

import redis.asyncio as aioredis
from app.core.auth.permissions import get_blocked_user_ids, is_blocked, parse_object_id
from app.core.config import settings
from app.core.db.models import User
from app.core.services.redis import get_redis_client
from beanie import PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId
from fastapi import HTTPException, WebSocket, status

from .models import Notification, NotificationType

logger = logging.getLogger(__name__)

MAX_CONNECTIONS_PER_USER = 5
MAX_WS_FRAME_BYTES = 16 * 1024
_PUBSUB_RETRY_COOLDOWN_SECONDS = 30.0
_NOTIFICATIONS_CHANNEL = "aura:ws:notifications"


def is_ws_origin_allowed(websocket: WebSocket) -> bool:
    """Validate WebSocket Origin header against settings.cors_origins when present."""
    origin = websocket.headers.get("origin")
    if not origin:
        return True
    normalized = origin.strip().rstrip("/").lower()
    allowed = {o.strip().rstrip("/").lower() for o in settings.cors_origins}
    return normalized in allowed


class RedisPubSubConnectionManager:
    """
    Manages WebSocket connections per user with per-user caps, dead-socket pruning,
    and Redis Pub/Sub fan-out across workers (with graceful local fallback if Redis
    is unreachable in dev/test).
    """

    def __init__(self, channel: str, max_connections_per_user: int = MAX_CONNECTIONS_PER_USER):
        self.channel = channel
        self.max_connections_per_user = max_connections_per_user
        self.active_connections: Dict[str, List[WebSocket]] = {}
        self._worker_id = str(uuid.uuid4())
        self._pubsub_task: Optional[asyncio.Task] = None
        self._last_sub_failure: float = 0.0

    async def connect(self, user_id: str, websocket: WebSocket) -> bool:
        uid = str(user_id)
        existing = self.active_connections.get(uid, [])
        if len(existing) >= self.max_connections_per_user:
            await websocket.close(
                code=status.WS_1008_POLICY_VIOLATION,
                reason="Too many active connections",
            )
            return False

        await websocket.accept()
        self.active_connections.setdefault(uid, []).append(websocket)
        self.ensure_listener()
        return True

    def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        uid = str(user_id)
        conns = self.active_connections.get(uid)
        if not conns:
            return
        if websocket in conns:
            conns.remove(websocket)
        if not conns:
            self.active_connections.pop(uid, None)

    def ensure_listener(self) -> None:
        if self._pubsub_task is not None and not self._pubsub_task.done():
            return
        if (
            self._last_sub_failure > 0.0
            and (time.monotonic() - self._last_sub_failure) < _PUBSUB_RETRY_COOLDOWN_SECONDS
        ):
            return
        try:
            loop = asyncio.get_running_loop()
            self._pubsub_task = loop.create_task(self._listener_loop())
        except RuntimeError:
            pass

    async def _listener_loop(self) -> None:
        sub_client: Optional[aioredis.Redis] = None
        pubsub = None
        try:
            sub_client = aioredis.from_url(
                settings.redis_url,
                decode_responses=True,
                health_check_interval=30,
            )
            pubsub = sub_client.pubsub()
            await pubsub.subscribe(self.channel)
            self._last_sub_failure = 0.0

            async for raw_message in pubsub.listen():
                if raw_message.get("type") != "message":
                    continue
                data_str = raw_message.get("data")
                if not isinstance(data_str, str):
                    continue
                try:
                    envelope = json.loads(data_str)
                except (TypeError, ValueError):
                    continue
                if envelope.get("origin") == self._worker_id:
                    continue
                target_user_id = envelope.get("user_id")
                payload = envelope.get("payload")
                if target_user_id and isinstance(payload, dict):
                    await self._deliver_local(str(target_user_id), payload)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self._last_sub_failure = time.monotonic()
            logger.warning(
                "Redis Pub/Sub listener stopped on channel=%s (%s); using local delivery",
                self.channel,
                type(exc).__name__,
            )
        finally:
            if pubsub is not None:
                try:
                    await pubsub.unsubscribe(self.channel)
                except Exception:
                    pass
                try:
                    await pubsub.aclose()
                except Exception:
                    pass
            if sub_client is not None:
                try:
                    await sub_client.aclose()
                except Exception:
                    pass
            self._pubsub_task = None

    async def _deliver_local(self, user_id: str, message: dict) -> None:
        conns = list(self.active_connections.get(str(user_id), []))
        if not conns:
            return
        dead: List[WebSocket] = []
        for connection in conns:
            try:
                await connection.send_json(message)
            except Exception:
                dead.append(connection)
        for socket in dead:
            self.disconnect(user_id, socket)

    async def send_personal_message(self, message: dict, user_id: str) -> None:
        uid = str(user_id)
        # Deliver immediately to local sockets to avoid subscribe-race or Redis-outage loss.
        await self._deliver_local(uid, message)

        envelope = json.dumps(
            {"origin": self._worker_id, "user_id": uid, "payload": message},
            default=str,
        )
        try:
            client = get_redis_client()
            await client.publish(self.channel, envelope)
        except Exception as exc:
            logger.warning(
                "Redis Pub/Sub publish failed on channel=%s (%s); delivered locally only",
                self.channel,
                type(exc).__name__,
            )


class NotificationConnectionManager(RedisPubSubConnectionManager):
    """WebSocket connection manager for real-time notifications."""


notification_manager = NotificationConnectionManager(channel=_NOTIFICATIONS_CHANNEL)


def _normalize_metadata(metadata: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    meta: Dict[str, Any] = dict(metadata or {})
    if "content" in meta and meta["content"] is not None:
        meta["content"] = str(meta["content"])[:50]
        if "preview" not in meta or meta["preview"] is None:
            meta["preview"] = meta["content"]
    if "preview" in meta and meta["preview"] is not None:
        meta["preview"] = str(meta["preview"])[:50]
        if "content" not in meta or meta["content"] is None:
            meta["content"] = meta["preview"]
    return meta


class NotificationService:
    async def create_notification(
        self,
        recipient_id: str,
        actor_id: str,
        type: NotificationType,
        target_id: Optional[str] = None,
        metadata: Optional[dict] = None,
    ) -> Optional[Notification]:
        r_id = str(recipient_id)
        a_id = str(actor_id)
        if not r_id or not a_id or r_id == a_id:
            return None

        if await is_blocked(r_id, a_id):
            return None

        notif_type = (
            type if isinstance(type, NotificationType) else NotificationType(str(type))
        )
        clean_meta = _normalize_metadata(metadata)

        notification = Notification(
            recipient_id=r_id,
            actor_id=a_id,
            type=notif_type,
            target_id=str(target_id) if target_id is not None else None,
            metadata=clean_meta,
        )
        await notification.save()

        # Best-effort real-time push via Redis Pub/Sub / NotificationConnectionManager
        try:
            actor = None
            try:
                actor = await User.get(PydanticObjectId(a_id))
            except (InvalidId, TypeError, ValueError):
                actor = None

            payload = {
                "type": "new_notification",
                "notification": {
                    "id": str(notification.id),
                    "type": notification.type.value,
                    "actor": {
                        "id": a_id,
                        "username": actor.username if actor else "deleted_user",
                        "avatar_url": actor.avatar_url if actor else None,
                    },
                    "target_id": notification.target_id,
                    "metadata": notification.metadata,
                    "is_read": notification.is_read,
                    "created_at": notification.created_at.isoformat(),
                },
            }
            await notification_manager.send_personal_message(payload, r_id)
        except Exception as exc:
            logger.warning("Failed to push notification over WS: %s", type(exc).__name__)

        return notification

    async def get_user_notifications(
        self, user_id: str, limit: int = 20, offset: int = 0
    ) -> dict:
        uid = str(user_id)
        blocked_ids = await get_blocked_user_ids(uid)

        base_query: Dict[str, Any] = {"recipient_id": uid}
        if blocked_ids:
            base_query["actor_id"] = {"$nin": list(blocked_ids)}

        notifications = (
            await Notification.find(base_query)
            .sort("-created_at")
            .skip(offset)
            .limit(limit)
            .to_list()
        )

        unread_query = dict(base_query)
        unread_query["is_read"] = False
        unread_count = await Notification.find(unread_query).count()

        # Enrich with actor data (skipping malformed legacy IDs safely)
        actor_oids: List[PydanticObjectId] = []
        for aid in {n.actor_id for n in notifications if n.actor_id}:
            try:
                actor_oids.append(PydanticObjectId(aid))
            except (InvalidId, TypeError, ValueError):
                continue

        actor_map: Dict[str, User] = {}
        if actor_oids:
            actors = await User.find(In(User.id, actor_oids)).to_list()
            actor_map = {str(a.id): a for a in actors}

        enriched_items = []
        for n in notifications:
            actor = actor_map.get(n.actor_id)
            enriched_items.append(
                {
                    "id": str(n.id),
                    "type": n.type,
                    "actor": {
                        "id": n.actor_id,
                        "username": actor.username if actor else "deleted_user",
                        "avatar_url": actor.avatar_url if actor else None,
                    },
                    "target_id": n.target_id,
                    "metadata": n.metadata,
                    "is_read": n.is_read,
                    "created_at": n.created_at,
                }
            )

        return {
            "items": enriched_items,
            "unread_count": unread_count,
        }

    async def mark_as_read(self, notification_id: str, user_id: str) -> Notification:
        oid = parse_object_id(notification_id, "notification_id")
        notification = await Notification.find_one(
            Notification.id == oid,
            Notification.recipient_id == str(user_id),
        )
        if not notification:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found",
            )
        if not notification.is_read:
            notification.is_read = True
            await notification.update({"$set": {"is_read": True}})
        return notification

    async def mark_all_as_read(self, user_id: str) -> None:
        await Notification.find(
            Notification.recipient_id == str(user_id),
            Notification.is_read == False,
        ).update({"$set": {"is_read": True}})

    async def delete_notification(self, notification_id: str, user_id: str) -> None:
        oid = parse_object_id(notification_id, "notification_id")
        result = await Notification.find_one(
            Notification.id == oid,
            Notification.recipient_id == str(user_id),
        ).delete()
        if not getattr(result, "deleted_count", 0):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found",
            )
