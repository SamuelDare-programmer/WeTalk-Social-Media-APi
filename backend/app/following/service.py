import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

from beanie import PydanticObjectId
from bson.errors import InvalidId
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import DuplicateKeyError

from app.core.auth.permissions import get_blocked_user_ids, is_blocked, parse_object_id
from app.core.config import settings
from app.core.db.models import FollowStatus, User, UserBlocks, UserFollows
from app.core.errors import (
    ContentValidationException,
    InvalidInputException,
    PrivacyException,
    RelationshipNotFoundException,
    SelfOperationException,
    UnauthorizedActionException,
    UserNotFoundException,
)
from app.core.services.celery_worker import send_email
from app.notification.models import NotificationType
from app.notification.service import NotificationService

logger = logging.getLogger(__name__)


def _parse_cursor(
    cursor: Optional[str],
) -> Optional[Tuple[datetime, Optional[PydanticObjectId]]]:
    """Parse an ISO timestamp cursor with optional `|<object_id>` tie-breaker."""
    if cursor is None:
        return None
    raw = cursor.strip()
    if not raw:
        return None

    id_part: Optional[PydanticObjectId] = None
    if "|" in raw:
        ts_str, oid_str = raw.split("|", 1)
        try:
            id_part = PydanticObjectId(oid_str)
        except (InvalidId, TypeError, ValueError) as exc:
            raise InvalidInputException("Invalid cursor format") from exc
    else:
        ts_str = raw

    try:
        dt = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
    except ValueError as exc:
        raise InvalidInputException("Invalid cursor format") from exc

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt, id_part


def _apply_cursor_filter(
    query: Dict[str, Any],
    parsed: Optional[Tuple[datetime, Optional[PydanticObjectId]]],
) -> None:
    if parsed is None:
        return
    dt, oid = parsed
    if oid is not None:
        query["$or"] = [
            {"created_at": {"$lt": dt}},
            {"created_at": dt, "_id": {"$lt": oid}},
        ]
    else:
        query["created_at"] = {"$lt": dt}


def _make_next_cursor(record: Any) -> str:
    created = record.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return f"{created.isoformat()}|{record.id}"


async def _safe_dec_user_counter(user_id: str, field_name: str) -> None:
    try:
        uid = PydanticObjectId(user_id)
    except (InvalidId, TypeError, ValueError):
        return
    await User.find_one(
        {"_id": uid, field_name: {"$gt": 0}}
    ).update({"$inc": {field_name: -1}})


async def _inc_user_counter(user_id: str, field_name: str) -> None:
    try:
        uid = PydanticObjectId(user_id)
    except (InvalidId, TypeError, ValueError):
        return
    await User.find_one({"_id": uid}).update({"$inc": {field_name: 1}})


class FollowService:
    def __init__(self):
        self.notification_service = NotificationService()

    async def _notify_best_effort(
        self,
        recipient_id: str,
        actor_id: str,
        type: NotificationType,
    ) -> None:
        try:
            await self.notification_service.create_notification(
                recipient_id=recipient_id,
                actor_id=actor_id,
                type=type,
            )
        except Exception as exc:
            logger.warning(
                "Failed to emit %s notification: %s",
                type.value,
                type(exc).__name__,
            )

    @staticmethod
    def _send_email_best_effort(
        target_user: User,
        subject: str,
        template_body: Dict[str, Any],
        template_name: str,
    ) -> None:
        if not target_user.is_email_notifications_enabled:
            return
        try:
            send_email.delay(
                recipients=[target_user.email],
                subject=subject,
                template_body=template_body,
                template_name=template_name,
            )
        except Exception as exc:
            logger.warning(
                "Failed to enqueue email template=%s: %s",
                template_name,
                type(exc).__name__,
            )

    async def follow_user(self, follower_id: str, target_user_id: str) -> Dict[str, str]:
        """Creates a following relationship with privacy, block, and concurrency safety."""
        target_oid = parse_object_id(target_user_id, "user_id")
        follower_oid = parse_object_id(follower_id, "follower_id")
        t_id = str(target_oid)
        f_id = str(follower_oid)

        if f_id == t_id:
            raise SelfOperationException("You cannot follow yourself.")

        if await is_blocked(f_id, t_id):
            raise UnauthorizedActionException("Action forbidden.")

        target_user, follower = await asyncio.gather(
            User.get(target_oid),
            User.get(follower_oid),
        )
        if not target_user:
            raise UserNotFoundException("User not found.")
        if not follower:
            raise UserNotFoundException("Follower not found.")

        status = FollowStatus.PENDING if target_user.is_private else FollowStatus.ACTIVE
        new_follow = UserFollows(
            follower_id=f_id,
            following_id=t_id,
            status=status,
        )

        # Atomic DB write FIRST; emit counters/notifications/emails ONLY after commit succeeds
        try:
            await new_follow.insert()
        except DuplicateKeyError:
            existing = await UserFollows.find_one(
                UserFollows.follower_id == f_id,
                UserFollows.following_id == t_id,
            )
            return {
                "status": "success",
                "relationship_status": (
                    existing.status.value if existing else status.value
                ),
            }

        if status == FollowStatus.PENDING:
            self._send_email_best_effort(
                target_user=target_user,
                subject="New Follow Request",
                template_body={
                    "username": target_user.first_name,
                    "follower_username": follower.username,
                    "follower_name": f"{follower.first_name} {follower.last_name}".strip(),
                    "action_url": f"{settings.frontend_base_url}/relationships?tab=requests",
                },
                template_name="follow_request.html",
            )
            await self._notify_best_effort(
                recipient_id=t_id,
                actor_id=f_id,
                type=NotificationType.FOLLOW_REQUEST,
            )
        else:
            await _inc_user_counter(t_id, "followers_count")
            await _inc_user_counter(f_id, "following_count")
            self._send_email_best_effort(
                target_user=target_user,
                subject="You have a new follower!",
                template_body={
                    "username": target_user.first_name,
                    "follower_username": follower.username,
                    "follower_name": f"{follower.first_name} {follower.last_name}".strip(),
                    "profile_url": (
                        f"{settings.frontend_base_url}/profile/{quote(follower.username, safe='')}"
                    ),
                },
                template_name="new_follower.html",
            )
            await self._notify_best_effort(
                recipient_id=t_id,
                actor_id=f_id,
                type=NotificationType.FOLLOW,
            )

        return {
            "status": "success",
            "relationship_status": status.value,
        }

    async def _remove_relationship(self, follower_id: str, following_id: str) -> bool:
        """Atomically removes a follow relationship and decrements counters if it was ACTIVE."""
        deleted = await UserFollows.get_pymongo_collection().find_one_and_delete(
            {"follower_id": str(follower_id), "following_id": str(following_id)}
        )
        if not deleted:
            return False

        if deleted.get("status") == FollowStatus.ACTIVE.value:
            await _safe_dec_user_counter(following_id, "followers_count")
            await _safe_dec_user_counter(follower_id, "following_count")

        return True

    async def unfollow_user(self, follower_id: str, target_user_id: str) -> Dict[str, str]:
        """Removes a following relationship."""
        target_oid = parse_object_id(target_user_id, "user_id")
        removed = await self._remove_relationship(str(follower_id), str(target_oid))
        if not removed:
            raise RelationshipNotFoundException("Relationship not found.")
        return {"status": "success", "message": "Unfollowed successfully"}

    async def remove_follower(self, current_user_id: str, follower_id: str) -> Dict[str, str]:
        """Soft-removes a follower without blocking them."""
        follower_oid = parse_object_id(follower_id, "follower_id")
        f_id = str(follower_oid)
        uid = str(current_user_id)
        if f_id == uid:
            raise SelfOperationException("You cannot remove yourself as a follower.")

        removed = await self._remove_relationship(f_id, uid)
        if not removed:
            raise RelationshipNotFoundException("Follower relationship not found.")
        return {"status": "success", "message": "Follower removed successfully"}

    async def block_user(self, blocker_id: str, blocked_id: str) -> Dict[str, str]:
        """Blocks a user and removes follow relationships in both directions."""
        blocked_oid = parse_object_id(blocked_id, "user_id")
        blocker_str = str(blocker_id)
        blocked_str = str(blocked_oid)

        if blocker_str == blocked_str:
            raise SelfOperationException("You cannot block yourself.")

        target_user = await User.get(blocked_oid)
        if not target_user:
            raise UserNotFoundException("User not found.")

        new_block = UserBlocks(blocker_id=blocker_str, blocked_id=blocked_str)
        try:
            await new_block.insert()
        except DuplicateKeyError:
            return {"status": "success", "message": "User already blocked."}

        await self._remove_relationship(blocker_str, blocked_str)
        await self._remove_relationship(blocked_str, blocker_str)
        return {"status": "success", "message": "User blocked successfully."}

    async def unblock_user(self, blocker_id: str, blocked_id: str) -> Dict[str, str]:
        """Removes a block previously placed by blocker_id."""
        blocked_oid = parse_object_id(blocked_id, "user_id")
        blocker_str = str(blocker_id)
        blocked_str = str(blocked_oid)

        if blocker_str == blocked_str:
            raise SelfOperationException("You cannot unblock yourself.")

        deleted = await UserBlocks.get_pymongo_collection().find_one_and_delete(
            {"blocker_id": blocker_str, "blocked_id": blocked_str}
        )
        if not deleted:
            raise RelationshipNotFoundException("Block record not found.")
        return {"status": "success", "message": "User unblocked successfully."}

    async def respond_to_follow_request(
        self, target_user_id: str, follower_id: str, action: str
    ) -> Dict[str, str]:
        """Atomically accepts or declines a pending follow request."""
        follower_oid = parse_object_id(follower_id, "follower_id")
        f_id = str(follower_oid)
        t_id = str(target_user_id)

        if await is_blocked(t_id, f_id):
            raise RelationshipNotFoundException("Follow request not found.")

        coll = UserFollows.get_pymongo_collection()
        if action == "accept":
            updated = await coll.find_one_and_update(
                {
                    "follower_id": f_id,
                    "following_id": t_id,
                    "status": FollowStatus.PENDING.value,
                },
                {"$set": {"status": FollowStatus.ACTIVE.value}},
            )
            if not updated:
                existing = await UserFollows.find_one(
                    UserFollows.follower_id == f_id,
                    UserFollows.following_id == t_id,
                )
                if not existing:
                    raise RelationshipNotFoundException("Follow request not found.")
                raise ContentValidationException("This request is not pending.")

            await _inc_user_counter(t_id, "followers_count")
            await _inc_user_counter(f_id, "following_count")
            await self._notify_best_effort(
                recipient_id=f_id,
                actor_id=t_id,
                type=NotificationType.FOLLOW,
            )
            return {"status": "success", "relationship_status": "active"}

        if action == "decline":
            deleted = await coll.find_one_and_delete(
                {
                    "follower_id": f_id,
                    "following_id": t_id,
                    "status": FollowStatus.PENDING.value,
                }
            )
            if not deleted:
                existing = await UserFollows.find_one(
                    UserFollows.follower_id == f_id,
                    UserFollows.following_id == t_id,
                )
                if not existing:
                    raise RelationshipNotFoundException("Follow request not found.")
                raise ContentValidationException("This request is not pending.")
            return {"status": "success", "relationship_status": "none"}

        raise ContentValidationException("Invalid action. Use 'accept' or 'decline'.")

    async def check_follow_status(self, follower_id: str, target_user_id: str) -> str:
        record = await UserFollows.find_one(
            UserFollows.follower_id == str(follower_id),
            UserFollows.following_id == str(target_user_id),
        )
        return record.status.value if record else "none"

    async def _can_view_follows(self, target_user_id: str, current_user_id: str) -> bool:
        """Checks if current_user is allowed to view target_user's follows (respects blocks & privacy)."""
        target_oid = parse_object_id(target_user_id, "user_id")
        t_id = str(target_oid)
        c_id = str(current_user_id)

        if t_id == c_id:
            return True

        if await is_blocked(c_id, t_id):
            raise UserNotFoundException("User not found.")

        target_user = await User.get(target_oid)
        if not target_user:
            raise UserNotFoundException()

        if not target_user.is_private:
            return True

        is_following = await UserFollows.find_one(
            UserFollows.follower_id == c_id,
            UserFollows.following_id == t_id,
            UserFollows.status == FollowStatus.ACTIVE,
        )
        return bool(is_following)

    async def _enrich_user_list(
        self, user_ids: List[str], current_user_id: str
    ) -> List[Dict[str, Any]]:
        """Fetches minimal public user details and adds 'is_following_viewer' context."""
        if not user_ids:
            return []

        class UserProjection(BaseModel):
            id: PydanticObjectId = Field(alias="_id")
            username: str
            first_name: str
            last_name: str
            avatar_url: Optional[str] = None
            model_config = ConfigDict(populate_by_name=True)

        valid_oids: List[PydanticObjectId] = []
        for uid in user_ids:
            try:
                valid_oids.append(PydanticObjectId(uid))
            except (InvalidId, TypeError, ValueError):
                continue

        if not valid_oids:
            return []

        users = (
            await User.find({"_id": {"$in": valid_oids}})
            .project(UserProjection)
            .to_list()
        )
        user_map = {str(u.id): u for u in users}

        follows_viewer_records = await UserFollows.find(
            {
                "follower_id": {"$in": [str(oid) for oid in valid_oids]},
                "following_id": str(current_user_id),
                "status": FollowStatus.ACTIVE,
            }
        ).to_list()
        follows_viewer_set = {r.follower_id for r in follows_viewer_records}

        results: List[Dict[str, Any]] = []
        for uid in user_ids:
            user = user_map.get(uid)
            if user:
                results.append(
                    {
                        "id": str(user.id),
                        "username": user.username,
                        "full_name": f"{user.first_name} {user.last_name}".strip(),
                        "avatar_url": user.avatar_url,
                        "is_following_viewer": uid in follows_viewer_set,
                    }
                )
        return results

    async def get_followers(
        self,
        target_user_id: str,
        current_user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        target_oid = parse_object_id(target_user_id, "user_id")
        t_id = str(target_oid)
        c_id = str(current_user_id)

        if not await self._can_view_follows(t_id, c_id):
            raise PrivacyException("This account is private.")

        parsed_cursor = _parse_cursor(cursor)
        blocked_ids = await get_blocked_user_ids(c_id)

        query: Dict[str, Any] = {
            "following_id": t_id,
            "status": FollowStatus.ACTIVE,
        }
        if blocked_ids:
            query["follower_id"] = {"$nin": list(blocked_ids)}
        _apply_cursor_filter(query, parsed_cursor)

        records = (
            await UserFollows.find(query)
            .sort("-created_at", "-_id")
            .limit(limit + 1)
            .to_list()
        )

        next_cursor = None
        if len(records) > limit:
            next_cursor = _make_next_cursor(records[limit - 1])
            records = records[:limit]

        follower_ids = [r.follower_id for r in records]
        items = await self._enrich_user_list(follower_ids, c_id)
        return {"items": items, "next_cursor": next_cursor}

    async def get_following(
        self,
        target_user_id: str,
        current_user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        target_oid = parse_object_id(target_user_id, "user_id")
        t_id = str(target_oid)
        c_id = str(current_user_id)

        if not await self._can_view_follows(t_id, c_id):
            raise PrivacyException("This account is private.")

        parsed_cursor = _parse_cursor(cursor)
        blocked_ids = await get_blocked_user_ids(c_id)

        query: Dict[str, Any] = {
            "follower_id": t_id,
            "status": FollowStatus.ACTIVE,
        }
        if blocked_ids:
            query["following_id"] = {"$nin": list(blocked_ids)}
        _apply_cursor_filter(query, parsed_cursor)

        records = (
            await UserFollows.find(query)
            .sort("-created_at", "-_id")
            .limit(limit + 1)
            .to_list()
        )

        next_cursor = None
        if len(records) > limit:
            next_cursor = _make_next_cursor(records[limit - 1])
            records = records[:limit]

        following_ids = [r.following_id for r in records]
        items = await self._enrich_user_list(following_ids, c_id)
        return {"items": items, "next_cursor": next_cursor}

    async def get_pending_requests(
        self,
        current_user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Retrieves pending follow requests for the current user, excluding blocked users."""
        c_id = str(current_user_id)
        parsed_cursor = _parse_cursor(cursor)
        blocked_ids = await get_blocked_user_ids(c_id)

        query: Dict[str, Any] = {
            "following_id": c_id,
            "status": FollowStatus.PENDING,
        }
        if blocked_ids:
            query["follower_id"] = {"$nin": list(blocked_ids)}
        _apply_cursor_filter(query, parsed_cursor)

        records = (
            await UserFollows.find(query)
            .sort("-created_at", "-_id")
            .limit(limit + 1)
            .to_list()
        )

        next_cursor = None
        if len(records) > limit:
            next_cursor = _make_next_cursor(records[limit - 1])
            records = records[:limit]

        follower_ids = [r.follower_id for r in records]
        items = await self._enrich_user_list(follower_ids, c_id)
        return {"items": items, "next_cursor": next_cursor}

    async def get_blocked_users(
        self,
        current_user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Retrieves users blocked by the current user."""
        c_id = str(current_user_id)
        parsed_cursor = _parse_cursor(cursor)

        query: Dict[str, Any] = {"blocker_id": c_id}
        _apply_cursor_filter(query, parsed_cursor)

        records = (
            await UserBlocks.find(query)
            .sort("-created_at", "-_id")
            .limit(limit + 1)
            .to_list()
        )

        next_cursor = None
        if len(records) > limit:
            next_cursor = _make_next_cursor(records[limit - 1])
            records = records[:limit]

        blocked_ids = [r.blocked_id for r in records]
        items = await self._enrich_user_list(blocked_ids, c_id)
        return {"items": items, "next_cursor": next_cursor}
