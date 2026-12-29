import asyncio
import logging
import os
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

import cloudinary.uploader
from app.core.config import configure_cloudinary, settings
from app.core.db.registry import create_mongo_client, get_document_models
from app.posts.models import Media, MediaStatus, MediaType
from app.stories.models import Story, StoryView
from app.stories.reactions_models import StoryReaction
from asgiref.sync import async_to_sync
from beanie import Link, PydanticObjectId, init_beanie
from celery import Celery
from pydantic import EmailStr

from .mail import create_message, mail

logger = logging.getLogger(__name__)

c_app = Celery("aura_api")
c_app.config_from_object("app.core.config")

_TEMP_UPLOADS_DIR = ".temp_uploads"


async def _update_media_status(
    media_id: str,
    public_id: str,
    view_link: str,
    thumbnail_url: Optional[str] = None,
    status: MediaStatus = MediaStatus.ACTIVE,
) -> None:
    """Update Media document fields from a sync Celery task using atomic $set."""
    client = create_mongo_client()
    try:
        await init_beanie(
            database=client[settings.DB_NAME],
            document_models=get_document_models(),
        )
        oid = PydanticObjectId(media_id)
        update_fields = {
            "public_id": public_id,
            "view_link": view_link,
            "status": status,
        }
        if thumbnail_url is not None:
            update_fields["thumbnail_url"] = thumbnail_url
        await Media.find_one(Media.id == oid).update({"$set": update_fields})
    finally:
        await client.close()


async def _mark_media_failed(media_id: str) -> None:
    """Mark a Media record as FAILED."""
    client = create_mongo_client()
    try:
        await init_beanie(
            database=client[settings.DB_NAME],
            document_models=get_document_models(),
        )
        oid = PydanticObjectId(media_id)
        await Media.find_one(Media.id == oid).update({"$set": {"status": MediaStatus.FAILED}})
    except Exception as exc:
        logger.error("Failed to mark media_id=%s as FAILED: %s", media_id, type(exc).__name__)
    finally:
        await client.close()


@c_app.task(bind=True, acks_late=True, max_retries=3, default_retry_delay=30)
def send_email(
    self,
    recipients: List[EmailStr],
    subject: str,
    template_body: dict,
    template_name: str,
) -> None:
    try:
        message = create_message(recipients, template_body, subject)
        async_to_sync(mail.send_message)(message, template_name=template_name)
        logger.info("Email sent template=%s recipient_count=%d", template_name, len(recipients))
    except Exception as exc:
        logger.warning(
            "Email send failed template=%s attempt=%d/%d error=%s",
            template_name,
            self.request.retries + 1,
            self.max_retries + 1,
            type(exc).__name__,
        )
        raise self.retry(exc=exc)


@c_app.task(bind=True, acks_late=True, max_retries=3, default_retry_delay=30)
def upload_video_task(self, media_id: str, file_path: str) -> None:
    """Celery task to upload a validated video file from .temp_uploads to Cloudinary."""
    temp_root = Path(_TEMP_UPLOADS_DIR).resolve()
    target_path = Path(file_path).resolve()

    if not target_path.is_relative_to(temp_root):
        logger.error(
            "Rejected video upload path outside temp dir for media_id=%s", media_id
        )
        async_to_sync(_mark_media_failed)(media_id)
        return

    if not target_path.exists() or not target_path.is_file():
        logger.error("Video upload file missing for media_id=%s", media_id)
        async_to_sync(_mark_media_failed)(media_id)
        return

    should_cleanup_file = True
    try:
        logger.info("Starting background video upload for media_id=%s", media_id)
        configure_cloudinary()
        result = cloudinary.uploader.upload_large(
            str(target_path),
            public_id=str(uuid.uuid4()),
            resource_type="video",
            folder="app_videos",
            chunk_size=6000000,
        )

        video_url = result.get("secure_url")
        if not video_url:
            raise ValueError("Cloudinary returned empty secure_url")

        thumbnail_url = video_url.rsplit(".", 1)[0] + ".jpg"
        async_to_sync(_update_media_status)(
            media_id=media_id,
            public_id=result.get("public_id") or "",
            view_link=video_url,
            thumbnail_url=thumbnail_url,
            status=MediaStatus.ACTIVE,
        )
        logger.info("Background video upload complete for media_id=%s", media_id)
    except Exception as exc:
        logger.warning(
            "Video upload failed media_id=%s attempt=%d/%d error=%s",
            media_id,
            self.request.retries + 1,
            self.max_retries + 1,
            type(exc).__name__,
        )
        if self.request.retries < self.max_retries:
            should_cleanup_file = False
            raise self.retry(exc=exc)
        async_to_sync(_mark_media_failed)(media_id)
    finally:
        if should_cleanup_file and target_path.exists():
            try:
                os.remove(target_path)
            except OSError as exc:
                logger.warning("Failed to remove temp file for media_id=%s: %s", media_id, type(exc).__name__)


@c_app.task(acks_late=True)
def cleanup_temp_files() -> int:
    """Periodic hourly task to clean up temporary files older than 1 hour (> task_time_limit=1800s)."""
    temp_root = Path(_TEMP_UPLOADS_DIR).resolve()
    expiry_time = 3600  # 1 hour

    if not temp_root.exists():
        return 0

    current_time = time.time()
    count = 0

    for entry in os.listdir(temp_root):
        candidate = (temp_root / entry).resolve()
        if not candidate.is_relative_to(temp_root):
            continue
        try:
            if candidate.is_file():
                file_age = current_time - os.path.getmtime(candidate)
                if file_age > expiry_time:
                    os.remove(candidate)
                    count += 1
        except OSError as exc:
            logger.warning("Error deleting stale temp file %s: %s", entry, type(exc).__name__)

    if count:
        logger.info("Cleaned up %d stale temporary upload file(s)", count)
    return count


@c_app.task(acks_late=True)
def cleanup_expired_stories() -> int:
    """Delete expired stories, their views/reactions, and associated Cloudinary/Media records."""
    return async_to_sync(_cleanup_expired_stories_async)()


async def _cleanup_expired_stories_async() -> int:
    client = create_mongo_client()
    deleted_count = 0
    try:
        await init_beanie(
            database=client[settings.DB_NAME],
            document_models=get_document_models(),
        )

        now = datetime.now(timezone.utc)
        expired_stories = await Story.find(Story.expires_at <= now).to_list()
        if not expired_stories:
            return 0

        logger.info("Found %d expired stories to clean up", len(expired_stories))
        configure_cloudinary()

        for story in expired_stories:
            story_id = str(story.id)
            await StoryView.find(StoryView.story_id == story_id).delete()
            await StoryReaction.find(StoryReaction.story_id == story_id).delete()

            media = await story.media.fetch() if isinstance(story.media, Link) else story.media
            if media:
                if getattr(media, "public_id", None):
                    resource_type = "video" if media.file_type == MediaType.VIDEO else "image"
                    try:
                        await asyncio.to_thread(
                            cloudinary.uploader.destroy,
                            media.public_id,
                            resource_type=resource_type,
                        )
                        logger.info("Deleted Cloudinary asset public_id=%s", media.public_id)
                    except Exception as exc:
                        logger.warning(
                            "Cloudinary delete failed for public_id=%s: %s",
                            media.public_id,
                            type(exc).__name__,
                        )
                await media.delete()

            await story.delete()
            deleted_count += 1

        logger.info("Expired story cleanup complete deleted=%d", deleted_count)
        return deleted_count
    finally:
        await client.close()