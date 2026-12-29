import asyncio
import os
import uuid
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.core.auth.dependencies import get_current_user
from app.core.auth.rate_limit import rate_limit
from app.core.config import settings
from app.core.db.models import User
from app.core.errors import FileSizeLimitException, UnauthorizedActionException
from app.core.media.service import (
    MIME_TO_EXT,
    MediaService,
    validate_image_bytes,
    validate_video_file,
)
from app.posts.hydrator import hydrate_post, hydrate_posts, serialize_media_dict
from app.posts.models import Media
from app.posts.schemas import (
    CreatePostRequest,
    ImageUploadResponse,
    PostResponse,
    VideoUploadResponse,
)
from app.posts.services import PostService

router = APIRouter(prefix="/posts", tags=["posts"])

_CHUNK_SIZE = 1024 * 1024  # 1MB streaming read chunk
_TEMP_UPLOADS_DIR = ".temp_uploads"


async def _read_upload_with_limit(file: UploadFile, max_bytes: int) -> bytes:
    buffer = bytearray()
    while True:
        chunk = await file.read(_CHUNK_SIZE)
        if not chunk:
            break
        if len(buffer) + len(chunk) > max_bytes:
            raise FileSizeLimitException("File too large (max 30MB)")
        buffer.extend(chunk)
    return bytes(buffer)


@router.post(
    "/upload/image",
    status_code=status.HTTP_201_CREATED,
    response_model=ImageUploadResponse,
    dependencies=[Depends(rate_limit("upload", 20, 3600))],
)
async def upload_image_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload and validate an image file with streaming 30MB cap and magic-byte checks."""
    max_bytes = settings.MAX_UPLOAD_SIZE_BYTES
    if file.size and file.size > max_bytes:
        raise FileSizeLimitException("File too large (max 30MB)")

    file_bytes = await _read_upload_with_limit(file, max_bytes)
    canonical_mime = validate_image_bytes(file_bytes, file.content_type)
    safe_filename = f"{uuid.uuid4()}{MIME_TO_EXT.get(canonical_mime, '')}"

    media_service = MediaService()
    return await media_service.upload_image(
        owner_id=str(current_user.id),
        file_content=file_bytes,
        filename=safe_filename,
        content_type=canonical_mime,
    )


@router.post(
    "/upload/video",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=VideoUploadResponse,
    dependencies=[Depends(rate_limit("upload", 20, 3600))],
)
async def upload_video_endpoint(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Stream-write and validate a video upload, then queue background Cloudinary processing."""
    max_bytes = settings.MAX_UPLOAD_SIZE_BYTES
    if file.size and file.size > max_bytes:
        raise FileSizeLimitException("File too large (max 30MB)")

    await asyncio.to_thread(os.makedirs, _TEMP_UPLOADS_DIR, exist_ok=True)
    declared_mime = (file.content_type or "").split(";", 1)[0].strip().lower()
    initial_ext = MIME_TO_EXT.get(declared_mime, ".bin")
    file_path = os.path.join(_TEMP_UPLOADS_DIR, f"{uuid.uuid4()}{initial_ext}")

    file_handle = None
    try:
        file_handle = await asyncio.to_thread(open, file_path, "wb")
        total_bytes = 0
        while True:
            chunk = await file.read(_CHUNK_SIZE)
            if not chunk:
                break
            total_bytes += len(chunk)
            if total_bytes > max_bytes:
                raise FileSizeLimitException("File too large (max 30MB)")
            await asyncio.to_thread(file_handle.write, chunk)
        await asyncio.to_thread(file_handle.close)
        file_handle = None

        canonical_mime = await asyncio.to_thread(
            validate_video_file, file_path, file.content_type, max_bytes
        )
        safe_ext = MIME_TO_EXT.get(canonical_mime, ".mp4")
        safe_filename = f"{uuid.uuid4()}{safe_ext}"

        media_service = MediaService()
        return await media_service.process_video_background(
            file_path=file_path,
            owner_id=str(current_user.id),
            filename=safe_filename,
            content_type=canonical_mime,
        )
    except Exception:
        if file_handle is not None:
            try:
                await asyncio.to_thread(file_handle.close)
            except OSError:
                pass
        if os.path.exists(file_path):
            try:
                await asyncio.to_thread(os.remove, file_path)
            except OSError:
                pass
        raise


@router.post("/", status_code=status.HTTP_201_CREATED, response_model=PostResponse)
async def create_post_endpoint(
    req: CreatePostRequest,
    current_user: User = Depends(get_current_user),
) -> PostResponse:
    """Create a new post after validating media ownership and optional location."""
    post_service = PostService()
    new_post = await post_service.create_post(user_id=str(current_user.id), req=req)
    return await hydrate_post(new_post, viewer_id=str(current_user.id))


@router.get("/medialist", response_model=List[Dict[str, Any]])
async def get_medialist(
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Admin-only paginated listing of media documents."""
    if getattr(current_user, "role", "user") != "admin":
        raise UnauthorizedActionException("Admin access required")
    media_list = (
        await Media.find_all()
        .sort("-created_at")
        .skip(offset)
        .limit(limit)
        .to_list()
    )
    results = []
    for item in media_list:
        serialized = serialize_media_dict(item)
        if serialized is not None:
            results.append(serialized)
    return results


@router.get("/media/user/{user_id}", response_model=List[Dict[str, Any]])
async def get_user_media(
    user_id: str,
    limit: int = Query(50, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get a user's post-attached media items respecting privacy and block controls."""
    post_service = PostService()
    return await post_service.get_user_media(
        user_id=user_id,
        viewer_id=str(current_user.id),
        limit=limit,
        offset=offset,
    )


@router.get("/", response_model=List[PostResponse])
async def get_posts(
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get visible posts paginated chronologically."""
    viewer_id = str(current_user.id)
    post_service = PostService()
    posts = await post_service.get_all_posts(
        viewer_id=viewer_id, limit=limit, offset=offset
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get("/user/{user_id}", response_model=List[PostResponse])
async def get_user_posts(
    user_id: str,
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get a specific user's posts respecting privacy and block controls."""
    viewer_id = str(current_user.id)
    post_service = PostService()
    posts = await post_service.get_user_posts(
        user_id=user_id, viewer_id=viewer_id, limit=limit, offset=offset
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get("/user/{user_id}/likes", response_model=List[PostResponse])
async def get_user_liked_posts(
    user_id: str,
    limit: int = Query(10, ge=1, le=50),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
):
    """Get posts liked by a specific user, filtered to posts visible to the viewer."""
    viewer_id = str(current_user.id)
    post_service = PostService()
    posts = await post_service.get_liked_posts(
        user_id=user_id, viewer_id=viewer_id, limit=limit, offset=offset
    )
    return await hydrate_posts(posts, viewer_id=viewer_id, max_depth=1)


@router.get("/{post_id}", response_model=PostResponse)
async def get_post(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Retrieve a single post respecting privacy and block controls."""
    viewer_id = str(current_user.id)
    post_service = PostService()
    post = await post_service.get_post(post_id, viewer_id=viewer_id)
    return await hydrate_post(post, viewer_id=viewer_id, max_depth=1)


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(
    post_id: str,
    current_user: User = Depends(get_current_user),
):
    """Delete a post and cascade related records and orphaned media."""
    post_service = PostService()
    await post_service.delete_post(post_id, str(current_user.id))


@router.put("/{post_id}", response_model=PostResponse)
async def update_post(
    post_id: str,
    req: CreatePostRequest,
    current_user: User = Depends(get_current_user),
):
    """Update a post's caption, media, tags, and location."""
    viewer_id = str(current_user.id)
    post_service = PostService()
    updated_post = await post_service.update_post(post_id, viewer_id, req)
    return await hydrate_post(updated_post, viewer_id=viewer_id, max_depth=1)
