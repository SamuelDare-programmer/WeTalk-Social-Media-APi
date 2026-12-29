import logging
import os
from contextlib import asynccontextmanager

from beanie import init_beanie
from fastapi import FastAPI, status
from fastapi.responses import JSONResponse

from app.core.auth.routes import router as auth_router
from app.core.config import configure_cloudinary, settings
from app.core.db.registry import create_mongo_client, get_document_models
from app.core.errors import register_exceptions
from app.core.middleware import register_middleware
from app.core.services.redis import ping_redis
from app.discovery.routes import router as discovery_router
from app.engagement.routes import router as engagement_router
from app.feed.routes import router as feed_router
from app.following.routes import router as following_router
from app.messenger.routes import router as messenger_router
from app.notification.routes import router as notifications_router
from app.posts.routes import router as posts_router
from app.stories.routes import router as stories_router

logger = logging.getLogger(__name__)
version = "v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    os.makedirs(".temp_uploads", exist_ok=True)
    configure_cloudinary()
    logger.info("Cloudinary configured")

    client = create_mongo_client()
    app.state.mongo_client = client
    await init_beanie(
        database=client[settings.DB_NAME],
        document_models=get_document_models(),
    )
    logger.info("MongoDB connected and Beanie initialized")
    try:
        yield
    finally:
        await client.close()
        app.state.mongo_client = None
        logger.info("MongoDB connection closed")


_is_prod = settings.ENVIRONMENT == "production"

app = FastAPI(
    title="Aura API",
    description="Aura social media API for posting, engagement, user connections, and content discovery.",
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    openapi_url=None if _is_prod else "/openapi.json",
    lifespan=lifespan,
)

register_exceptions(app)
register_middleware(app)


@app.get("/live")
async def liveness_check():
    return {"status": "ok"}


@app.get("/ready")
async def readiness_check():
    mongo_ok = False
    mongo_client = getattr(app.state, "mongo_client", None)
    if mongo_client is not None:
        try:
            await mongo_client.admin.command("ping")
            mongo_ok = True
        except Exception as exc:
            logger.warning("Readiness MongoDB check failed: %s", type(exc).__name__)

    redis_ok = await ping_redis()
    checks = {
        "mongodb": "ok" if mongo_ok else "error",
        "redis": "ok" if redis_ok else "error",
    }
    if mongo_ok and redis_ok:
        return {"status": "ok", "checks": checks}
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"status": "error", "checks": checks},
    )


@app.get("/health")
async def health_check():
    mongo_client = getattr(app.state, "mongo_client", None)
    if mongo_client is None:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "error"},
        )
    try:
        await mongo_client.admin.command("ping")
        return {"status": "ok"}
    except Exception as exc:
        logger.warning("Health MongoDB check failed: %s", type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "error"},
        )


app.include_router(prefix=f"/api/{version}", router=auth_router)
app.include_router(prefix=f"/api/{version}", router=feed_router)
app.include_router(prefix=f"/api/{version}", router=following_router)
app.include_router(prefix=f"/api/{version}", router=engagement_router)
app.include_router(prefix=f"/api/{version}", router=posts_router)
app.include_router(prefix=f"/api/{version}", router=discovery_router)
app.include_router(prefix=f"/api/{version}", router=stories_router)
app.include_router(prefix=f"/api/{version}", router=messenger_router)
app.include_router(prefix=f"/api/{version}", router=notifications_router)
