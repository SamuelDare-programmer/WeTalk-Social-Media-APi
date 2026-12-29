from typing import Optional

from fastapi import APIRouter, Depends, Query, status

from app.core.auth.dependencies import get_current_user
from app.core.auth.schemas import UserPublicModel
from app.core.auth.service import UserService
from app.core.db.models import User
from app.following.schemas import (
    ActionResponse,
    FollowListResponse,
    FollowRequestAction,
    RelationshipResponse,
)

from .service import FollowService

router = APIRouter(prefix="/users", tags=["following"])


# Static paths MUST be registered before "/{identifier}" to prevent route shadowing.


@router.get("/blocked", response_model=FollowListResponse)
async def get_blocked_users(
    limit: int = Query(20, ge=1, le=100),
    cursor: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """Get a list of users blocked by the current user."""
    service = FollowService()
    return await service.get_blocked_users(str(current_user.id), limit, cursor)


@router.get("/requests/pending", response_model=FollowListResponse)
async def get_pending_requests(
    limit: int = Query(20, ge=1, le=100),
    cursor: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """Get a list of pending follow requests for the current user."""
    service = FollowService()
    return await service.get_pending_requests(str(current_user.id), limit, cursor)


@router.post(
    "/requests/{follower_id}/action",
    status_code=status.HTTP_200_OK,
    response_model=RelationshipResponse,
)
async def respond_to_follow_request(
    follower_id: str,
    req: FollowRequestAction,
    current_user: User = Depends(get_current_user),
):
    """Accept or Decline a follow request from a specific user."""
    service = FollowService()
    return await service.respond_to_follow_request(
        target_user_id=str(current_user.id),
        follower_id=follower_id,
        action=req.action,
    )


@router.delete(
    "/followers/{follower_id}",
    status_code=status.HTTP_200_OK,
    response_model=ActionResponse,
)
async def remove_follower_endpoint(
    follower_id: str,
    current_user: User = Depends(get_current_user),
):
    """Soft-remove a follower without blocking them."""
    service = FollowService()
    return await service.remove_follower(
        current_user_id=str(current_user.id),
        follower_id=follower_id,
    )


@router.get("/{identifier}", response_model=UserPublicModel)
async def get_user_profile(
    identifier: str,
    current_user: User = Depends(get_current_user),
):
    """Fetch a user's public profile by ObjectId or lowercase username."""
    service = UserService()
    return await service.get_public_profile(identifier, current_user)


@router.get("/{user_id}/followers", response_model=FollowListResponse)
async def get_followers(
    user_id: str,
    limit: int = Query(20, ge=1, le=100),
    cursor: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """Get a list of users following the target user_id."""
    service = FollowService()
    return await service.get_followers(user_id, str(current_user.id), limit, cursor)


@router.get("/{user_id}/following", response_model=FollowListResponse)
async def get_following(
    user_id: str,
    limit: int = Query(20, ge=1, le=100),
    cursor: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    """Get a list of users that the target user_id follows."""
    service = FollowService()
    return await service.get_following(user_id, str(current_user.id), limit, cursor)


@router.post(
    "/{user_id}/block",
    status_code=status.HTTP_200_OK,
    response_model=ActionResponse,
)
async def block_user_endpoint(
    user_id: str,
    current_user: User = Depends(get_current_user),
):
    """Block a user. Removes all follow relationships between the two users."""
    service = FollowService()
    return await service.block_user(str(current_user.id), user_id)


@router.delete(
    "/{user_id}/block",
    status_code=status.HTTP_200_OK,
    response_model=ActionResponse,
)
async def unblock_user_endpoint(
    user_id: str,
    current_user: User = Depends(get_current_user),
):
    """Unblock a previously blocked user."""
    service = FollowService()
    return await service.unblock_user(str(current_user.id), user_id)


@router.post(
    "/{user_id}/follow",
    status_code=status.HTTP_200_OK,
    response_model=RelationshipResponse,
)
async def follow_user_endpoint(
    user_id: str,
    current_user: User = Depends(get_current_user),
):
    """Follow a user."""
    service = FollowService()
    return await service.follow_user(
        follower_id=str(current_user.id), target_user_id=user_id
    )


@router.delete(
    "/{user_id}/follow",
    status_code=status.HTTP_200_OK,
    response_model=ActionResponse,
)
async def unfollow_user_endpoint(
    user_id: str,
    current_user: User = Depends(get_current_user),
):
    """Unfollow a user."""
    service = FollowService()
    return await service.unfollow_user(
        follower_id=str(current_user.id), target_user_id=user_id
    )