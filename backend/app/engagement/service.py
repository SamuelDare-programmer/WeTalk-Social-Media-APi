import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set

from beanie import Link, PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId
from pymongo.errors import DuplicateKeyError

from app.core.auth.permissions import (
    can_view_user,
    filter_visible_owner_ids,
    get_blocked_user_ids,
    is_blocked,
    parse_object_id,
)
from app.core.auth.schemas import UserPublicModel
from app.core.db.models import User
from app.core.errors import (
    CommentNotFoundException,
    ContentValidationException,
    InvalidInputException,
    PostNotFoundException,
    UnauthorizedActionException,
)
from app.core.utils.text import extract_mentions
from app.discovery.models import Location
from app.discovery.service import DiscoveryService
from app.engagement.models import Bookmark, Comment, CommentLike, PostLike
from app.notification.models import Notification, NotificationType
from app.notification.service import NotificationService
from app.posts.models import Post

logger = logging.getLogger(__name__)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_comment_uuid(comment_id: str, field_name: str = "comment_id") -> uuid.UUID:
    try:
        return uuid.UUID(str(comment_id))
    except (ValueError, TypeError, AttributeError) as exc:
        raise InvalidInputException(f"Invalid {field_name} format") from exc


def _extract_post_link_id(link_or_doc: Any) -> Optional[PydanticObjectId]:
    if link_or_doc is None:
        return None
    if isinstance(link_or_doc, Link):
        ref = getattr(link_or_doc, "ref", None)
        ref_id = getattr(ref, "id", None) if ref is not None else None
        return PydanticObjectId(ref_id) if ref_id is not None else None
    if hasattr(link_or_doc, "ref") and getattr(link_or_doc, "ref", None) is not None:
        ref_id = getattr(link_or_doc.ref, "id", None)
        if ref_id is not None:
            return PydanticObjectId(ref_id)
    doc_id = getattr(link_or_doc, "id", None)
    if doc_id is not None:
        return PydanticObjectId(doc_id)
    return None


async def _safe_dec(model_cls: Any, doc_id: Any, field_name: str) -> None:
    await model_cls.find_one(
        {"_id": doc_id, field_name: {"$gt": 0}}
    ).update({"$inc": {field_name: -1}})


class EngagementService:
    def __init__(self):
        self.notification_service = NotificationService()

    async def _get_accessible_post(self, user_id: str, post_id: str) -> Post:
        post_oid = parse_object_id(post_id, "post_id")
        post = await Post.get(post_oid)
        if not post or not await can_view_user(user_id, post.owner_id):
            raise PostNotFoundException()
        return post

    async def _notify_best_effort(
        self,
        recipient_id: str,
        actor_id: str,
        type: NotificationType,
        target_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> None:
        try:
            await self.notification_service.create_notification(
                recipient_id=recipient_id,
                actor_id=actor_id,
                type=type,
                target_id=target_id,
                metadata=metadata,
            )
        except Exception as exc:
            logger.warning(
                "Failed to emit %s notification: %s",
                getattr(type, "value", type),
                type(exc).__name__,
            )

    async def like_post(self, user_id: str, post_id: str) -> Dict[str, str]:
        """Likes a post. Idempotent."""
        post = await self._get_accessible_post(user_id, post_id)
        canonical_post_id = str(post.id)

        try:
            like = PostLike(user_id=str(user_id), post_id=canonical_post_id)
            await like.insert()
        except DuplicateKeyError:
            return {"status": "success", "message": "Post already liked"}

        await post.inc({Post.likes_count: 1})

        preview = post.caption[:50] if post.caption else "post"
        await self._notify_best_effort(
            recipient_id=post.owner_id,
            actor_id=str(user_id),
            type=NotificationType.LIKE,
            target_id=canonical_post_id,
            metadata={"content": preview, "preview": preview},
        )
        return {"status": "success", "message": "Post liked"}

    async def unlike_post(self, user_id: str, post_id: str) -> Dict[str, str]:
        """Unlikes a post. Idempotent."""
        post = await self._get_accessible_post(user_id, post_id)
        canonical_post_id = str(post.id)

        deleted = await PostLike.get_pymongo_collection().find_one_and_delete(
            {"user_id": str(user_id), "post_id": canonical_post_id}
        )
        if not deleted:
            return {"status": "success", "message": "Post not liked"}

        await _safe_dec(Post, post.id, "likes_count")
        return {"status": "success", "message": "Post unliked"}

    async def add_comment(
        self,
        user_id: str,
        post_id: str,
        content: str,
        parent_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        uid = str(user_id)
        post = await self._get_accessible_post(uid, post_id)
        canonical_post_id = str(post.id)

        cleaned_content = (content or "").strip()
        if not cleaned_content:
            raise ContentValidationException("Content cannot be empty")
        if len(cleaned_content) > 2200:
            raise ContentValidationException("Comment cannot exceed 2200 characters")

        parent_uuid: Optional[uuid.UUID] = None
        parent_comment: Optional[Comment] = None
        if parent_id:
            parent_uuid = _parse_comment_uuid(parent_id, "parent_id")
            parent_comment = await Comment.get(parent_uuid)
            if not parent_comment or parent_comment.is_deleted:
                raise CommentNotFoundException("Parent comment not found")
            if parent_comment.post_id != canonical_post_id:
                raise ContentValidationException("Parent comment belongs to a different post")
            if parent_comment.parent_id:
                raise ContentValidationException("Maximum comment depth reached")
            if await is_blocked(uid, parent_comment.user_id):
                raise CommentNotFoundException("Parent comment not found")

        comment = Comment(
            post_id=canonical_post_id,
            user_id=uid,
            parent_id=parent_uuid,
            content=cleaned_content,
        )
        await comment.insert()

        # Increment counters strictly AFTER insert succeeds
        if parent_comment is not None:
            await parent_comment.inc({Comment.reply_count: 1})
        await post.inc({Post.comments_count: 1})

        snippet = cleaned_content[:50]
        notified_ids: Set[str] = {uid}

        # Notify post owner
        if post.owner_id not in notified_ids:
            await self._notify_best_effort(
                recipient_id=post.owner_id,
                actor_id=uid,
                type=NotificationType.COMMENT,
                target_id=canonical_post_id,
                metadata={
                    "comment_id": str(comment.id),
                    "content": snippet,
                    "preview": snippet,
                },
            )
            notified_ids.add(post.owner_id)

        # Notify parent comment author (if reply and not already notified)
        if parent_comment is not None and parent_comment.user_id not in notified_ids:
            if not await is_blocked(uid, parent_comment.user_id) and await can_view_user(
                parent_comment.user_id, post.owner_id
            ):
                await self._notify_best_effort(
                    recipient_id=parent_comment.user_id,
                    actor_id=uid,
                    type=NotificationType.COMMENT,
                    target_id=canonical_post_id,
                    metadata={
                        "comment_id": str(comment.id),
                        "parent_id": str(parent_comment.id),
                        "content": snippet,
                        "preview": snippet,
                    },
                )
                notified_ids.add(parent_comment.user_id)

        # Deduplicated, block-checked @mention notifications (no hashtag hijacking on comments)
        mentioned_usernames = {u.lower() for u in extract_mentions(cleaned_content)}
        if mentioned_usernames:
            mentioned_users = await User.find(
                In(User.username, list(mentioned_usernames))
            ).to_list()
            for m_user in mentioned_users:
                m_id = str(m_user.id)
                if m_id in notified_ids:
                    continue
                if await is_blocked(uid, m_id):
                    continue
                if not await can_view_user(m_id, post.owner_id):
                    continue
                await self._notify_best_effort(
                    recipient_id=m_id,
                    actor_id=uid,
                    type=NotificationType.MENTION,
                    target_id=canonical_post_id,
                    metadata={
                        "comment_id": str(comment.id),
                        "content": snippet,
                        "preview": snippet,
                        "source": "comment",
                    },
                )
                notified_ids.add(m_id)

        author_doc = None
        try:
            author_doc = await User.get(PydanticObjectId(uid))
        except (InvalidId, TypeError, ValueError):
            author_doc = None

        result = comment.model_dump(by_alias=True)
        result["user_interaction"] = {"has_liked": False, "is_author": True}
        result["author"] = UserPublicModel.model_validate(author_doc) if author_doc else None
        result["latest_replies"] = []
        return result

    async def like_comment(self, user_id: str, comment_id: str) -> Dict[str, str]:
        uid = str(user_id)
        c_uuid = _parse_comment_uuid(comment_id, "comment_id")
        comment = await Comment.get(c_uuid)
        if not comment or comment.is_deleted:
            raise CommentNotFoundException()

        post = await self._get_accessible_post(uid, comment.post_id)
        if await is_blocked(uid, comment.user_id):
            raise CommentNotFoundException()

        canonical_comment_id = str(comment.id)
        try:
            like = CommentLike(user_id=uid, comment_id=canonical_comment_id)
            await like.insert()
        except DuplicateKeyError:
            return {"status": "success", "message": "Comment already liked"}

        await comment.inc({Comment.like_count: 1})

        preview = comment.content[:50]
        await self._notify_best_effort(
            recipient_id=comment.user_id,
            actor_id=uid,
            type=NotificationType.LIKE,
            target_id=str(post.id),
            metadata={
                "comment_id": canonical_comment_id,
                "content": preview,
                "preview": preview,
            },
        )
        return {"status": "success", "message": "Comment liked"}

    async def unlike_comment(self, user_id: str, comment_id: str) -> Dict[str, str]:
        uid = str(user_id)
        c_uuid = _parse_comment_uuid(comment_id, "comment_id")
        comment = await Comment.get(c_uuid)
        if not comment:
            raise CommentNotFoundException()

        await self._get_accessible_post(uid, comment.post_id)
        if await is_blocked(uid, comment.user_id):
            raise CommentNotFoundException()

        deleted = await CommentLike.get_pymongo_collection().find_one_and_delete(
            {"user_id": uid, "comment_id": str(comment.id)}
        )
        if not deleted:
            return {"status": "success", "message": "Comment not liked"}

        await _safe_dec(Comment, comment.id, "like_count")
        return {"status": "success", "message": "Comment unliked"}

    async def delete_comment(self, user_id: str, comment_id: str) -> Dict[str, str]:
        uid = str(user_id)
        c_uuid = _parse_comment_uuid(comment_id, "comment_id")
        comment = await Comment.get(c_uuid)
        if not comment:
            raise CommentNotFoundException()
        if comment.is_deleted:
            raise CommentNotFoundException("Comment already deleted")

        post = await self._get_accessible_post(uid, comment.post_id)

        if comment.user_id != uid and post.owner_id != uid:
            raise UnauthorizedActionException("Not authorized to delete this comment")

        now = _utc_now()
        if comment.reply_count > 0:
            upd = await Comment.find_one(
                Comment.id == comment.id,
                Comment.is_deleted == False,
            ).update(
                {
                    "$set": {
                        "content": "[Comment deleted]",
                        "is_deleted": True,
                        "like_count": 0,
                        "updated_at": now,
                    }
                }
            )
            if not getattr(upd, "matched_count", 0):
                raise CommentNotFoundException("Comment already deleted")
        else:
            deleted = await Comment.find_one(
                Comment.id == comment.id,
                Comment.is_deleted == False,
                Comment.reply_count == 0,
            ).delete()
            if not getattr(deleted, "deleted_count", 0):
                # Either already deleted or a reply raced in; fall back to atomic soft-delete.
                upd = await Comment.find_one(
                    Comment.id == comment.id,
                    Comment.is_deleted == False,
                ).update(
                    {
                        "$set": {
                            "content": "[Comment deleted]",
                            "is_deleted": True,
                            "like_count": 0,
                            "updated_at": now,
                        }
                    }
                )
                if not getattr(upd, "matched_count", 0):
                    raise CommentNotFoundException("Comment already deleted")

        canonical_comment_id = str(comment.id)
        await CommentLike.find(CommentLike.comment_id == canonical_comment_id).delete()

        # Scrub deleted comment snippet from any existing notifications
        await Notification.find({"metadata.comment_id": canonical_comment_id}).update(
            {
                "$set": {
                    "metadata.content": "[Comment deleted]",
                    "metadata.preview": "[Comment deleted]",
                }
            }
        )

        # Decrement counters atomically with {$gt: 0} guards
        await _safe_dec(Post, post.id, "comments_count")
        if comment.parent_id is not None:
            await _safe_dec(Comment, comment.parent_id, "reply_count")

        return {"status": "success", "message": "Comment deleted"}

    async def get_comments(
        self,
        post_id: str,
        limit: int = 20,
        offset: int = 0,
        user_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        if not user_id:
            raise PostNotFoundException()
        uid = str(user_id)
        post = await self._get_accessible_post(uid, post_id)
        canonical_post_id = str(post.id)

        blocked_ids = await get_blocked_user_ids(uid)

        # 1. Fetch top-level comments
        top_query: Dict[str, Any] = {
            "post_id": canonical_post_id,
            "parent_id": None,
        }
        if blocked_ids:
            top_query["user_id"] = {"$nin": list(blocked_ids)}

        top_level_comments = (
            await Comment.find(top_query)
            .sort(-Comment.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        if not top_level_comments:
            return []

        # 2. Batch-fetch all replies in a single $in query (fixes N+1)
        top_ids = [c.id for c in top_level_comments]
        reply_query: Dict[str, Any] = {"parent_id": {"$in": top_ids}}
        if blocked_ids:
            reply_query["user_id"] = {"$nin": list(blocked_ids)}

        all_replies = (
            await Comment.find(reply_query)
            .sort(+Comment.created_at)
            .to_list()
        )
        replies_by_parent: Dict[uuid.UUID, List[Dict[str, Any]]] = {}
        for reply in all_replies:
            if reply.parent_id is None:
                continue
            bucket = replies_by_parent.setdefault(reply.parent_id, [])
            if len(bucket) < 3:
                reply_dict = reply.model_dump(by_alias=True)
                if reply.is_deleted:
                    reply_dict["content"] = "[Comment deleted]"
                bucket.append(reply_dict)

        results: List[Dict[str, Any]] = []
        user_ids: Set[str] = set()
        all_comment_ids: List[str] = []

        for c in top_level_comments:
            c_dict = c.model_dump(by_alias=True)
            if c.is_deleted:
                c_dict["content"] = "[Comment deleted]"
            else:
                user_ids.add(c.user_id)
            c_replies = replies_by_parent.get(c.id, [])
            c_dict["latest_replies"] = c_replies
            all_comment_ids.append(str(c.id))
            for r in c_replies:
                all_comment_ids.append(str(r["_id"]))
                if not r.get("is_deleted"):
                    user_ids.add(r["user_id"])
            results.append(c_dict)

        # 3. Batch-fetch viewer's likes
        liked_ids: Set[str] = set()
        if all_comment_ids:
            likes = await CommentLike.find(
                CommentLike.user_id == uid,
                In(CommentLike.comment_id, all_comment_ids),
            ).to_list()
            liked_ids = {like.comment_id for like in likes}

        # 4. Batch-fetch authors
        user_oids: List[PydanticObjectId] = []
        for author_id in user_ids:
            try:
                user_oids.append(PydanticObjectId(author_id))
            except (InvalidId, TypeError, ValueError):
                continue

        user_map: Dict[str, User] = {}
        if user_oids:
            users = await User.find(In(User.id, user_oids)).to_list()
            user_map = {str(u.id): u for u in users}

        # 5. Hydrate response objects
        for c in results:
            c_id = str(c["_id"])
            c["user_interaction"] = {
                "has_liked": c_id in liked_ids,
                "is_author": c["user_id"] == uid,
            }
            if c.get("is_deleted"):
                c["author"] = None
            else:
                author = user_map.get(c["user_id"])
                c["author"] = UserPublicModel.model_validate(author) if author else None

            for r in c.get("latest_replies", []):
                r_id = str(r["_id"])
                r["user_interaction"] = {
                    "has_liked": r_id in liked_ids,
                    "is_author": r["user_id"] == uid,
                }
                if r.get("is_deleted"):
                    r["author"] = None
                else:
                    r_author = user_map.get(r["user_id"])
                    r["author"] = (
                        UserPublicModel.model_validate(r_author) if r_author else None
                    )

        return results

    async def bookmark_post(self, user_id: str, post_id: str) -> Dict[str, str]:
        post = await self._get_accessible_post(user_id, post_id)
        canonical_post_id = str(post.id)

        try:
            bookmark = Bookmark(user_id=str(user_id), post_id=canonical_post_id)
            await bookmark.insert()
        except DuplicateKeyError:
            return {"status": "success", "message": "Post already bookmarked"}

        return {"status": "success", "message": "Post bookmarked"}

    async def unbookmark_post(self, user_id: str, post_id: str) -> Dict[str, str]:
        post_oid = parse_object_id(post_id, "post_id")
        deleted = await Bookmark.find_one(
            Bookmark.user_id == str(user_id),
            Bookmark.post_id == str(post_oid),
        ).delete()
        if not getattr(deleted, "deleted_count", 0):
            return {"status": "success", "message": "Post not bookmarked"}
        return {"status": "success", "message": "Post unbookmarked"}

    async def get_bookmarked_post_ids(self, user_id: str, post_ids: List[str]) -> List[str]:
        """Helper to fetch which posts in a list are bookmarked by the user."""
        if not post_ids:
            return []
        bookmarks = await Bookmark.find(
            Bookmark.user_id == str(user_id),
            In(Bookmark.post_id, post_ids),
        ).to_list()
        return [b.post_id for b in bookmarks]

    async def get_liked_post_ids(self, user_id: str, post_ids: List[str]) -> List[str]:
        """Helper to fetch which posts in a list are liked by the user."""
        if not post_ids:
            return []
        likes = await PostLike.find(
            PostLike.user_id == str(user_id),
            In(PostLike.post_id, post_ids),
        ).to_list()
        return [like.post_id for like in likes]

    async def get_user_bookmarks(
        self, user_id: str, limit: int = 20, offset: int = 0
    ) -> List[Any]:
        uid = str(user_id)
        bookmarks = (
            await Bookmark.find(Bookmark.user_id == uid)
            .sort(-Bookmark.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        if not bookmarks:
            return []

        post_oids: List[PydanticObjectId] = []
        for b in bookmarks:
            try:
                post_oids.append(PydanticObjectId(b.post_id))
            except (InvalidId, TypeError, ValueError):
                continue

        if not post_oids:
            return []

        posts = await Post.find(In(Post.id, post_oids)).to_list()
        if not posts:
            return []

        visible_owners = await filter_visible_owner_ids(uid, {p.owner_id for p in posts})
        posts_map = {str(p.id): p for p in posts if p.owner_id in visible_owners}
        ordered_posts = [posts_map[b.post_id] for b in bookmarks if b.post_id in posts_map]
        if not ordered_posts:
            return []

        from app.posts.hydrator import hydrate_posts

        hydrated = await hydrate_posts(ordered_posts, uid)
        for item in hydrated:
            item.is_bookmarked = True
        return hydrated

    async def share_post(
        self,
        user_id: str,
        post_id: str,
        caption: Optional[str] = None,
        tags: Optional[List[str]] = None,
        location_id: Optional[str] = None,
    ) -> Any:
        uid = str(user_id)

        # 1. Validate & authorize original post
        original_post = await self._get_accessible_post(uid, post_id)

        # 2. Flattening: if sharing a share, share the root (and verify root access)
        root_oid = _extract_post_link_id(original_post.original_post)
        if root_oid is not None:
            target_post = await Post.get(root_oid)
            if not target_post or not await can_view_user(uid, target_post.owner_id):
                raise PostNotFoundException()
            target_post_id = target_post.id
        else:
            target_post = original_post
            target_post_id = original_post.id

        # 3. Validate location (if provided)
        location = None
        if location_id:
            loc_oid = parse_object_id(location_id, "location_id")
            location = await Location.get(loc_oid)
            if not location:
                raise InvalidInputException(f"Invalid location_id: {location_id}")

        clean_tags: List[str] = []
        seen_tags: Set[str] = set()
        for raw in tags or []:
            tag = raw.strip().lstrip("#").lower()
            if tag and tag not in seen_tags and len(clean_tags) < 30:
                clean_tags.append(tag)
                seen_tags.add(tag)

        # 4. Create new post
        new_post = Post(
            owner_id=uid,
            caption=caption,
            original_post=target_post_id,
            tags=clean_tags,
            location=location,
            media=[],
        )
        await new_post.save()

        # 5. Increment share count on root target
        await target_post.inc({Post.share_count: 1})

        # 6. Process hashtags best-effort
        if clean_tags:
            try:
                discovery_service = DiscoveryService()
                await discovery_service.process_post_tags(str(new_post.id), clean_tags)
            except Exception as exc:
                logger.warning(
                    "Failed to process tags for shared post_id=%s: %s",
                    new_post.id,
                    type(exc).__name__,
                )

        # 7. Emit SHARE notification best-effort after commit
        if str(target_post.owner_id) != uid:
            preview = caption[:50] if caption else "shared your post"
            await self._notify_best_effort(
                recipient_id=str(target_post.owner_id),
                actor_id=uid,
                type=NotificationType.SHARE,
                target_id=str(new_post.id),
                metadata={
                    "content": preview,
                    "preview": preview,
                    "original_post_id": str(target_post.id),
                },
            )

        # 8. Hydrate response so author and original_post are populated safely
        from app.posts.hydrator import hydrate_post

        return await hydrate_post(new_post, uid)