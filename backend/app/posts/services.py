import logging
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from beanie import Link, PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId

from app.core.auth.permissions import (
    can_view_user,
    filter_visible_owner_ids,
    is_blocked,
    parse_object_id,
    require_media_owner,
)
from app.core.db.models import User
from app.core.errors import (
    ContentValidationException,
    MediaValidationException,
    PostNotFoundException,
    PrivacyException,
    UnauthorizedActionException,
    UserNotFoundException,
)
from app.core.media.service import MediaService
from app.core.utils.text import extract_hashtags, extract_mentions
from app.discovery.models import Hashtag, Location, PostTag
from app.discovery.service import DiscoveryService
from app.notification.models import Notification, NotificationType
from app.notification.service import NotificationService
from app.posts.hydrator import get_excluded_owner_ids, serialize_media_dict
from app.posts.models import Media, MediaStatus, MediaType, Post
from app.posts.schemas import CreatePostRequest

logger = logging.getLogger(__name__)


def _normalize_tags(tags: Optional[List[str]], caption: Optional[str]) -> List[str]:
    normalized = set()
    for raw in tags or []:
        cleaned = raw.strip().lower().lstrip("#")
        if cleaned:
            normalized.add(cleaned)
    if caption:
        for tag in extract_hashtags(caption):
            cleaned = tag.strip().lower().lstrip("#")
            if cleaned:
                normalized.add(cleaned)
    return sorted(normalized)


def _extract_media_id_and_doc(item: Any) -> Tuple[Optional[PydanticObjectId], Optional[Media]]:
    if item is None:
        return None, None
    if isinstance(item, Link):
        ref = getattr(item, "ref", None)
        ref_id = getattr(ref, "id", None) if ref is not None else None
        if ref_id is None:
            return None, None
        try:
            return PydanticObjectId(str(ref_id)), None
        except (InvalidId, TypeError, ValueError):
            return None, None
    if hasattr(item, "id"):
        return item.id, item
    return None, None


async def _decrement_counter(model_cls: Any, doc_id: PydanticObjectId, field_name: str, amount: int) -> None:
    if amount <= 0:
        return
    result = await model_cls.find(
        {"_id": doc_id, field_name: {"$gte": amount}}
    ).update({"$inc": {field_name: -amount}})
    matched = getattr(result, "matched_count", 0)
    if not matched:
        await model_cls.find(
            {"_id": doc_id, field_name: {"$gt": 0}}
        ).update({"$set": {field_name: 0}})


async def _cleanup_orphaned_media(media_candidates: List[Tuple[PydanticObjectId, Optional[Media]]]) -> None:
    """Delete Media DB docs and Cloudinary assets no longer referenced by any Post, Story, or Message."""
    if not media_candidates:
        return

    from app.messenger.models import Message
    from app.stories.models import Story

    seen_ids = set()
    for media_oid, media_doc in media_candidates:
        mid_str = str(media_oid)
        if mid_str in seen_ids:
            continue
        seen_ids.add(mid_str)

        still_in_post = await Post.find({"media.$id": media_oid}).count()
        if still_in_post:
            continue
        still_in_story = await Story.find({"media.$id": media_oid}).count()
        if still_in_story:
            continue
        still_in_message = await Message.find({"media.$id": media_oid}).count()
        if still_in_message:
            continue

        resolved = media_doc if media_doc is not None else await Media.get(media_oid)
        if not resolved:
            continue
        if resolved.public_id:
            resource_type = "video" if resolved.file_type == MediaType.VIDEO else "image"
            await MediaService.delete_asset(resolved.public_id, resource_type=resource_type)
        await resolved.delete()


async def _ensure_can_view_target_user(user_id: str, viewer_id: str) -> User:
    target_oid = parse_object_id(user_id, "user_id")
    target_user = await User.get(target_oid)
    if not target_user:
        raise UserNotFoundException()
    target_id = str(target_user.id)
    if str(viewer_id) != target_id and await is_blocked(viewer_id, target_id):
        raise UserNotFoundException()
    if not await can_view_user(viewer_id, target_user):
        raise PrivacyException("This account is private")
    return target_user


class PostService:
    def __init__(self):
        self.notification_service = NotificationService()

    async def _validate_media_ids(self, user_id: str, media_ids: List[str]) -> List[Media]:
        media_objects: List[Media] = []
        seen = set()
        for media_id in media_ids or []:
            if media_id in seen:
                continue
            seen.add(media_id)
            media = await require_media_owner(user_id, media_id, allow_pending=True)
            if media.status not in (MediaStatus.ACTIVE, MediaStatus.PENDING):
                raise MediaValidationException(
                    f"Media is not ready (Status: {media.status}): {media_id}"
                )
            media_objects.append(media)
        return media_objects

    async def create_post(self, user_id: str, req: CreatePostRequest) -> Post:
        media_objects = await self._validate_media_ids(user_id, req.media_ids)

        location = None
        if req.location_id:
            loc_oid = parse_object_id(req.location_id, "location_id")
            location = await Location.get(loc_oid)
            if not location:
                raise ContentValidationException(f"Invalid location_id: {req.location_id}")

        tags_list = _normalize_tags(req.tags, req.caption)

        new_post = Post(
            owner_id=user_id,
            caption=req.caption,
            tags=tags_list,
            media=media_objects,
            location=location,
        )
        await new_post.save()

        if tags_list:
            discovery_service = DiscoveryService()
            await discovery_service.process_post_tags(str(new_post.id), tags_list)

        if req.caption:
            mentioned_usernames = {u.lower() for u in extract_mentions(req.caption)}
            if mentioned_usernames:
                mentioned_users = await User.find(
                    In(User.username, list(mentioned_usernames))
                ).to_list()
                for m_user in mentioned_users:
                    m_uid = str(m_user.id)
                    if m_uid == user_id:
                        continue
                    if await is_blocked(user_id, m_uid):
                        continue
                    await self.notification_service.create_notification(
                        recipient_id=m_uid,
                        actor_id=user_id,
                        type=NotificationType.MENTION,
                        target_id=str(new_post.id),
                        metadata={"preview": req.caption[:50], "source": "post"},
                    )

        return new_post

    async def get_post(self, post_id: str, viewer_id: Optional[str] = None) -> Post:
        oid = parse_object_id(post_id, "post_id")
        post = await Post.get(oid, fetch_links=True)
        if not post:
            raise PostNotFoundException()
        if viewer_id is not None and not await can_view_user(viewer_id, post.owner_id):
            raise PostNotFoundException()
        return post

    async def get_all_posts(
        self, viewer_id: str, limit: int = 10, offset: int = 0
    ) -> list[Post]:
        excluded = await get_excluded_owner_ids(viewer_id)
        query = {"owner_id": {"$nin": list(excluded)}} if excluded else {}
        return (
            await Post.find(query, fetch_links=True)
            .sort(-Post.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )

    async def get_user_posts(
        self, user_id: str, viewer_id: str, limit: int = 10, offset: int = 0
    ) -> list[Post]:
        target_user = await _ensure_can_view_target_user(user_id, viewer_id)
        return (
            await Post.find(Post.owner_id == str(target_user.id), fetch_links=True)
            .sort(-Post.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )

    async def get_liked_posts(
        self, user_id: str, viewer_id: str, limit: int = 10, offset: int = 0
    ) -> list[Post]:
        from app.engagement.models import PostLike

        target_user = await _ensure_can_view_target_user(user_id, viewer_id)
        target_uid = str(target_user.id)

        likes = (
            await PostLike.find(PostLike.user_id == target_uid)
            .sort(-PostLike.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        if not likes:
            return []

        post_ids: List[PydanticObjectId] = []
        for like in likes:
            try:
                post_ids.append(PydanticObjectId(like.post_id))
            except (InvalidId, TypeError, ValueError):
                continue

        if not post_ids:
            return []

        posts = await Post.find(In(Post.id, post_ids), fetch_links=True).to_list()
        visible_owners = await filter_visible_owner_ids(
            viewer_id, {p.owner_id for p in posts}
        )
        posts_map = {str(p.id): p for p in posts if p.owner_id in visible_owners}

        ordered_posts: List[Post] = []
        for like in likes:
            p = posts_map.get(like.post_id)
            if p:
                ordered_posts.append(p)
        return ordered_posts

    async def get_user_media(
        self, user_id: str, viewer_id: str, limit: int = 50, offset: int = 0
    ) -> List[Dict[str, Any]]:
        target_user = await _ensure_can_view_target_user(user_id, viewer_id)
        posts = (
            await Post.find(Post.owner_id == str(target_user.id), fetch_links=True)
            .sort(-Post.created_at)
            .to_list()
        )
        media_items: List[Dict[str, Any]] = []
        seen = set()
        for post in posts:
            for m in post.media or []:
                serialized = serialize_media_dict(m)
                if serialized is None:
                    continue
                mid = serialized["id"]
                if mid in seen:
                    continue
                seen.add(mid)
                media_items.append(serialized)
        return media_items[offset : offset + limit]

    async def delete_post(self, post_id: str, user_id: str) -> None:
        from app.engagement.models import Bookmark, Comment, CommentLike, PostLike

        oid = parse_object_id(post_id, "post_id")
        post = await Post.get(oid, fetch_links=True)
        if not post:
            raise PostNotFoundException()

        if post.owner_id != user_id:
            raise UnauthorizedActionException("You are not authorized to delete this post")

        post_id_str = str(post.id)
        media_candidates: List[Tuple[PydanticObjectId, Optional[Media]]] = []
        for m in post.media or []:
            media_oid, media_doc = _extract_media_id_and_doc(m)
            if media_oid is not None:
                media_candidates.append((media_oid, media_doc))

        post_tags = await PostTag.find(PostTag.post_id == post_id_str).to_list()
        if post_tags:
            hashtag_counts = Counter(pt.hashtag_id for pt in post_tags)
            for hashtag_id, cnt in hashtag_counts.items():
                try:
                    await _decrement_counter(
                        Hashtag, PydanticObjectId(hashtag_id), "post_count", cnt
                    )
                except (InvalidId, TypeError, ValueError):
                    continue
            await PostTag.find(PostTag.post_id == post_id_str).delete()

        await PostLike.find(PostLike.post_id == post_id_str).delete()
        await Bookmark.find(Bookmark.post_id == post_id_str).delete()

        comments = await Comment.find(Comment.post_id == post_id_str).to_list()
        if comments:
            comment_ids = [str(c.id) for c in comments]
            await CommentLike.find(In(CommentLike.comment_id, comment_ids)).delete()
            await Comment.find(Comment.post_id == post_id_str).delete()

        await Notification.find(Notification.target_id == post_id_str).delete()

        await post.delete()
        await _cleanup_orphaned_media(media_candidates)
        logger.info("Deleted post id=%s for owner_id=%s", post_id_str, user_id)

    async def update_post(self, post_id: str, user_id: str, req: CreatePostRequest) -> Post:
        oid = parse_object_id(post_id, "post_id")
        post = await Post.get(oid, fetch_links=True)
        if not post:
            raise PostNotFoundException()

        if post.owner_id != user_id:
            raise UnauthorizedActionException("You are not authorized to update this post")

        old_media_map: Dict[str, Tuple[PydanticObjectId, Optional[Media]]] = {}
        for m in post.media or []:
            media_oid, media_doc = _extract_media_id_and_doc(m)
            if media_oid is not None:
                old_media_map[str(media_oid)] = (media_oid, media_doc)

        media_objects = await self._validate_media_ids(user_id, req.media_ids)
        new_media_ids = {str(m.id) for m in media_objects}

        location = None
        if req.location_id:
            loc_oid = parse_object_id(req.location_id, "location_id")
            location = await Location.get(loc_oid)
            if not location:
                raise ContentValidationException(f"Invalid location_id: {req.location_id}")

        new_tags_list = _normalize_tags(req.tags, req.caption)
        new_tags_set = set(new_tags_list)

        post.caption = req.caption
        post.tags = new_tags_list
        post.media = media_objects
        post.location = location
        post.updated_at = datetime.now(timezone.utc)
        await post.save()

        post_id_str = str(post.id)
        existing_post_tags = await PostTag.find(PostTag.post_id == post_id_str).to_list()
        if existing_post_tags:
            hashtag_oids: List[PydanticObjectId] = []
            for pt in existing_post_tags:
                try:
                    hashtag_oids.append(PydanticObjectId(pt.hashtag_id))
                except (InvalidId, TypeError, ValueError):
                    continue
            hashtags = (
                await Hashtag.find(In(Hashtag.id, hashtag_oids)).to_list()
                if hashtag_oids
                else []
            )
            hashtag_name_map = {str(h.id): h.name for h in hashtags}

            removed_pt_ids = []
            removed_hashtag_counts: Counter = Counter()
            for pt in existing_post_tags:
                tag_name = hashtag_name_map.get(pt.hashtag_id)
                if tag_name is None or tag_name not in new_tags_set:
                    removed_pt_ids.append(pt.id)
                    removed_hashtag_counts[pt.hashtag_id] += 1

            if removed_pt_ids:
                await PostTag.find(In(PostTag.id, removed_pt_ids)).delete()
                for hid, cnt in removed_hashtag_counts.items():
                    try:
                        await _decrement_counter(
                            Hashtag, PydanticObjectId(hid), "post_count", cnt
                        )
                    except (InvalidId, TypeError, ValueError):
                        continue

        if new_tags_list:
            discovery_service = DiscoveryService()
            await discovery_service.process_post_tags(post_id_str, new_tags_list)

        replaced_media = [
            entry for mid, entry in old_media_map.items() if mid not in new_media_ids
        ]
        if replaced_media:
            await _cleanup_orphaned_media(replaced_media)

        return post