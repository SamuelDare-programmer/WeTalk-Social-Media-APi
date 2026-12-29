from typing import List, Type

import certifi
from beanie import Document
from pymongo import AsyncMongoClient

from app.core.config import settings


def get_document_models() -> List[Type[Document]]:
    """Return all 19 Beanie document models registered across the application."""
    from app.core.db.models import UsedToken, User, UserBlocks, UserFollows
    from app.discovery.models import Hashtag, Location, PostTag
    from app.engagement.models import Bookmark, Comment, CommentLike, PostLike
    from app.messenger.models import Conversation, Message
    from app.notification.models import Notification
    from app.posts.models import Media, Post
    from app.stories.models import Story, StoryView
    from app.stories.reactions_models import StoryReaction

    return [
        User,
        UserFollows,
        UserBlocks,
        UsedToken,
        Post,
        Media,
        PostLike,
        Comment,
        Bookmark,
        CommentLike,
        Hashtag,
        PostTag,
        Location,
        Story,
        StoryView,
        StoryReaction,
        Conversation,
        Message,
        Notification,
    ]


def create_mongo_client() -> AsyncMongoClient:
    """Create an AsyncMongoClient with proper urlparse-based TLS and CA configuration."""
    mongo_options: dict = {"serverSelectionTimeoutMS": 5000}
    if settings.use_mongodb_tls:
        mongo_options["tls"] = True
        mongo_options["tlsCAFile"] = certifi.where()
    return AsyncMongoClient(settings.MONGODB_URL, **mongo_options)
