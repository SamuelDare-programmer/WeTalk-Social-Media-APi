import asyncio
from typing import Any, Dict, Iterable, List, Optional, Set

from beanie import Link, PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId

from app.core.auth.permissions import (
    filter_visible_owner_ids,
    get_active_following_ids,
    get_blocked_user_ids,
)
from app.core.auth.schemas import UserPublicModel
from app.core.db.models import User
from app.core.media.cloudinary_utils import (
    generate_hls_url,
    generate_optimized_mp4_url,
    generate_thumbnail_url,
)
from app.discovery.models import Location
from app.discovery.schemas import LocationResponse
from app.engagement.models import Bookmark, PostLike
from app.posts.models import Media, Post
from app.posts.schemas import MediaResponse, PostResponse


def _to_object_id(value: Any) -> Optional[PydanticObjectId]:
    if isinstance(value, PydanticObjectId):
        return value
    try:
        return PydanticObjectId(str(value))
    except (InvalidId, TypeError, ValueError):
        return None


def _extract_link_id(item: Any) -> Optional[PydanticObjectId]:
    if isinstance(item, Link):
        ref = getattr(item, "ref", None)
        ref_id = getattr(ref, "id", None) if ref is not None else None
        return _to_object_id(ref_id) if ref_id is not None else None
    return None


def _enum_value(value: Any) -> Optional[str]:
    if value is None:
        return None
    if hasattr(value, "value"):
        return str(value.value)
    return str(value)


def _to_public_user(user: Optional[User]) -> Optional[UserPublicModel]:
    if not user:
        return None
    return UserPublicModel(
        _id=user.id,
        username=user.username,
        first_name=user.first_name,
        last_name=user.last_name,
        bio=user.bio,
        avatar_url=user.avatar_url,
        is_private=bool(getattr(user, "is_private", False)),
        followers_count=int(getattr(user, "followers_count", 0)),
        following_count=int(getattr(user, "following_count", 0)),
        created_at=user.created_at,
    )


def serialize_media_item(media_item: Any) -> Optional[MediaResponse]:
    """Serialize a resolved Media document into MediaResponse with derived streaming/thumbnail URLs."""
    if media_item is None or isinstance(media_item, Link) or not hasattr(media_item, "view_link"):
        return None

    file_type = _enum_value(getattr(media_item, "file_type", None))
    raw_media_type = getattr(media_item, "media_type", None)
    media_type = raw_media_type or ("video/mp4" if file_type == "video" else "image/jpeg")
    public_id = getattr(media_item, "public_id", "") or ""
    view_link = getattr(media_item, "view_link", "") or ""
    stored_thumb = getattr(media_item, "thumbnail_url", None)

    if file_type == "video":
        hls_url = generate_hls_url(public_id) or None if public_id else None
        optimized_url = (
            (generate_optimized_mp4_url(public_id) or view_link or None)
            if public_id
            else (view_link or None)
        )
        thumbnail_url = (
            stored_thumb
            or (generate_thumbnail_url(public_id) if public_id else None)
            or view_link
            or None
        )
    else:
        hls_url = None
        optimized_url = view_link or None
        thumbnail_url = stored_thumb or view_link or None

    return MediaResponse(
        media_id=str(media_item.id),
        view_link=view_link or None,
        media_type=media_type,
        file_type=file_type,
        hls_url=hls_url,
        optimized_url=optimized_url,
        thumbnail_url=thumbnail_url,
    )


def serialize_media_dict(media_item: Any) -> Optional[dict[str, Any]]:
    """Serialize a resolved Media document into a consistent dictionary for media listing endpoints."""
    if media_item is None or isinstance(media_item, Link) or not hasattr(media_item, "view_link"):
        return None

    rendered = serialize_media_item(media_item)
    if not rendered:
        return None
    status_val = _enum_value(getattr(media_item, "status", None)) or "ACTIVE"
    media_id = str(media_item.id)
    return {
        "id": media_id,
        "_id": media_id,
        "owner_id": str(getattr(media_item, "owner_id", "")),
        "view_link": rendered.view_link or "",
        "thumbnail_url": rendered.thumbnail_url,
        "hls_url": rendered.hls_url,
        "optimized_url": rendered.optimized_url,
        "media_type": rendered.media_type,
        "file_type": rendered.file_type,
        "status": status_val,
        "created_at": getattr(media_item, "created_at", None),
    }


def _serialize_location(loc: Any) -> Optional[LocationResponse]:
    if loc is None or isinstance(loc, Link):
        return None
    if hasattr(loc, "location") and getattr(loc.location, "coordinates", None):
        if len(loc.location.coordinates) >= 2:
            return LocationResponse.model_validate(loc)
    return None


async def get_excluded_owner_ids(
    viewer_id: str, exclude_following: bool = False, exclude_self: bool = False
) -> Set[str]:
    """Return owner IDs hidden from viewer_id (blocks plus non-followed private accounts)."""
    viewer = str(viewer_id)
    blocked_task = get_blocked_user_ids(viewer)
    following_task = get_active_following_ids(viewer)
    private_task = (
        User.get_pymongo_collection()
        .find({"is_private": True}, {"_id": 1})
        .to_list(length=None)
    )
    blocked_ids, following_ids, private_docs = await asyncio.gather(
        blocked_task, following_task, private_task
    )

    excluded: Set[str] = set(blocked_ids)
    for doc in private_docs:
        uid = str(doc["_id"])
        if uid == viewer:
            continue
        if exclude_following or uid not in following_ids:
            excluded.add(uid)

    if exclude_following:
        excluded.update(following_ids)
    if exclude_self:
        excluded.add(viewer)

    return excluded


async def _resolve_posts_graph(
    roots: List[Post], max_depth: int
) -> tuple[Dict[str, Post], Dict[str, Media], Dict[str, Location]]:
    """Batch-resolve unresolved original_post, Media, and Location Beanie Links up to max_depth."""
    post_map: Dict[str, Post] = {}
    media_map: Dict[str, Media] = {}
    location_map: Dict[str, Location] = {}

    current_level: List[Post] = list(roots)
    missing_media_ids: Set[PydanticObjectId] = set()
    missing_location_ids: Set[PydanticObjectId] = set()

    for depth in range(max_depth + 1):
        if not current_level:
            break

        next_orig_ids: Set[PydanticObjectId] = set()
        next_level: List[Post] = []

        for p in current_level:
            pid = str(p.id)
            post_map[pid] = p

            for m in p.media or []:
                link_id = _extract_link_id(m)
                if link_id is not None:
                    missing_media_ids.add(link_id)
                elif hasattr(m, "id") and hasattr(m, "view_link"):
                    media_map[str(m.id)] = m

            if p.location is not None:
                loc_link_id = _extract_link_id(p.location)
                if loc_link_id is not None:
                    missing_location_ids.add(loc_link_id)
                elif hasattr(p.location, "id") and hasattr(p.location, "location"):
                    location_map[str(p.location.id)] = p.location

            if depth < max_depth and p.original_post is not None:
                orig_link_id = _extract_link_id(p.original_post)
                if orig_link_id is not None:
                    if str(orig_link_id) not in post_map:
                        next_orig_ids.add(orig_link_id)
                elif hasattr(p.original_post, "id") and hasattr(p.original_post, "owner_id"):
                    if str(p.original_post.id) not in post_map:
                        next_level.append(p.original_post)

        if next_orig_ids:
            fetched_orig = await Post.find(
                In(Post.id, list(next_orig_ids)), fetch_links=False
            ).to_list()
            for orig in fetched_orig:
                if str(orig.id) not in post_map:
                    next_level.append(orig)

        current_level = next_level

    fetch_tasks = []
    media_oid_list = [mid for mid in missing_media_ids if str(mid) not in media_map]
    loc_oid_list = [lid for lid in missing_location_ids if str(lid) not in location_map]

    if media_oid_list:
        fetch_tasks.append(Media.find(In(Media.id, media_oid_list)).to_list())
    if loc_oid_list:
        fetch_tasks.append(Location.find(In(Location.id, loc_oid_list)).to_list())

    if fetch_tasks:
        fetched = await asyncio.gather(*fetch_tasks)
        idx = 0
        if media_oid_list:
            for m in fetched[idx]:
                media_map[str(m.id)] = m
            idx += 1
        if loc_oid_list:
            for loc in fetched[idx]:
                location_map[str(loc.id)] = loc

    return post_map, media_map, location_map


def _get_original_post_doc(post: Post, post_map: Dict[str, Post]) -> Optional[Post]:
    orig = post.original_post
    if orig is None:
        return None
    link_id = _extract_link_id(orig)
    if link_id is not None:
        return post_map.get(str(link_id))
    if hasattr(orig, "id") and hasattr(orig, "owner_id"):
        return orig
    return None


def _collect_visible_original_owners(
    roots: Iterable[Post], post_map: Dict[str, Post], max_depth: int
) -> Set[str]:
    owners: Set[str] = set()
    frontier = list(roots)
    visited: Set[str] = {str(p.id) for p in roots}

    for _ in range(max_depth):
        next_frontier: List[Post] = []
        for p in frontier:
            orig = _get_original_post_doc(p, post_map)
            if orig is None:
                continue
            owners.add(str(orig.owner_id))
            oid = str(orig.id)
            if oid not in visited:
                visited.add(oid)
                next_frontier.append(orig)
        frontier = next_frontier
        if not frontier:
            break

    return owners


async def hydrate_posts(
    posts: list[Post], viewer_id: str, max_depth: int = 1
) -> list[PostResponse]:
    """Hydrate posts with safe Link resolution, privacy-filtered original_post, public authors, media URLs, and viewer engagement flags."""
    if not posts:
        return []

    depth_limit = max(0, max_depth)
    viewer_str = str(viewer_id) if viewer_id else ""

    post_map, media_map, location_map = await _resolve_posts_graph(posts, depth_limit)

    orig_owner_ids = (
        _collect_visible_original_owners(posts, post_map, depth_limit)
        if depth_limit > 0
        else set()
    )
    visible_orig_owners = (
        await filter_visible_owner_ids(viewer_str, orig_owner_ids)
        if (orig_owner_ids and viewer_str)
        else set()
    )

    author_id_strs: Set[str] = set()
    engagement_post_ids: Set[str] = set()

    def _collect_meta(p: Post, depth: int, seen: Set[str]) -> None:
        pid = str(p.id)
        if pid in seen:
            return
        seen.add(pid)
        author_id_strs.add(str(p.owner_id))
        engagement_post_ids.add(pid)
        if depth < depth_limit:
            orig = _get_original_post_doc(p, post_map)
            if orig is not None and str(orig.owner_id) in visible_orig_owners:
                _collect_meta(orig, depth + 1, seen)

    seen_meta: Set[str] = set()
    for p in posts:
        _collect_meta(p, 0, seen_meta)

    author_oids = [oid for aid in author_id_strs if (oid := _to_object_id(aid)) is not None]
    post_id_list = list(engagement_post_ids)

    users_task = User.find(In(User.id, author_oids)).to_list() if author_oids else asyncio.sleep(0, result=[])
    if viewer_str and post_id_list:
        likes_task = PostLike.find(
            PostLike.user_id == viewer_str, In(PostLike.post_id, post_id_list)
        ).to_list()
        bookmarks_task = Bookmark.find(
            Bookmark.user_id == viewer_str, In(Bookmark.post_id, post_id_list)
        ).to_list()
    else:
        likes_task = asyncio.sleep(0, result=[])
        bookmarks_task = asyncio.sleep(0, result=[])

    users, likes, bookmarks = await asyncio.gather(users_task, likes_task, bookmarks_task)

    user_map: Dict[str, UserPublicModel] = {}
    for u in users:
        pub = _to_public_user(u)
        if pub is not None:
            user_map[str(u.id)] = pub

    liked_set = {like.post_id for like in likes}
    bookmarked_set = {bm.post_id for bm in bookmarks}

    def _build_response(p: Post, depth: int, ancestors: Set[str]) -> PostResponse:
        pid = str(p.id)
        rendered_media: List[MediaResponse] = []
        for m in p.media or []:
            m_link_id = _extract_link_id(m)
            resolved_m = media_map.get(str(m_link_id)) if m_link_id is not None else m
            item = serialize_media_item(resolved_m)
            if item is not None:
                rendered_media.append(item)

        resolved_loc: Any = None
        if p.location is not None:
            loc_link_id = _extract_link_id(p.location)
            resolved_loc = location_map.get(str(loc_link_id)) if loc_link_id is not None else p.location

        original_post_resp: Optional[PostResponse] = None
        if depth < depth_limit:
            orig = _get_original_post_doc(p, post_map)
            if (
                orig is not None
                and str(orig.id) not in ancestors
                and str(orig.owner_id) in visible_orig_owners
            ):
                original_post_resp = _build_response(orig, depth + 1, ancestors | {pid})

        return PostResponse(
            id=pid,
            owner_id=str(p.owner_id),
            author=user_map.get(str(p.owner_id)),
            caption=p.caption,
            media=rendered_media,
            likes_count=int(getattr(p, "likes_count", 0)),
            comments_count=int(getattr(p, "comments_count", 0)),
            share_count=int(getattr(p, "share_count", 0)),
            created_at=p.created_at,
            updated_at=getattr(p, "updated_at", None),
            is_liked=pid in liked_set,
            is_bookmarked=pid in bookmarked_set,
            original_post=original_post_resp,
            location=_serialize_location(resolved_loc),
        )

    return [_build_response(p, 0, set()) for p in posts]


async def hydrate_post(
    post: Post, viewer_id: str, max_depth: int = 1
) -> PostResponse:
    """Hydrate a single Post document into PostResponse."""
    hydrated = await hydrate_posts([post], viewer_id=viewer_id, max_depth=max_depth)
    return hydrated[0]
