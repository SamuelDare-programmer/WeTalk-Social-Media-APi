from typing import List

from fastapi import APIRouter, Depends, Query

from app.core.auth.dependencies import get_current_user
from app.core.auth.permissions import get_active_following_ids, get_blocked_user_ids
from app.core.db.models import User
from app.posts.hydrator import hydrate_posts
from app.posts.models import Post
from app.posts.schemas import PostResponse

router = APIRouter(prefix="/feed", tags=["feed"])


@router.get("/timeline", response_model=List[PostResponse])
async def get_timeline(
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get the personalized timeline (posts from active followed users and self, excluding blocked users)."""
    viewer_id = str(current_user.id)
    following_ids = await get_active_following_ids(viewer_id)
    blocked_ids = await get_blocked_user_ids(viewer_id)

    allowed_ids = list((following_ids - blocked_ids) | {viewer_id})

    posts = (
        await Post.find({"owner_id": {"$in": allowed_ids}}, fetch_links=True)
        .sort(-Post.created_at)
        .skip(offset)
        .limit(limit)
        .to_list()
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)
