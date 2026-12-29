import os
import re
import uuid
from types import SimpleNamespace
from typing import Any, Awaitable, Callable, Dict, List
from unittest.mock import MagicMock

import httpx
import pytest
import pytest_asyncio


def _configure_test_env() -> None:
    defaults = {
        "ENVIRONMENT": "test",
        "MONGODB_URL": "mongodb://127.0.0.1:27017",
        "DB_NAME": "aura_test_suite",
        "MONGODB_TLS": "false",
        "REDIS_HOST": "127.0.0.1",
        "REDIS_PORT": "6379",
        "REDIS_DB": "15",
        "REDIS_TLS": "false",
        "SECRET_KEY": "test-secret-key-at-least-32-characters-long-for-pytest",
        "URL_SAFE_SERIALIZER_SALT": "test-serializer-salt-32-chars-minimum",
        "FRONTEND_DOMAIN_NAME": "http://localhost:3000",
        "DOMAIN_NAME": "http://localhost:8000",
        "CORS_ALLOWED_ORIGINS": "http://localhost:3000",
        "MAIL_SERVER": "localhost",
        "MAIL_PORT": "1025",
        "MAIL_FROM": "noreply@example.com",
        "CLOUDINARY_CLOUD_NAME": "test",
        "CLOUDINARY_API_KEY": "test",
        "CLOUDINARY_API_SECRET": "test",
    }
    for key, value in defaults.items():
        os.environ.setdefault(key, value)


_configure_test_env()

# Minimal valid 1x1 transparent PNG
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
    b"\x00\x00\x00\rIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)

_PASSWORD_HASH_CACHE: Dict[str, str] = {}


def extract_token_from_url(url: str, marker: str) -> str:
    match = re.search(rf"{re.escape(marker)}([^/?#]+)", url)
    assert match is not None, f"Could not extract token after {marker!r} from {url!r}"
    return match.group(1)


async def _clear_database_and_redis(mongo_client: Any) -> None:
    from app.core.auth.rate_limit import _MEMORY_WINDOWS
    from app.core.config import settings
    from app.core.services.redis import get_redis_client

    _MEMORY_WINDOWS.clear()

    db = mongo_client[settings.DB_NAME]
    collection_names = await db.list_collection_names()
    for name in collection_names:
        if name.startswith("system."):
            continue
        await db[name].delete_many({})

    redis_client = get_redis_client()
    await redis_client.flushdb()


@pytest_asyncio.fixture(scope="session")
async def app_instance():
    from app import app

    async with app.router.lifespan_context(app):
        yield app, app.state.mongo_client


@pytest_asyncio.fixture(scope="session")
async def client(app_instance):
    app, _ = app_instance
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client


@pytest_asyncio.fixture(autouse=True)
async def clean_state(app_instance):
    _, session_mongo_client = app_instance
    await _clear_database_and_redis(session_mongo_client)
    yield
    await _clear_database_and_redis(session_mongo_client)


@pytest.fixture(autouse=True)
def mock_external_services(monkeypatch):
    import cloudinary.uploader
    from app.core.services import celery_worker

    send_email_mock = MagicMock(return_value=SimpleNamespace(id="email-task-id"))
    upload_video_mock = MagicMock(return_value=SimpleNamespace(id="video-task-id"))
    uploaded_assets: List[Dict[str, Any]] = []
    destroyed_assets: List[Dict[str, Any]] = []

    def fake_upload(file_content: Any, **kwargs: Any) -> Dict[str, Any]:
        public_id = kwargs.get("public_id") or f"aura_test/{uuid.uuid4().hex}"
        folder = kwargs.get("folder")
        full_public_id = f"{folder}/{public_id}" if folder and not str(public_id).startswith(f"{folder}/") else str(public_id)
        secure_url = f"https://res.cloudinary.com/test/image/upload/{full_public_id}.png"
        record = {"public_id": full_public_id, "secure_url": secure_url, "kwargs": kwargs}
        uploaded_assets.append(record)
        return {"public_id": full_public_id, "secure_url": secure_url}

    def fake_destroy(public_id: str, **kwargs: Any) -> Dict[str, str]:
        destroyed_assets.append({"public_id": public_id, "kwargs": kwargs})
        return {"result": "ok"}

    monkeypatch.setattr(celery_worker.send_email, "delay", send_email_mock)
    monkeypatch.setattr(celery_worker.upload_video_task, "delay", upload_video_mock)
    monkeypatch.setattr(cloudinary.uploader, "upload", fake_upload)
    monkeypatch.setattr(cloudinary.uploader, "destroy", fake_destroy)

    return {
        "send_email": send_email_mock,
        "upload_video": upload_video_mock,
        "cloudinary_upload": fake_upload,
        "cloudinary_destroy": fake_destroy,
        "uploaded_assets": uploaded_assets,
        "destroyed_assets": destroyed_assets,
    }


@pytest.fixture
def create_user(app_instance) -> Callable[..., Awaitable[Dict[str, Any]]]:
    async def _create_user(
        username: str | None = None,
        email: str | None = None,
        password: str = "StrongPassword123!",
        first_name: str = "Test",
        last_name: str = "User",
        is_private: bool = False,
        is_verified: bool = True,
        role: str = "user",
    ) -> Dict[str, Any]:
        from app.core.auth.service import UserService
        from app.core.auth.utils import hash_password
        from app.core.db.models import User

        suffix = uuid.uuid4().hex[:8]
        final_username = (username or f"user_{suffix}").lower()
        final_email = (email or f"{final_username}@example.com").lower()

        pw_hash = _PASSWORD_HASH_CACHE.get(password)
        if pw_hash is None:
            pw_hash = hash_password(password)
            _PASSWORD_HASH_CACHE[password] = pw_hash

        user = User(
            username=final_username,
            email=final_email,
            password_hash=pw_hash,
            first_name=first_name,
            last_name=last_name,
            is_private=is_private,
            is_verified=is_verified,
            role=role,
        )
        await user.create()

        tokens = UserService()._issue_token_pair(user)
        return {
            "user": user,
            "id": str(user.id),
            "username": user.username,
            "email": str(user.email),
            "password": password,
            "access_token": tokens["access_token"],
            "refresh_token": tokens["refresh_token"],
            "headers": {"Authorization": f"Bearer {tokens['access_token']}"},
        }

    return _create_user


@pytest.fixture
def upload_test_image(client) -> Callable[[Dict[str, str], str], Awaitable[Dict[str, Any]]]:
    async def _upload(headers: Dict[str, str], filename: str = "sample.png") -> Dict[str, Any]:
        resp = await client.post(
            "/api/v1/posts/upload/image",
            headers=headers,
            files={"file": (filename, VALID_PNG_BYTES, "image/png")},
        )
        assert resp.status_code == 201, resp.text
        return resp.json()

    return _upload
