import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from app.core.auth.permissions import (
    can_view_user,
    get_active_following_ids,
    get_blocked_user_ids,
    is_blocked,
    parse_object_id,
    require_media_owner,
)
from app.core.db.models import User
from app.core.errors import (
    InvalidInputException,
    MediaValidationException,
    PrivacyException,
    StoryNotFoundException,
    UnauthorizedActionException,
)
from app.core.media.service import MediaService
from app.posts.models import Media, MediaStatus, MediaType, Post
from app.stories.models import Story, StoryView
from app.stories.reactions_models import StoryReaction
from app.stories.schemas import (
    CreateStoryRequest,
    StoryFeedItem,
    StoryReactionResponse,
    StoryResponse,
    StoryViewerResponse,
)
from beanie import Link, PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _media_type_str(media_item: Any) -> str:
    ft = getattr(media_item, "file_type", "image")
    return ft.value if hasattr(ft, "value") else str(ft)


def _story_thumbnail(media_item: Any) -> str:
    if hasattr(media_item, "get_thumbnail_url"):
        return media_item.get_thumbnail_url() or getattr(media_item, "view_link", "") or ""
    return getattr(media_item, "thumbnail_url", None) or getattr(media_item, "view_link", "") or ""


async def _ensure_story_accessible(story: Story, viewer_id: str) -> None:
    if _ensure_utc(story.expires_at) <= datetime.now(timezone.utc):
        raise StoryNotFoundException("Story not found or expired")
    if str(story.owner_id) == str(viewer_id):
        return
    if await is_blocked(viewer_id, story.owner_id):
        raise StoryNotFoundException("Story not found or expired")
    if not await can_view_user(viewer_id, story.owner_id):
        raise PrivacyException("This account is private")


class StoryService:
    @staticmethod
    async def create_story(user_id: str, req: CreateStoryRequest) -> Story:
        media = await require_media_owner(user_id, req.media_id, allow_pending=True)
        if media.status not in (MediaStatus.ACTIVE, MediaStatus.PENDING):
            raise MediaValidationException("Media is not ready for use")

        existing_post = await Post.find_one({"media.$id": media.id})
        if existing_post:
            raise MediaValidationException(
                "Media is already attached to a post and cannot be reused in a story"
            )

        expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
        story = Story(
            owner_id=user_id,
            media=media,
            caption=req.caption,
            expires_at=expires_at,
        )
        await story.insert()
        logger.info("Created story id=%s for owner_id=%s", story.id, user_id)
        return story

    @staticmethod
    async def get_my_stories(user_id: str) -> List[Story]:
        now = datetime.now(timezone.utc)
        return (
            await Story.find(
                Story.owner_id == user_id,
                Story.expires_at > now,
                fetch_links=True,
            )
            .sort("-created_at")
            .to_list()
        )

    @staticmethod
    async def get_stories_feed(user_id: str) -> List[StoryFeedItem]:
        """Get active stories from active followed users and self, excluding blocked users."""
        following_ids = await get_active_following_ids(user_id)
        blocked_ids = await get_blocked_user_ids(user_id)
        allowed_ids = list((following_ids - blocked_ids) | {user_id})

        now = datetime.now(timezone.utc)
        stories = (
            await Story.find(
                In(Story.owner_id, allowed_ids),
                Story.expires_at > now,
                fetch_links=True,
            )
            .sort("owner_id", "created_at")
            .to_list()
        )
        if not stories:
            return []

        story_owner_obj_ids = []
        for oid_str in {s.owner_id for s in stories}:
            try:
                story_owner_obj_ids.append(PydanticObjectId(oid_str))
            except (InvalidId, TypeError, ValueError):
                continue

        users = (
            await User.find(In(User.id, story_owner_obj_ids)).to_list()
            if story_owner_obj_ids
            else []
        )
        user_map = {str(u.id): u for u in users}

        story_ids = [str(s.id) for s in stories]
        views = await StoryView.find(
            In(StoryView.story_id, story_ids),
            StoryView.viewer_id == user_id,
        ).to_list()
        viewed_story_ids = {str(v.story_id) for v in views}

        feed_map: Dict[str, StoryFeedItem] = {}
        for s in stories:
            owner = user_map.get(s.owner_id)
            if not owner:
                continue

            media_item = s.media
            if media_item is None or isinstance(media_item, Link) or not hasattr(media_item, "view_link"):
                continue

            is_owner = s.owner_id == user_id
            s_resp = StoryResponse(
                id=str(s.id),
                owner_id=s.owner_id,
                media_url=media_item.view_link or "",
                thumbnail_url=_story_thumbnail(media_item) or None,
                media_type=_media_type_str(media_item),
                caption=s.caption,
                created_at=s.created_at,
                expires_at=s.expires_at,
                views_count=s.views_count if is_owner else None,
                viewed=str(s.id) in viewed_story_ids,
            )

            if s.owner_id not in feed_map:
                feed_map[s.owner_id] = StoryFeedItem(
                    user_id=str(owner.id),
                    username=owner.username,
                    avatar_url=owner.avatar_url,
                    stories=[],
                )
            feed_map[s.owner_id].stories.append(s_resp)

        return list(feed_map.values())

    @staticmethod
    async def record_view(story_id: str, user_id: str) -> bool:
        oid = parse_object_id(story_id, "story_id")
        story = await Story.get(oid)
        if not story:
            raise StoryNotFoundException("Story not found or expired")

        await _ensure_story_accessible(story, user_id)

        if story.owner_id == user_id:
            return False

        try:
            await StoryView(story_id=str(story.id), viewer_id=user_id).insert()
        except DuplicateKeyError:
            return False

        await Story.find_one(Story.id == story.id).update({"$inc": {"views_count": 1}})
        return True

    @staticmethod
    async def get_story_viewers(story_id: str, user_id: str) -> List[StoryViewerResponse]:
        oid = parse_object_id(story_id, "story_id")
        story = await Story.get(oid)
        if not story:
            raise StoryNotFoundException("Story not found")

        if story.owner_id != user_id:
            raise UnauthorizedActionException("You can only see viewers of your own story")

        views = (
            await StoryView.find(StoryView.story_id == str(story.id))
            .sort("-viewed_at")
            .to_list()
        )
        if not views:
            return []

        blocked_ids = await get_blocked_user_ids(user_id)
        viewer_obj_ids = []
        for vid in {v.viewer_id for v in views if v.viewer_id not in blocked_ids}:
            try:
                viewer_obj_ids.append(PydanticObjectId(vid))
            except (InvalidId, TypeError, ValueError):
                continue

        users = (
            await User.find(In(User.id, viewer_obj_ids)).to_list()
            if viewer_obj_ids
            else []
        )
        user_map = {str(u.id): u for u in users}

        results: List[StoryViewerResponse] = []
        for v in views:
            if v.viewer_id in blocked_ids:
                continue
            u = user_map.get(v.viewer_id)
            if u:
                results.append(
                    StoryViewerResponse(
                        user_id=str(u.id),
                        username=u.username,
                        avatar_url=u.avatar_url,
                        viewed_at=v.viewed_at,
                    )
                )
        return results

    @staticmethod
    async def add_reaction(story_id: str, user_id: str, emoji: str) -> bool:
        cleaned = (emoji or "").strip()
        if not cleaned or len(cleaned) > 16:
            raise InvalidInputException("emoji must be between 1 and 16 characters")

        oid = parse_object_id(story_id, "story_id")
        story = await Story.get(oid)
        if not story:
            raise StoryNotFoundException("Story not found or expired")

        await _ensure_story_accessible(story, user_id)

        reaction = StoryReaction(story_id=str(story.id), user_id=user_id, emoji=cleaned)
        await reaction.insert()
        return True

    @staticmethod
    async def get_story_reactions(story_id: str, user_id: str) -> List[StoryReactionResponse]:
        oid = parse_object_id(story_id, "story_id")
        story = await Story.get(oid)
        if not story:
            raise StoryNotFoundException("Story not found")

        if story.owner_id != user_id:
            raise UnauthorizedActionException("You can only see reactions to your own story")

        reactions = (
            await StoryReaction.find(StoryReaction.story_id == str(story.id))
            .sort("-created_at")
            .to_list()
        )
        if not reactions:
            return []

        blocked_ids = await get_blocked_user_ids(user_id)
        reacter_obj_ids = []
        for rid in {r.user_id for r in reactions if r.user_id not in blocked_ids}:
            try:
                reacter_obj_ids.append(PydanticObjectId(rid))
            except (InvalidId, TypeError, ValueError):
                continue

        users = (
            await User.find(In(User.id, reacter_obj_ids)).to_list()
            if reacter_obj_ids
            else []
        )
        user_map = {str(u.id): u for u in users}

        results: List[StoryReactionResponse] = []
        for r in reactions:
            if r.user_id in blocked_ids:
                continue
            u = user_map.get(r.user_id)
            if u:
                results.append(
                    StoryReactionResponse(
                        user_id=str(u.id),
                        username=u.username,
                        avatar_url=u.avatar_url,
                        emoji=r.emoji,
                        created_at=r.created_at,
                    )
                )
        return results

    @staticmethod
    async def delete_story(story_id: str, user_id: str) -> None:
        from app.messenger.models import Message

        oid = parse_object_id(story_id, "story_id")
        story = await Story.get(oid, fetch_links=True)
        if not story:
            raise StoryNotFoundException("Story not found")

        if story.owner_id != user_id:
            raise UnauthorizedActionException("You can only delete your own story")

        sid = str(story.id)
        media_doc: Media | None = None
        media_oid: PydanticObjectId | None = None
        if story.media is not None:
            if isinstance(story.media, Link):
                ref = getattr(story.media, "ref", None)
                ref_id = getattr(ref, "id", None) if ref is not None else None
                if ref_id is not None:
                    try:
                        media_oid = PydanticObjectId(str(ref_id))
                        media_doc = await Media.get(media_oid)
                    except (InvalidId, TypeError, ValueError):
                        media_oid = None
            elif hasattr(story.media, "id"):
                media_oid = story.media.id
                media_doc = story.media

        await StoryView.find(StoryView.story_id == sid).delete()
        await StoryReaction.find(StoryReaction.story_id == sid).delete()
        await story.delete()

        if media_oid is not None and media_doc is not None:
            in_post = await Post.find({"media.$id": media_oid}).count()
            in_story = await Story.find({"media.$id": media_oid}).count()
            in_message = await Message.find({"media.$id": media_oid}).count()
            if not (in_post or in_story or in_message):
                if media_doc.public_id:
                    resource_type = (
                        "video" if media_doc.file_type == MediaType.VIDEO else "image"
                    )
                    await MediaService.delete_asset(
                        media_doc.public_id, resource_type=resource_type
                    )
                await media_doc.delete()
        logger.info("Deleted story id=%s for owner_id=%s", sid, user_id)
