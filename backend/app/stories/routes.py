from typing import List, Optional

from app.core.auth.dependencies import get_current_user
from app.core.db.models import User
from app.core.errors import InvalidInputException
from app.stories.schemas import (
    CreateStoryRequest,
    StoryFeedItem,
    StoryReactionRequest,
    StoryReactionResponse,
    StoryResponse,
    StoryStatusResponse,
    StoryViewerResponse,
)
from app.stories.service import StoryService, _media_type_str, _story_thumbnail
from beanie import Link
from fastapi import APIRouter, Body, Depends, HTTPException, Query, status

router = APIRouter(prefix="/stories", tags=["Stories"])


@router.post("/", response_model=StoryResponse, status_code=status.HTTP_201_CREATED)
async def create_story(
    req: CreateStoryRequest,
    current_user: User = Depends(get_current_user),
):
    """Upload a new story (Image/Video) using a valid owned media_id."""
    story = await StoryService.create_story(str(current_user.id), req)

    media_item = story.media
    if isinstance(media_item, Link):
        media_item = await media_item.fetch()
    elif hasattr(media_item, "fetch"):
        media_item = await media_item.fetch()

    if not media_item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Media associated with story not found",
        )

    return StoryResponse(
        id=str(story.id),
        owner_id=story.owner_id,
        media_url=media_item.view_link,
        thumbnail_url=_story_thumbnail(media_item) or None,
        media_type=_media_type_str(media_item),
        caption=story.caption,
        created_at=story.created_at,
        expires_at=story.expires_at,
        views_count=story.views_count,
        viewed=False,
    )


@router.get("/feed", response_model=List[StoryFeedItem])
async def get_stories_feed(
    current_user: User = Depends(get_current_user),
):
    """Get the tray of active stories from active followed users and yourself."""
    return await StoryService.get_stories_feed(str(current_user.id))


@router.post("/{story_id}/view", response_model=StoryStatusResponse, status_code=status.HTTP_200_OK)
async def mark_story_viewed(
    story_id: str,
    current_user: User = Depends(get_current_user),
):
    """Mark a story as seen. Safe to call multiple times."""
    await StoryService.record_view(story_id, str(current_user.id))
    return StoryStatusResponse(status="ok")


@router.get("/{story_id}/viewers", response_model=List[StoryViewerResponse])
async def get_story_viewers(
    story_id: str,
    current_user: User = Depends(get_current_user),
):
    """See who viewed your story. Only the owner can call this."""
    return await StoryService.get_story_viewers(story_id, str(current_user.id))


@router.post("/{story_id}/react", response_model=StoryStatusResponse, status_code=status.HTTP_200_OK)
async def react_to_story(
    story_id: str,
    body: Optional[StoryReactionRequest] = Body(default=None),
    emoji: Optional[str] = Query(default=None, min_length=1, max_length=16),
    current_user: User = Depends(get_current_user),
):
    """Send an emoji reaction to a story via JSON body or query parameter."""
    selected_emoji = body.emoji if body is not None else emoji
    if selected_emoji is None:
        raise InvalidInputException("emoji is required")
    await StoryService.add_reaction(story_id, str(current_user.id), selected_emoji)
    return StoryStatusResponse(status="ok")


@router.get("/{story_id}/reactions", response_model=List[StoryReactionResponse])
async def get_story_reactions(
    story_id: str,
    current_user: User = Depends(get_current_user),
):
    """See reactions to your story. Only the owner can call this."""
    return await StoryService.get_story_reactions(story_id, str(current_user.id))


@router.delete("/{story_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_story(
    story_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete a story owned by the current user and clean up its views, reactions, and unshared media."""
    await StoryService.delete_story(story_id, str(current_user.id))
