from typing import List

from fastapi import APIRouter, Depends, Query, status

from app.core.auth.dependencies import get_current_user
from app.core.db.models import User
from app.engagement.schemas import CommentCreate, CommentTreeResponse, SharePostRequest
from app.engagement.service import EngagementService
from app.posts.schemas import PostResponse

router = APIRouter(prefix="/posts", tags=["engagement"])


@router.post("/{post_id}/likes", status_code=status.HTTP_200_OK)
async def like_post_endpoint(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Like a post. Idempotent operation."""
    service = EngagementService()
    return await service.like_post(user_id=str(current_user.id), post_id=post_id)


@router.delete("/{post_id}/likes", status_code=status.HTTP_200_OK)
async def unlike_post_endpoint(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Unlike a post. Idempotent operation."""
    service = EngagementService()
    return await service.unlike_post(user_id=str(current_user.id), post_id=post_id)


@router.post(
    "/{post_id}/comments",
    status_code=status.HTTP_201_CREATED,
    response_model=CommentTreeResponse,
)
async def create_comment_endpoint(
    post_id: str,
    body: CommentCreate,
    current_user: User = Depends(get_current_user),
):
    """Add a comment to a post. Supports one level of nesting (replies)."""
    service = EngagementService()
    return await service.add_comment(
        user_id=str(current_user.id),
        post_id=post_id,
        content=body.content,
        parent_id=body.parent_id,
    )


@router.delete("/comments/{comment_id}", status_code=status.HTTP_200_OK)
async def delete_comment_endpoint(
    comment_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete a comment. Performs a soft delete if the comment has replies."""
    service = EngagementService()
    return await service.delete_comment(
        user_id=str(current_user.id), comment_id=comment_id
    )


@router.get(
    "/{post_id}/comments",
    status_code=status.HTTP_200_OK,
    response_model=List[CommentTreeResponse],
)
async def get_comments_endpoint(
    post_id: str,
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get comments for a post. Returns top-level comments with a preview of up to 3 replies."""
    service = EngagementService()
    return await service.get_comments(
        post_id=post_id,
        limit=limit,
        offset=offset,
        user_id=str(current_user.id),
    )


@router.post("/comments/{comment_id}/likes", status_code=status.HTTP_200_OK)
async def like_comment_endpoint(
    comment_id: str,
    current_user: User = Depends(get_current_user),
):
    """Like a comment. Idempotent."""
    service = EngagementService()
    return await service.like_comment(
        user_id=str(current_user.id), comment_id=comment_id
    )


@router.delete("/comments/{comment_id}/likes", status_code=status.HTTP_200_OK)
async def unlike_comment_endpoint(
    comment_id: str,
    current_user: User = Depends(get_current_user),
):
    """Unlike a comment. Idempotent."""
    service = EngagementService()
    return await service.unlike_comment(
        user_id=str(current_user.id), comment_id=comment_id
    )


@router.post("/{post_id}/bookmark", status_code=status.HTTP_200_OK)
async def bookmark_post_endpoint(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Bookmark a post. Idempotent."""
    service = EngagementService()
    return await service.bookmark_post(user_id=str(current_user.id), post_id=post_id)


@router.delete("/{post_id}/bookmark", status_code=status.HTTP_200_OK)
async def unbookmark_post_endpoint(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Remove a bookmark from a post. Idempotent."""
    service = EngagementService()
    return await service.unbookmark_post(user_id=str(current_user.id), post_id=post_id)


@router.get(
    "/bookmarks",
    status_code=status.HTTP_200_OK,
    response_model=List[PostResponse],
)
async def get_user_bookmarks_endpoint(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get the current user's bookmarked posts."""
    service = EngagementService()
    return await service.get_user_bookmarks(
        user_id=str(current_user.id), limit=limit, offset=offset
    )


@router.post(
    "/{post_id}/share",
    status_code=status.HTTP_201_CREATED,
    response_model=PostResponse,
)
async def share_post_endpoint(
    post_id: str,
    body: SharePostRequest,
    current_user: User = Depends(get_current_user),
):
    """Share (Repost) a post. Creates a new post referencing the original."""
    service = EngagementService()
    return await service.share_post(
        user_id=str(current_user.id),
        post_id=post_id,
        caption=body.caption,
        tags=body.tags,
        location_id=body.location_id,
    )