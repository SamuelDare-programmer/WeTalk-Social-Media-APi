import logging
from typing import Any, Dict, List, Optional

from app.core.auth.permissions import is_blocked, parse_object_id, require_media_owner
from app.core.db.models import User
from app.core.errors import (
    ContentValidationException,
    ConversationNotFoundException,
    UnauthorizedActionException,
    UserNotFoundException,
)
from app.core.media.service import MediaService
from app.messenger.models import Conversation, Message
from app.messenger.schemas import (
    ConversationResponse,
    MessageResponse,
    SendMessageRequest,
    StartConversationRequest,
)
from app.notification.service import (
    MAX_CONNECTIONS_PER_USER,
    MAX_WS_FRAME_BYTES,
    RedisPubSubConnectionManager,
    is_ws_origin_allowed,
)
from app.posts.models import Media, MediaType, Post
from app.stories.models import Story
from beanie import Link, PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)

_MESSENGER_CHANNEL = "aura:ws:messenger"


class ConnectionManager(RedisPubSubConnectionManager):
    """WebSocket connection manager for direct messages backed by Redis Pub/Sub."""


manager = ConnectionManager(
    channel=_MESSENGER_CHANNEL,
    max_connections_per_user=MAX_CONNECTIONS_PER_USER,
)


def _compute_participants_key(participants: List[str]) -> str:
    return ":".join(sorted(participants))


def _extract_media_id(media_ref: Any) -> Optional[PydanticObjectId]:
    if media_ref is None:
        return None
    if isinstance(media_ref, Link):
        ref = getattr(media_ref, "ref", None)
        ref_id = getattr(ref, "id", None) if ref is not None else None
        if ref_id is None:
            return None
        try:
            return PydanticObjectId(ref_id)
        except (InvalidId, TypeError, ValueError):
            return None
    if hasattr(media_ref, "ref") and getattr(media_ref, "ref", None) is not None:
        ref_id = getattr(media_ref.ref, "id", None)
        if ref_id is not None:
            try:
                return PydanticObjectId(ref_id)
            except (InvalidId, TypeError, ValueError):
                return None
    if hasattr(media_ref, "id") and getattr(media_ref, "id", None) is not None:
        try:
            return PydanticObjectId(media_ref.id)
        except (InvalidId, TypeError, ValueError):
            return None
    try:
        return PydanticObjectId(media_ref)
    except (InvalidId, TypeError, ValueError):
        return None


async def _delete_media_docs(media_ids: List[PydanticObjectId]) -> None:
    """Delete unreferenced DM Media docs and their Cloudinary assets best-effort."""
    unique_ids = list({mid for mid in media_ids if mid is not None})
    if not unique_ids:
        return

    media_docs = await Media.find(In(Media.id, unique_ids)).to_list()
    for media in media_docs:
        try:
            in_posts = await Post.find({"media.$id": media.id}).count()
            in_stories = await Story.find({"media.$id": media.id}).count()
            in_messages = await Message.find({"media.$id": media.id}).count()
            if in_posts or in_stories or in_messages:
                continue

            resource_type = "video" if media.file_type == MediaType.VIDEO else "image"
            if media.public_id:
                await MediaService.delete_asset(media.public_id, resource_type=resource_type)
            await media.delete()
        except Exception as exc:
            logger.warning(
                "Failed to delete DM media_id=%s: %s",
                media.id,
                type(exc).__name__,
            )


class MessengerService:
    @staticmethod
    async def start_conversation(user_id: str, req: StartConversationRequest) -> Conversation:
        uid = str(parse_object_id(user_id, "user_id"))
        validated_other_ids: List[str] = []
        seen = {uid}

        for raw_pid in req.participant_ids:
            pid_str = str(parse_object_id(raw_pid, "participant_id"))
            if pid_str not in seen:
                validated_other_ids.append(pid_str)
                seen.add(pid_str)

        participants = sorted([uid] + validated_other_ids)
        if len(participants) < 2:
            raise ContentValidationException("Conversation needs at least 2 participants")

        # Verify all target users exist
        other_oids = [PydanticObjectId(pid) for pid in validated_other_ids]
        existing_users = await User.find(In(User.id, other_oids)).to_list()
        if len(existing_users) != len(other_oids):
            raise UserNotFoundException("One or more participants not found")

        # Enforce bidirectional block checks
        for other_id in validated_other_ids:
            if await is_blocked(uid, other_id):
                raise UnauthorizedActionException(
                    "Cannot start conversation with a blocked user"
                )

        is_group = len(participants) > 2 or bool(req.group_name)

        # Check existing 1-on-1 conversation
        if not is_group:
            p_key = _compute_participants_key(participants)
            existing = await Conversation.find_one(
                {
                    "$or": [
                        {"participants_key": p_key},
                        {"participants": participants, "is_group": False},
                    ]
                }
            )
            if existing:
                return existing

            conv = Conversation(
                participants=participants,
                participants_key=p_key,
                is_group=False,
                group_name=None,
            )
            try:
                await conv.insert()
                return conv
            except DuplicateKeyError:
                existing = await Conversation.find_one(
                    Conversation.participants_key == p_key
                )
                if existing:
                    return existing
                raise

        # Group conversation: omit participants_key so sparse unique index ignores group chats
        conv = Conversation(
            participants=participants,
            participants_key=None,
            is_group=True,
            group_name=req.group_name,
        )
        doc = conv.model_dump(by_alias=True, exclude={"id"})
        doc.pop("participants_key", None)
        insert_res = await Conversation.get_pymongo_collection().insert_one(doc)
        conv.id = PydanticObjectId(insert_res.inserted_id)
        return conv

    @staticmethod
    async def get_inbox(
        user_id: str, limit: int = 50, offset: int = 0
    ) -> List[ConversationResponse]:
        uid = str(user_id)

        # Sort pinned conversations first, then by last_message_at descending before pagination
        pipeline = [
            {"$match": {"participants": uid}},
            {
                "$addFields": {
                    "_is_pinned": {"$in": [uid, {"$ifNull": ["$pinned_by", []]}]}
                }
            },
            {"$sort": {"_is_pinned": -1, "last_message_at": -1, "_id": -1}},
            {"$skip": offset},
            {"$limit": limit},
        ]
        raw_convs = await Conversation.aggregate(pipeline).to_list()
        if not raw_convs:
            return []

        conv_ids = [str(c["_id"]) for c in raw_convs]

        # Compute real unread counts via MongoDB aggregation
        unread_pipeline = [
            {
                "$match": {
                    "conversation_id": {"$in": conv_ids},
                    "sender_id": {"$ne": uid},
                    "read_by": {"$ne": uid},
                }
            },
            {"$group": {"_id": "$conversation_id", "count": {"$sum": 1}}},
        ]
        unread_rows = await Message.aggregate(unread_pipeline).to_list()
        unread_map: Dict[str, int] = {
            str(row["_id"]): int(row["count"]) for row in unread_rows
        }

        # Batch-fetch participant details
        all_participant_ids = set()
        for c in raw_convs:
            all_participant_ids.update(c.get("participants") or [])

        p_oids: List[PydanticObjectId] = []
        for pid in all_participant_ids:
            try:
                p_oids.append(PydanticObjectId(pid))
            except (InvalidId, TypeError, ValueError):
                continue

        user_map: Dict[str, User] = {}
        if p_oids:
            users = await User.find(In(User.id, p_oids)).to_list()
            user_map = {str(u.id): u for u in users}

        results: List[ConversationResponse] = []
        for c in raw_convs:
            participants = c.get("participants") or []
            display_participants = []
            for pid in participants:
                if pid == uid and len(participants) > 1:
                    continue
                u = user_map.get(pid)
                if u:
                    display_participants.append(
                        {
                            "user_id": str(u.id),
                            "username": u.username,
                            "avatar_url": u.avatar_url,
                        }
                    )

            cid = str(c["_id"])
            results.append(
                ConversationResponse(
                    _id=cid,
                    participants=display_participants,
                    last_message=c.get("last_message_preview"),
                    last_message_at=c.get("last_message_at") or c.get("created_at"),
                    is_group=bool(c.get("is_group", False)),
                    group_name=c.get("group_name"),
                    unread_count=unread_map.get(cid, 0),
                    is_pinned=bool(c.get("_is_pinned", False)),
                )
            )
        return results

    @staticmethod
    async def mark_conversation_read(user_id: str, conversation_id: str) -> Dict[str, Any]:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        conv = await Conversation.get(conv_oid)
        if not conv or uid not in conv.participants:
            raise ConversationNotFoundException("Conversation not found")

        cid = str(conv.id)
        res = await Message.find(
            {
                "conversation_id": cid,
                "read_by": {"$ne": uid},
            }
        ).update({"$addToSet": {"read_by": uid}})
        updated_count = int(getattr(res, "modified_count", 0))

        if updated_count > 0:
            payload = {
                "type": "messages_read",
                "conversation_id": cid,
                "user_id": uid,
            }
            for pid in conv.participants:
                if pid != uid:
                    try:
                        await manager.send_personal_message(payload, pid)
                    except Exception as exc:
                        logger.warning(
                            "Failed to broadcast messages_read: %s", type(exc).__name__
                        )

        return {"status": "success", "updated_count": updated_count}

    @staticmethod
    async def toggle_pin(user_id: str, conversation_id: str) -> bool:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        coll = Conversation.get_pymongo_collection()

        # Atomically unpin if already pinned
        pull_res = await coll.update_one(
            {"_id": conv_oid, "participants": uid, "pinned_by": uid},
            {"$pull": {"pinned_by": uid}},
        )
        if pull_res.modified_count:
            return False

        # Otherwise atomically pin
        add_res = await coll.update_one(
            {"_id": conv_oid, "participants": uid},
            {"$addToSet": {"pinned_by": uid}},
        )
        if add_res.matched_count == 0:
            raise ConversationNotFoundException("Conversation not found")
        return True

    @staticmethod
    async def send_message(
        user_id: str, conversation_id: str, req: SendMessageRequest
    ) -> MessageResponse:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        conv = await Conversation.get(conv_oid)
        if not conv or uid not in conv.participants:
            raise ConversationNotFoundException("Conversation not found")

        other_ids = [pid for pid in conv.participants if pid != uid]
        if not other_ids:
            raise ConversationNotFoundException("Conversation has no other active participants")

        # Enforce existence (for 1-on-1 recipient) and bidirectional block checks
        other_oids: List[PydanticObjectId] = []
        for pid in other_ids:
            try:
                other_oids.append(PydanticObjectId(pid))
            except (InvalidId, TypeError, ValueError):
                continue

        if not conv.is_group:
            if not other_oids:
                raise UserNotFoundException("Recipient not found")
            existing_others = await User.find(In(User.id, other_oids)).to_list()
            if not existing_others:
                raise UserNotFoundException("Recipient not found")

        for pid in other_ids:
            if await is_blocked(uid, pid):
                raise UnauthorizedActionException("Cannot send message to a blocked user")

        media_link = None
        media_url: Optional[str] = None
        if req.media_id:
            media_item = await require_media_owner(uid, req.media_id)
            media_link = media_item.to_ref()
            media_url = media_item.view_link

        cid = str(conv.id)
        msg = Message(
            conversation_id=cid,
            sender_id=uid,
            content=req.content,
            media=media_link,
            read_by=[uid],
        )
        await msg.insert()

        preview = req.content[:120] if req.content else "[Media]"
        await Conversation.find_one(Conversation.id == conv.id).update(
            {
                "$set": {
                    "last_message_at": msg.created_at,
                    "last_message_preview": preview,
                }
            }
        )

        # Real-time Broadcast via Redis Pub/Sub manager
        payload = {
            "type": "new_message",
            "id": str(msg.id),
            "conversation_id": cid,
            "sender_id": uid,
            "content": msg.content,
            "media_url": media_url,
            "created_at": msg.created_at.isoformat(),
        }
        for pid in conv.participants:
            try:
                await manager.send_personal_message(payload, pid)
            except Exception as exc:
                logger.warning("Failed to broadcast new_message: %s", type(exc).__name__)

        return MessageResponse(
            _id=str(msg.id),
            conversation_id=cid,
            sender_id=uid,
            content=msg.content,
            media_url=media_url,
            created_at=msg.created_at,
            is_me=True,
        )

    @staticmethod
    async def get_messages(
        conversation_id: str,
        user_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> List[MessageResponse]:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        conv = await Conversation.get(conv_oid)
        if not conv or uid not in conv.participants:
            raise ConversationNotFoundException("Conversation not found")

        cid = str(conv.id)
        messages = (
            await Message.find(Message.conversation_id == cid)
            .sort("-created_at")
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        messages.reverse()

        # Batch-hydrate media_url in a single $in query
        msg_media_map: Dict[str, str] = {}
        media_oids: List[PydanticObjectId] = []
        for m in messages:
            if m.media is not None:
                m_oid = _extract_media_id(m.media)
                if m_oid is not None:
                    msg_media_map[str(m.id)] = str(m_oid)
                    media_oids.append(m_oid)

        media_url_map: Dict[str, str] = {}
        if media_oids:
            media_docs = await Media.find(In(Media.id, list(set(media_oids)))).to_list()
            media_url_map = {str(doc.id): doc.view_link for doc in media_docs}

        results: List[MessageResponse] = []
        for m in messages:
            mid = str(m.id)
            media_id_str = msg_media_map.get(mid)
            results.append(
                MessageResponse(
                    _id=mid,
                    conversation_id=m.conversation_id,
                    sender_id=m.sender_id,
                    content=m.content,
                    media_url=media_url_map.get(media_id_str) if media_id_str else None,
                    created_at=m.created_at,
                    is_me=(m.sender_id == uid),
                )
            )
        return results

    @staticmethod
    async def delete_conversation(user_id: str, conversation_id: str) -> None:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        coll = Conversation.get_pymongo_collection()

        updated = await coll.find_one_and_update(
            {"_id": conv_oid, "participants": uid},
            {"$pull": {"participants": uid, "pinned_by": uid}},
            return_document=ReturnDocument.AFTER,
        )
        if not updated:
            raise ConversationNotFoundException("Conversation not found")

        if not updated.get("participants"):
            deleted_conv = await coll.find_one_and_delete(
                {"_id": conv_oid, "participants": {"$size": 0}}
            )
            if deleted_conv:
                cid = str(conv_oid)
                messages = await Message.find(Message.conversation_id == cid).to_list()
                media_ids = [
                    m_oid
                    for msg in messages
                    if msg.media is not None and (m_oid := _extract_media_id(msg.media)) is not None
                ]
                await Message.find(Message.conversation_id == cid).delete()
                await _delete_media_docs(media_ids)

    @staticmethod
    async def delete_message(
        user_id: str, conversation_id: str, message_id: str
    ) -> None:
        uid = str(user_id)
        conv_oid = parse_object_id(conversation_id, "conversation_id")
        msg_oid = parse_object_id(message_id, "message_id")

        conv = await Conversation.get(conv_oid)
        if not conv or uid not in conv.participants:
            raise ConversationNotFoundException("Conversation not found")

        cid = str(conv.id)
        msg = await Message.get(msg_oid)
        if not msg or msg.conversation_id != cid:
            raise ConversationNotFoundException("Message not found")

        if msg.sender_id != uid:
            raise UnauthorizedActionException("You can only delete your own messages")

        media_oid = _extract_media_id(msg.media) if msg.media is not None else None
        deleted = await Message.get_pymongo_collection().find_one_and_delete(
            {"_id": msg_oid, "conversation_id": cid, "sender_id": uid}
        )
        if not deleted:
            raise ConversationNotFoundException("Message not found")

        if media_oid is not None:
            await _delete_media_docs([media_oid])

        # Recompute conversation last_message_preview and last_message_at
        latest = (
            await Message.find(Message.conversation_id == cid)
            .sort("-created_at")
            .limit(1)
            .to_list()
        )
        if latest:
            latest_msg = latest[0]
            new_preview: Optional[str] = (
                latest_msg.content[:120] if latest_msg.content else "[Media]"
            )
            new_last_at = latest_msg.created_at
        else:
            new_preview = None
            new_last_at = conv.created_at

        await Conversation.find_one(Conversation.id == conv.id).update(
            {
                "$set": {
                    "last_message_preview": new_preview,
                    "last_message_at": new_last_at,
                }
            }
        )

        # Broadcast deletion event
        payload = {
            "type": "message_deleted",
            "conversation_id": cid,
            "message_id": str(msg_oid),
            "last_message": new_preview,
        }
        for pid in conv.participants:
            try:
                await manager.send_personal_message(payload, pid)
            except Exception as exc:
                logger.warning("Failed to broadcast message_deleted: %s", type(exc).__name__)


__all__ = [
    "ConnectionManager",
    "MAX_CONNECTIONS_PER_USER",
    "MAX_WS_FRAME_BYTES",
    "MessengerService",
    "is_ws_origin_allowed",
    "manager",
]
