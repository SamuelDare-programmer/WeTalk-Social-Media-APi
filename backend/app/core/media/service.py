import asyncio
import logging
import os
import uuid
from typing import Optional

import cloudinary.api
import cloudinary.uploader
from cloudinary.exceptions import NotFound

from app.core.config import configure_cloudinary, settings
from app.core.errors import FileSizeLimitException, MediaValidationException
from app.core.services.celery_worker import upload_video_task
from app.posts.models import Media, MediaStatus, MediaType

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
ALLOWED_VIDEO_MIMES = {"video/mp4", "video/quicktime", "video/webm"}
MIME_TO_EXT = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
}
_ACTIVE_TEXT_SIGNATURES = (b"<svg", b"<?xml", b"<!doctype", b"<html", b"<script")
_ISO_BMFF_BRANDS = {b"ftyp", b"moov", b"mdat", b"wide"}


def _normalize_mime(content_type: Optional[str]) -> str:
    if not content_type:
        return ""
    mime = content_type.split(";", 1)[0].strip().lower()
    if mime == "image/jpg":
        return "image/jpeg"
    return mime


def _sanitize_filename(filename: Optional[str], canonical_mime: str) -> str:
    ext = MIME_TO_EXT.get(canonical_mime, "")
    if not filename:
        return f"{uuid.uuid4()}{ext}"
    base = os.path.basename(filename).replace("\x00", "").strip()
    if not base or base in {".", ".."}:
        return f"{uuid.uuid4()}{ext}"
    return base[:120]


def validate_image_bytes(data: bytes, content_type: Optional[str] = None) -> str:
    """Validate image magic bytes and MIME allowlist; reject SVG/HTML and spoofed files."""
    if not data:
        raise MediaValidationException("Uploaded image file is empty")
    if len(data) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise FileSizeLimitException("File too large (max 30MB)")

    declared = _normalize_mime(content_type)
    if declared in {"image/svg+xml", "text/html", "application/xhtml+xml"}:
        raise MediaValidationException("SVG and HTML uploads are not allowed")

    head = data[:512].lstrip().lower()
    if any(head.startswith(sig) for sig in _ACTIVE_TEXT_SIGNATURES):
        raise MediaValidationException("Active markup uploads (SVG/HTML/XML) are not allowed")

    detected: Optional[str] = None
    if data.startswith(b"\xff\xd8\xff"):
        detected = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected = "image/png"
    elif data.startswith((b"GIF87a", b"GIF89a")):
        detected = "image/gif"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        detected = "image/webp"

    if not detected:
        raise MediaValidationException("Unsupported image format. Allowed: JPEG, PNG, WEBP, GIF.")
    if declared and declared not in ALLOWED_IMAGE_MIMES:
        raise MediaValidationException("Unsupported image MIME type. Allowed: JPEG, PNG, WEBP, GIF.")
    return detected


def validate_video_file(
    file_path: str,
    content_type: Optional[str] = None,
    max_bytes: Optional[int] = None,
) -> str:
    """Validate video file size and container magic bytes."""
    cap = max_bytes if max_bytes is not None else settings.MAX_UPLOAD_SIZE_BYTES
    if not os.path.isfile(file_path):
        raise MediaValidationException("Uploaded video file not found")

    file_size = os.path.getsize(file_path)
    if file_size == 0:
        raise MediaValidationException("Uploaded video file is empty")
    if file_size > cap:
        raise FileSizeLimitException("File too large (max 30MB)")

    declared = _normalize_mime(content_type)
    if declared and declared not in ALLOWED_VIDEO_MIMES:
        raise MediaValidationException("Unsupported video MIME type. Allowed: MP4, MOV, WEBM.")

    with open(file_path, "rb") as fh:
        header = fh.read(64)

    head = header.lstrip().lower()
    if any(head.startswith(sig) for sig in _ACTIVE_TEXT_SIGNATURES):
        raise MediaValidationException("Active markup uploads are not allowed")

    detected: Optional[str] = None
    if header.startswith(b"\x1a\x45\xdf\xa3"):
        detected = "video/webm"
    elif len(header) >= 12 and header[4:8] in _ISO_BMFF_BRANDS:
        brand = header[8:12]
        detected = "video/quicktime" if brand == b"qt  " else "video/mp4"

    if not detected:
        raise MediaValidationException("Unsupported video format. Allowed: MP4, MOV, WEBM.")
    return detected


class MediaService:
    async def upload_image(
        self,
        owner_id: str,
        file_content: bytes,
        filename: Optional[str],
        content_type: Optional[str],
        public_id: Optional[str] = None,
    ) -> dict:
        """Validate and upload an image to Cloudinary and persist its Media document."""
        canonical_mime = validate_image_bytes(file_content, content_type)
        safe_filename = _sanitize_filename(filename, canonical_mime)
        asset_public_id = str(uuid.uuid4())

        try:
            def run_upload():
                configure_cloudinary()
                return cloudinary.uploader.upload(
                    file_content,
                    public_id=asset_public_id,
                    resource_type="image",
                    folder="app_uploads",
                )

            result = await asyncio.to_thread(run_upload)
            secure_url = result.get("secure_url")
            if not secure_url:
                raise RuntimeError("Cloudinary returned empty secure_url")

            new_media = Media(
                owner_id=str(owner_id),
                status=MediaStatus.ACTIVE,
                public_id=result.get("public_id") or asset_public_id,
                view_link=secure_url,
                media_type=canonical_mime,
                filename=safe_filename,
                file_type=MediaType.IMAGE,
            )
            await new_media.save()

            return {
                "message": "Image uploaded successfully",
                "media_id": str(new_media.id),
                "public_id": new_media.public_id,
                "view_link": new_media.view_link,
            }
        except (MediaValidationException, FileSizeLimitException):
            raise
        except Exception as exc:
            logger.exception("Error uploading image for owner_id=%s: %s", owner_id, type(exc).__name__)
            raise RuntimeError("Failed to upload image") from exc

    async def process_video_background(
        self,
        file_path: str,
        owner_id: str,
        filename: Optional[str],
        content_type: Optional[str],
    ) -> dict:
        """Validate video file, create a PENDING Media record, and queue Celery upload."""
        try:
            canonical_mime = validate_video_file(file_path, content_type)
        except (MediaValidationException, FileSizeLimitException):
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                except OSError:
                    pass
            raise

        safe_filename = _sanitize_filename(filename, canonical_mime)
        try:
            new_media = Media(
                owner_id=str(owner_id),
                status=MediaStatus.PENDING,
                public_id=str(uuid.uuid4()),
                view_link="",
                media_type=canonical_mime,
                filename=safe_filename,
                file_type=MediaType.VIDEO,
            )
            await new_media.save()

            abs_path = os.path.abspath(file_path)
            task = upload_video_task.delay(media_id=str(new_media.id), file_path=abs_path)
            logger.info("Queued video upload media_id=%s task_id=%s", new_media.id, task.id)

            return {
                "message": "Video processing has been queued.",
                "media_id": str(new_media.id),
            }
        except Exception as exc:
            logger.exception("Error queuing video processing for owner_id=%s: %s", owner_id, type(exc).__name__)
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                except OSError:
                    pass
            raise RuntimeError("Failed to queue video processing") from exc

    @staticmethod
    async def delete_asset(public_id: str, resource_type: str = "image") -> bool:
        """Delete an asset from Cloudinary asynchronously; returns False on error without raising."""
        if not public_id:
            return False
        try:
            def _destroy():
                configure_cloudinary()
                return cloudinary.uploader.destroy(public_id, resource_type=resource_type)

            result = await asyncio.to_thread(_destroy)
            ok = isinstance(result, dict) and result.get("result") in {"ok", "not found"}
            if not ok:
                logger.warning("Cloudinary destroy returned unexpected result for public_id=%s", public_id)
            return ok
        except Exception as exc:
            logger.warning("Cloudinary delete failed for public_id=%s: %s", public_id, type(exc).__name__)
            return False

    @staticmethod
    def verify_asset_exists(public_id: str, resource_type: str = "image"):
        """Verify if an asset exists in Cloudinary."""
        try:
            configure_cloudinary()
            return cloudinary.api.resource(public_id, resource_type=resource_type)
        except NotFound:
            return None
        except Exception as exc:
            logger.warning("Cloudinary API error for public_id=%s: %s", public_id, type(exc).__name__)
            raise

    async def get_all_media(self):
        return await Media.find_all().to_list()

    async def get_user_media(self, user_id: str):
        from app.posts.models import Post

        posts = await Post.find(Post.owner_id == user_id, fetch_links=True).sort("-created_at").to_list()
        media_list = []
        seen = set()
        for post in posts:
            if post.media:
                for m in post.media:
                    if m.id not in seen:
                        media_list.append(m)
                        seen.add(m.id)
        return media_list