from typing import List, Optional, Union

from app.core.auth.dependencies import get_current_user
from app.core.auth.rate_limit import rate_limit
from app.core.db.models import User
from app.discovery.schemas import (
    CustomLocationRequest,
    HashtagResponse,
    LocationResponse,
    ReverseGeocodeResponse,
    SuggestedUserResponse,
    UserSearchResponse,
)
from app.discovery.service import DiscoveryService
from app.posts.hydrator import hydrate_posts
from app.posts.schemas import PostResponse
from fastapi import APIRouter, Depends, HTTPException, Query, status

router = APIRouter(prefix="/discovery", tags=["discovery"])


@router.get(
    "/search",
    response_model=List[Union[UserSearchResponse, HashtagResponse, LocationResponse]],
)
async def search(
    q: str = Query(..., min_length=1, max_length=100),
    type: str = Query(..., pattern="^(user|tag|place)$"),
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    lat: Optional[float] = Query(None, ge=-90.0, le=90.0),
    lng: Optional[float] = Query(None, ge=-180.0, le=180.0),
    current_user: User = Depends(get_current_user),
):
    """Universal search endpoint for users, hashtags, and places."""
    service = DiscoveryService()
    if type == "user":
        return await service.search_users(
            q, str(current_user.id), limit=limit, offset=offset
        )
    if type == "tag":
        hashtags = await service.search_hashtags(q, limit=limit, offset=offset)
        return [
            HashtagResponse(
                _id=str(tag.id),
                name=tag.name,
                post_count=tag.post_count,
            )
            for tag in hashtags
        ]
    if type == "place":
        locations = await service.search_locations(
            q, limit=limit, lat=lat, lng=lng, offset=offset
        )
        return [LocationResponse.model_validate(loc) for loc in locations]
    return []


@router.get("/suggestions", response_model=List[SuggestedUserResponse])
async def get_suggestions(
    limit: int = Query(3, ge=1, le=50),
    current_user: User = Depends(get_current_user),
):
    """Get suggested users based on follower count, excluding followed and blocked users."""
    service = DiscoveryService()
    return await service.get_suggested_users(str(current_user.id), limit=limit)


@router.get(
    "/trending",
    response_model=List[HashtagResponse],
    dependencies=[Depends(rate_limit("trending", 60, 60))],
)
async def get_trending_hashtags(
    limit: int = Query(10, ge=1, le=50),
    current_user: User = Depends(get_current_user),
):
    """Get trending hashtags ordered by post count."""
    service = DiscoveryService()
    hashtags = await service.get_trending_hashtags(limit=limit)
    return [
        HashtagResponse(
            id=str(tag.id),
            name=tag.name,
            post_count=tag.post_count,
        )
        for tag in hashtags
    ]


@router.get("/places/{location_id}", response_model=List[PostResponse])
async def get_posts_by_location(
    location_id: str,
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get visible posts tagged at a specific location."""
    viewer_id = str(current_user.id)
    service = DiscoveryService()
    posts = await service.get_posts_by_location(
        location_id, viewer_id=viewer_id, limit=limit, offset=offset
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get("/tags/{tag_name}", response_model=List[PostResponse])
async def get_posts_by_tag(
    tag_name: str,
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    type: Optional[str] = Query(None, pattern="^(image|video)$"),
    current_user: User = Depends(get_current_user),
):
    """Get visible posts associated with a hashtag."""
    viewer_id = str(current_user.id)
    service = DiscoveryService()
    posts = await service.get_posts_by_hashtag(
        tag_name, viewer_id=viewer_id, limit=limit, offset=offset, media_type=type
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get(
    "/geocode/reverse",
    response_model=ReverseGeocodeResponse,
    dependencies=[Depends(rate_limit("geocode", 30, 60))],
)
async def reverse_geocode(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    current_user: User = Depends(get_current_user),
):
    """Reverse-geocode coordinates using the configured geocoding provider."""
    service = DiscoveryService()
    result = await service._fetch_radar_reverse(lat, lng)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Location not found"
        )
    return result


@router.post(
    "/places/custom",
    response_model=LocationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_custom_place(
    payload: CustomLocationRequest,
    current_user: User = Depends(get_current_user),
):
    """Create a custom location owned by the current user."""
    service = DiscoveryService()
    return await service.create_custom_location(
        name=payload.name,
        address=payload.address,
        city=payload.city,
        state=payload.state,
        country=payload.country,
        lat=payload.latitude,
        lng=payload.longitude,
        owner_id=str(current_user.id),
    )


@router.get("/explore", response_model=List[PostResponse])
async def get_explore_feed(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    type: Optional[str] = Query(None, pattern="^(image|video)$"),
    current_user: User = Depends(get_current_user),
):
    """Explore Feed: Discover engaging public content from users you don't follow."""
    viewer_id = str(current_user.id)
    service = DiscoveryService()
    posts = await service.get_explore_feed(
        viewer_id, limit=limit, offset=offset, media_type=type
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get("/shorts", response_model=List[PostResponse])
async def get_shorts_feed(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Shorts Feed: Discover visible video content deterministically with pagination."""
    viewer_id = str(current_user.id)
    service = DiscoveryService()
    posts = await service.get_global_videos_feed(
        viewer_id, limit=limit, offset=offset
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)
