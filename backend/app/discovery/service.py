import asyncio
import logging
import re
from typing import Any, Dict, List, Optional

import httpx
from app.core.auth.permissions import (
    filter_visible_owner_ids,
    get_blocked_user_ids,
    parse_object_id,
)
from app.core.config import settings
from app.core.db.models import FollowStatus, User, UserFollows
from app.discovery.models import Hashtag, Location, PostTag
from app.posts.hydrator import get_excluded_owner_ids
from app.posts.models import Post
from beanie import PydanticObjectId
from bson.errors import InvalidId
from pymongo.errors import DuplicateKeyError

logger = logging.getLogger(__name__)

_http_client: Optional[httpx.AsyncClient] = None
_http_client_loop: Optional[asyncio.AbstractEventLoop] = None


def _get_http_client() -> httpx.AsyncClient:
    """Return a shared pooled httpx.AsyncClient bound to the current running event loop."""
    global _http_client, _http_client_loop
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    if (
        _http_client is None
        or _http_client.is_closed
        or (current_loop is not None and _http_client_loop is not current_loop)
    ):
        _http_client = httpx.AsyncClient(timeout=5.0)
        _http_client_loop = current_loop
    return _http_client


def _media_matches_type(media_item: Any, media_type: str) -> bool:
    ft = getattr(media_item, "file_type", None)
    if ft is None:
        return False
    ft_val = ft.value if hasattr(ft, "value") else ft
    return ft == media_type or ft_val == media_type


class DiscoveryService:
    async def get_trending_hashtags(self, limit: int = 10) -> List[Hashtag]:
        return await Hashtag.find_all().sort("-post_count").limit(limit).to_list()

    async def search_hashtags(
        self, query: str, limit: int = 10, offset: int = 0
    ) -> List[Hashtag]:
        cleaned = query.strip().lower().lstrip("#")
        if not cleaned:
            return []
        safe_query = re.escape(cleaned)
        return (
            await Hashtag.find({"name": {"$regex": f"^{safe_query}", "$options": "i"}})
            .sort("-post_count")
            .skip(offset)
            .limit(limit)
            .to_list()
        )

    async def search_locations(
        self,
        query: str,
        limit: int = 20,
        lat: Optional[float] = None,
        lng: Optional[float] = None,
        offset: int = 0,
    ) -> List[Location]:
        query = query.strip()
        if not query:
            return []

        safe_query = re.escape(query)
        local_results = (
            await Location.find({"name": {"$regex": safe_query, "$options": "i"}})
            .skip(offset)
            .limit(limit)
            .to_list()
        )

        # If we already have enough local results or offset pagination is active, return local results
        if len(local_results) >= 5 or offset > 0:
            return local_results

        external_data = await self._fetch_radar_locations(query, limit, lat, lng)
        final_results = list(local_results)
        existing_ids = {loc.provider_id for loc in local_results if loc.provider_id}

        for item in external_data:
            ext_id = item["provider_id"]
            if ext_id in existing_ids:
                continue

            cached_loc = await Location.find_one({"provider_id": ext_id})
            if cached_loc:
                final_results.append(cached_loc)
                existing_ids.add(ext_id)
            else:
                new_loc = Location(
                    name=item["name"],
                    location={
                        "type": "Point",
                        "coordinates": [
                            item["coordinates"]["lng"],
                            item["coordinates"]["lat"],
                        ],
                    },
                    provider_id=ext_id,
                    provider="radar",
                    address=item.get("full_address"),
                )
                try:
                    await new_loc.save()
                    final_results.append(new_loc)
                    existing_ids.add(ext_id)
                except DuplicateKeyError:
                    existing = await Location.find_one({"provider_id": ext_id})
                    if existing:
                        final_results.append(existing)
                        existing_ids.add(ext_id)

        return final_results[:limit]

    async def search_users(
        self,
        query: str,
        current_user_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        query = query.strip().lower()
        if not query:
            return []

        blocked_ids = await get_blocked_user_ids(current_user_id)
        blocked_oids = []
        for bid in blocked_ids:
            try:
                blocked_oids.append(PydanticObjectId(bid))
            except (InvalidId, TypeError, ValueError):
                continue

        safe_query = re.escape(query)
        regex_pattern = {"$regex": safe_query, "$options": "i"}
        mongo_query: Dict[str, Any] = {
            "$or": [
                {"username": regex_pattern},
                {"first_name": regex_pattern},
                {"last_name": regex_pattern},
            ]
        }
        if blocked_oids:
            mongo_query["_id"] = {"$nin": blocked_oids}

        fetch_cap = min(max(limit + offset, 50), 200)
        users = await User.find(mongo_query).limit(fetch_cap).to_list()
        if not users:
            return []

        user_ids = [str(u.id) for u in users]
        i_follow_task = UserFollows.find(
            {
                "follower_id": current_user_id,
                "following_id": {"$in": user_ids},
                "status": FollowStatus.ACTIVE,
            }
        ).to_list()
        follows_me_task = UserFollows.find(
            {
                "follower_id": {"$in": user_ids},
                "following_id": current_user_id,
                "status": FollowStatus.ACTIVE,
            }
        ).to_list()
        i_follow, follows_me = await asyncio.gather(i_follow_task, follows_me_task)

        following_ids = {f.following_id for f in i_follow}
        follower_ids = {f.follower_id for f in follows_me}

        results = []
        for user in users:
            uid = str(user.id)
            score = 0
            if uid in following_ids:
                score += 2
            if uid in follower_ids:
                score += 1
            results.append(
                {
                    "_id": uid,
                    "username": user.username,
                    "full_name": f"{user.first_name} {user.last_name}".strip(),
                    "avatar_url": user.avatar_url,
                    "is_following": uid in following_ids,
                    "score": score,
                }
            )

        results.sort(key=lambda x: (-x["score"], x["username"]))
        return results[offset : offset + limit]

    async def get_posts_by_hashtag(
        self,
        hashtag_name: str,
        viewer_id: str,
        limit: int = 20,
        offset: int = 0,
        media_type: Optional[str] = None,
    ) -> List[Post]:
        normalized = hashtag_name.strip().lower().lstrip("#")
        if not normalized:
            return []

        tag = await Hashtag.find_one({"name": normalized})
        if not tag:
            return []

        target_needed = offset + limit
        batch_size = max(limit * 3, 30)
        cursor_skip = 0
        collected: List[Post] = []
        tag_id_str = str(tag.id)

        while len(collected) < target_needed:
            post_tags = (
                await PostTag.find(PostTag.hashtag_id == tag_id_str)
                .sort("-_id")
                .skip(cursor_skip)
                .limit(batch_size)
                .to_list()
            )
            if not post_tags:
                break

            cursor_skip += len(post_tags)
            ordered_ids: List[str] = []
            post_oids: List[PydanticObjectId] = []
            for pt in post_tags:
                try:
                    p_oid = PydanticObjectId(pt.post_id)
                except (InvalidId, TypeError, ValueError):
                    continue
                ordered_ids.append(pt.post_id)
                post_oids.append(p_oid)

            if post_oids:
                posts = await Post.find(
                    {"_id": {"$in": post_oids}}, fetch_links=True
                ).to_list()
                visible_owners = await filter_visible_owner_ids(
                    viewer_id, {p.owner_id for p in posts}
                )
                posts_map = {
                    str(p.id): p for p in posts if p.owner_id in visible_owners
                }

                for pid in ordered_ids:
                    post = posts_map.get(pid)
                    if not post:
                        continue
                    if media_type and not (
                        post.media
                        and any(_media_matches_type(m, media_type) for m in post.media)
                    ):
                        continue
                    collected.append(post)
                    if len(collected) >= target_needed:
                        break

            if len(post_tags) < batch_size:
                break

        return collected[offset : offset + limit]

    async def get_suggested_users(
        self, current_user_id: str, limit: int = 3
    ) -> List[Dict[str, Any]]:
        follows_task = UserFollows.find({"follower_id": current_user_id}).to_list()
        blocked_task = get_blocked_user_ids(current_user_id)
        follows, blocked_ids = await asyncio.gather(follows_task, blocked_task)

        excluded_ids = {current_user_id}
        excluded_ids.update(f.following_id for f in follows)
        excluded_ids.update(blocked_ids)

        excluded_oids = []
        for uid in excluded_ids:
            try:
                excluded_oids.append(PydanticObjectId(uid))
            except (InvalidId, TypeError, ValueError):
                continue

        top_users = (
            await User.find({"_id": {"$nin": excluded_oids}})
            .sort("-followers_count")
            .limit(limit)
            .to_list()
        )
        return [
            {
                "id": str(u.id),
                "username": u.username,
                "full_name": f"{u.first_name} {u.last_name}".strip(),
                "avatar_url": u.avatar_url,
                "followers_count": u.followers_count,
            }
            for u in top_users
        ]

    async def get_explore_feed(
        self,
        current_user_id: str,
        limit: int = 20,
        offset: int = 0,
        media_type: Optional[str] = None,
    ) -> List[Post]:
        """Retrieve engaging public content from users the viewer does not follow and has not blocked."""
        excluded_user_ids = await get_excluded_owner_ids(
            current_user_id, exclude_following=True, exclude_self=True
        )
        match_query: Dict[str, Any] = {"owner_id": {"$nin": list(excluded_user_ids)}}

        if media_type:
            pipeline: List[Dict[str, Any]] = [
                {"$match": match_query},
                {
                    "$lookup": {
                        "from": "media",
                        "localField": "media.$id",
                        "foreignField": "_id",
                        "as": "media_docs",
                    }
                },
                {"$match": {"media_docs.file_type": media_type}},
                {"$sort": {"likes_count": -1, "comments_count": -1, "created_at": -1}},
                {"$skip": offset},
                {"$limit": limit},
                {"$project": {"_id": 1}},
            ]
            cursor = await Post.get_pymongo_collection().aggregate(pipeline)
            agg_docs = await cursor.to_list(length=limit)
            found_ids = [doc["_id"] for doc in agg_docs]
            if not found_ids:
                return []

            posts = await Post.find(
                {"_id": {"$in": found_ids}}, fetch_links=True
            ).to_list()
            visible_owners = await filter_visible_owner_ids(
                current_user_id, {p.owner_id for p in posts}
            )
            posts_map = {str(p.id): p for p in posts if p.owner_id in visible_owners}
            return [posts_map[str(oid)] for oid in found_ids if str(oid) in posts_map]

        posts = (
            await Post.find(match_query, fetch_links=True)
            .sort("-likes_count", "-comments_count", "-created_at")
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        if not posts:
            return []
        visible_owners = await filter_visible_owner_ids(
            current_user_id, {p.owner_id for p in posts}
        )
        return [p for p in posts if p.owner_id in visible_owners]

    async def get_global_videos_feed(
        self, current_user_id: str, limit: int = 20, offset: int = 0
    ) -> List[Post]:
        """Retrieve visible video posts deterministically with pagination."""
        excluded_owner_ids = await get_excluded_owner_ids(current_user_id)
        match_stage: Dict[str, Any] = {}
        if excluded_owner_ids:
            match_stage["owner_id"] = {"$nin": list(excluded_owner_ids)}

        pipeline: List[Dict[str, Any]] = [
            {"$match": match_stage},
            {
                "$lookup": {
                    "from": "media",
                    "localField": "media.$id",
                    "foreignField": "_id",
                    "as": "media_docs",
                }
            },
            {
                "$match": {
                    "$or": [
                        {"media_docs.file_type": "video"},
                        {"media_docs.view_link": {"$regex": "/video/upload/"}},
                    ]
                }
            },
            {"$sort": {"created_at": -1, "likes_count": -1}},
            {"$skip": offset},
            {"$limit": limit},
            {"$project": {"_id": 1}},
        ]

        cursor = await Post.get_pymongo_collection().aggregate(pipeline)
        result_docs = await cursor.to_list(length=limit)
        found_ids = [doc["_id"] for doc in result_docs]
        if not found_ids:
            return []

        posts = await Post.find(
            {"_id": {"$in": found_ids}}, fetch_links=True
        ).to_list()
        visible_owners = await filter_visible_owner_ids(
            current_user_id, {p.owner_id for p in posts}
        )
        posts_map = {str(p.id): p for p in posts if p.owner_id in visible_owners}
        return [posts_map[str(oid)] for oid in found_ids if str(oid) in posts_map]

    async def process_post_tags(self, post_id: str, tags: List[str]) -> None:
        normalized_tags = {
            tag.strip().lower().lstrip("#")
            for tag in tags
            if tag and tag.strip().lstrip("#")
        }
        for tag_name in normalized_tags:
            hashtag = await Hashtag.find_one({"name": tag_name})
            if not hashtag:
                new_hashtag = Hashtag(name=tag_name, post_count=0)
                try:
                    await new_hashtag.insert()
                    hashtag = new_hashtag
                except DuplicateKeyError:
                    hashtag = await Hashtag.find_one({"name": tag_name})
                    if not hashtag:
                        continue

            try:
                await PostTag(post_id=post_id, hashtag_id=str(hashtag.id)).insert()
            except DuplicateKeyError:
                continue

            await Hashtag.find_one(Hashtag.id == hashtag.id).update(
                {"$inc": {"post_count": 1}}
            )

    async def _fetch_radar_locations(
        self,
        query: str,
        limit: int,
        lat: Optional[float] = None,
        lng: Optional[float] = None,
    ) -> List[Dict[str, Any]]:
        if not settings.RADAR_SECRET_KEY:
            logger.debug("RADAR_SECRET_KEY is not configured; skipping external location search")
            return []

        client = _get_http_client()
        headers = {"Authorization": f"{settings.RADAR_SECRET_KEY}"}

        autocomplete_url = "https://api.radar.io/v1/search/autocomplete"
        ac_params: Dict[str, Any] = {
            "query": query,
            "limit": limit,
            "layers": "place,address",
        }
        if lat is not None and lng is not None:
            ac_params["near"] = f"{lat},{lng}"

        places_url = "https://api.radar.io/v1/search/places"
        places_params: Dict[str, Any] = {
            "query": query,
            "limit": limit,
            "categories": "shopping-retail,food-beverage,entertainment-nightlife,travel-transportation",
            "radius": 10000,
        }
        if lat is not None and lng is not None:
            places_params["near"] = f"{lat},{lng}"
        else:
            places_params["near"] = "6.5244,3.3792"

        responses = await asyncio.gather(
            client.get(autocomplete_url, params=ac_params, headers=headers),
            client.get(places_url, params=places_params, headers=headers),
            return_exceptions=True,
        )

        merged_results: List[Dict[str, Any]] = []
        seen_ids = set()

        def parse_place(item: Dict[str, Any], is_autocomplete: bool = False) -> Optional[Dict[str, Any]]:
            pid = item.get("placeId") or item.get("_id") or item.get("id")
            if not pid or pid in seen_ids:
                return None

            name = item.get("placeLabel") or item.get("name") or item.get("addressLabel")
            if is_autocomplete:
                raw_addr = item.get("formattedAddress", "")
            else:
                loc = item.get("location", {})
                raw_addr = loc.get("address") or item.get("formattedAddress") or ""
                if not raw_addr:
                    raw_addr = ", ".join(
                        filter(
                            None,
                            [loc.get("address"), item.get("city"), item.get("state"), item.get("country")],
                        )
                    )

            if not raw_addr or "undefined" in raw_addr.lower():
                raw_addr = name

            if is_autocomplete:
                c_lat = item.get("latitude")
                c_lng = item.get("longitude")
            else:
                geo = item.get("location", {}).get("coordinates", [])
                c_lng = geo[0] if len(geo) > 1 else None
                c_lat = geo[1] if len(geo) > 1 else None

            if c_lat is None or c_lng is None:
                return None

            seen_ids.add(pid)
            return {
                "provider_id": pid,
                "name": name,
                "full_address": raw_addr,
                "coordinates": {"lat": c_lat, "lng": c_lng},
            }

        if isinstance(responses[1], httpx.Response) and responses[1].status_code == 200:
            p_data = responses[1].json()
            for p in p_data.get("places", []):
                parsed = parse_place(p, is_autocomplete=False)
                if parsed:
                    merged_results.append(parsed)
        elif isinstance(responses[1], Exception):
            logger.warning("Radar places search failed: %s", type(responses[1]).__name__)

        if isinstance(responses[0], httpx.Response) and responses[0].status_code == 200:
            a_data = responses[0].json()
            for a in a_data.get("addresses", []):
                parsed = parse_place(a, is_autocomplete=True)
                if parsed:
                    merged_results.append(parsed)
        elif isinstance(responses[0], Exception):
            logger.warning("Radar autocomplete search failed: %s", type(responses[0]).__name__)

        return merged_results

    async def _fetch_radar_reverse(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
        if not settings.RADAR_SECRET_KEY:
            logger.debug("RADAR_SECRET_KEY is not configured; skipping reverse geocode")
            return None

        url = "https://api.radar.io/v1/geocode/reverse"
        headers = {"Authorization": f"{settings.RADAR_SECRET_KEY}"}
        params = {"coordinates": f"{lat},{lng}"}

        try:
            client = _get_http_client()
            response = await client.get(url, params=params, headers=headers)
            if response.status_code == 200:
                data = response.json()
                if data.get("addresses"):
                    addr = data["addresses"][0]
                    name = (
                        addr.get("placeLabel")
                        or addr.get("addressLabel")
                        or addr.get("formattedAddress")
                    )
                    return {
                        "name": name,
                        "address": addr.get("formattedAddress"),
                        "city": addr.get("city"),
                        "state": addr.get("state"),
                        "country": addr.get("country"),
                    }
        except Exception as exc:
            logger.warning("Radar reverse geocode failed: %s", type(exc).__name__)
        return None

    async def create_custom_location(
        self,
        name: str,
        address: Optional[str],
        city: Optional[str],
        state: Optional[str],
        country: Optional[str],
        lat: Optional[float] = None,
        lng: Optional[float] = None,
        owner_id: Optional[str] = None,
    ) -> Location:
        parts = [city, state, country]
        full_address = address or ", ".join(p for p in parts if p)
        pid = f"user:{PydanticObjectId()}"
        loc_data = {
            "name": name.strip(),
            "location": {
                "type": "Point",
                "coordinates": [
                    lng if lng is not None else 0.0,
                    lat if lat is not None else 0.0,
                ],
            },
            "provider_id": pid,
            "provider": "user",
            "address": full_address or None,
            "owner_id": owner_id,
        }
        new_loc = Location(**loc_data)
        await new_loc.save()
        return new_loc

    async def get_posts_by_location(
        self,
        location_id: str,
        viewer_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> List[Post]:
        oid = parse_object_id(location_id, "location_id")
        location = await Location.get(oid)
        if not location:
            return []

        excluded_owners = await get_excluded_owner_ids(viewer_id)
        query: Dict[str, Any] = {"location.$id": oid}
        if excluded_owners:
            query["owner_id"] = {"$nin": list(excluded_owners)}

        posts = (
            await Post.find(query, fetch_links=True)
            .sort(-Post.created_at)
            .skip(offset)
            .limit(limit)
            .to_list()
        )
        if not posts:
            return []
        visible_owners = await filter_visible_owner_ids(
            viewer_id, {p.owner_id for p in posts}
        )
        return [p for p in posts if p.owner_id in visible_owners]