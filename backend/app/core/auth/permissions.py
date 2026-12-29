from typing import TYPE_CHECKING, Optional, Set, Union

from beanie import PydanticObjectId
from beanie.operators import In
from bson.errors import InvalidId

from app.core.db.models import FollowStatus, User, UserBlocks, UserFollows
from app.core.errors import (
    InvalidInputException,
    MediaValidationException,
    UnauthorizedActionException,
)

if TYPE_CHECKING:
    from app.posts.models import Media


def parse_object_id(value: str, field_name: str = "id") -> PydanticObjectId:
    """Parse a MongoDB ObjectId string or raise a clean HTTP 400 InvalidInputException."""
    try:
        return PydanticObjectId(value)
    except (InvalidId, TypeError, ValueError) as exc:
        raise InvalidInputException(f"Invalid {field_name}") from exc


async def is_blocked(user_a: str, user_b: str) -> bool:
    """Return True if either user has blocked the other."""
    a, b = str(user_a), str(user_b)
    if not a or not b or a == b:
        return False
    block = await UserBlocks.find_one(
        {
            "$or": [
                {"blocker_id": a, "blocked_id": b},
                {"blocker_id": b, "blocked_id": a},
            ]
        }
    )
    return block is not None


async def get_blocked_user_ids(user_id: str) -> Set[str]:
    """Return the set of all user IDs blocked by or blocking user_id."""
    uid = str(user_id)
    blocks = await UserBlocks.find(
        {"$or": [{"blocker_id": uid}, {"blocked_id": uid}]}
    ).to_list()
    blocked_ids: Set[str] = set()
    for block in blocks:
        if block.blocker_id != uid:
            blocked_ids.add(block.blocker_id)
        if block.blocked_id != uid:
            blocked_ids.add(block.blocked_id)
    return blocked_ids


async def get_active_following_ids(user_id: str) -> Set[str]:
    """Return the set of user IDs that user_id actively follows."""
    uid = str(user_id)
    follows = await UserFollows.find(
        UserFollows.follower_id == uid,
        UserFollows.status == FollowStatus.ACTIVE,
    ).to_list()
    return {f.following_id for f in follows}


async def can_view_user(viewer_id: Optional[str], target_user: Union[User, str]) -> bool:
    """Check whether viewer_id may view target_user's protected content."""
    if isinstance(target_user, str):
        try:
            oid = PydanticObjectId(target_user)
        except (InvalidId, TypeError, ValueError):
            return False
        user_doc = await User.get(oid)
        if not user_doc:
            return False
    else:
        user_doc = target_user

    target_id = str(user_doc.id)
    viewer = str(viewer_id) if viewer_id is not None else None

    if viewer is not None and viewer == target_id:
        return True
    if viewer is not None and await is_blocked(viewer, target_id):
        return False
    if not user_doc.is_private:
        return True
    if viewer is None:
        return False

    follow = await UserFollows.find_one(
        UserFollows.follower_id == viewer,
        UserFollows.following_id == target_id,
        UserFollows.status == FollowStatus.ACTIVE,
    )
    return follow is not None


async def filter_visible_owner_ids(viewer_id: str, owner_ids: Set[str]) -> Set[str]:
    """Batch-filter owner_ids to only those visible to viewer_id (respecting blocks & privacy)."""
    if not owner_ids:
        return set()

    viewer = str(viewer_id)
    normalized = {str(oid) for oid in owner_ids if oid}
    visible: Set[str] = set()
    if viewer in normalized:
        visible.add(viewer)

    blocked = await get_blocked_user_ids(viewer)
    candidate_strs = [oid for oid in normalized if oid != viewer and oid not in blocked]
    if not candidate_strs:
        return visible

    candidate_oids = []
    for oid_str in candidate_strs:
        try:
            candidate_oids.append(PydanticObjectId(oid_str))
        except (InvalidId, TypeError, ValueError):
            continue

    if not candidate_oids:
        return visible

    users = await User.find(In(User.id, candidate_oids)).to_list()
    private_ids = []
    for user in users:
        uid = str(user.id)
        if not user.is_private:
            visible.add(uid)
        else:
            private_ids.append(uid)

    if private_ids:
        active_follows = await UserFollows.find(
            UserFollows.follower_id == viewer,
            In(UserFollows.following_id, private_ids),
            UserFollows.status == FollowStatus.ACTIVE,
        ).to_list()
        for follow in active_follows:
            visible.add(follow.following_id)

    return visible


async def require_media_owner(
    user_id: str, media_id: str, allow_pending: bool = False
) -> "Media":
    """Fetch a Media doc and verify ownership (and ACTIVE status unless allow_pending=True)."""
    from app.posts.models import Media, MediaStatus

    oid = parse_object_id(media_id, "media_id")
    media = await Media.get(oid)
    if not media:
        raise MediaValidationException("Media not found")
    if str(media.owner_id) != str(user_id):
        raise UnauthorizedActionException("You do not have permission to use this media")
    if not allow_pending and media.status != MediaStatus.ACTIVE:
        raise MediaValidationException("Media is not active yet")
    return media
