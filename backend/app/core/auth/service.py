import logging
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Any, Optional

from beanie import Link, PydanticObjectId
from beanie.exceptions import DocumentNotFound
from beanie.operators import In
from bson import ObjectId
from bson.errors import InvalidId
from pymongo.errors import DuplicateKeyError

from app.core.auth import utils
from app.core.auth.permissions import can_view_user, is_blocked
from app.core.auth.schemas import (
    PasswordResetModel,
    UpdateUnverifiedEmailModel,
    UserCreateModel,
    UserPublicModel,
    UserUpdateModel,
)
from app.core.auth.utils import (
    DUMMY_PASSWORD_HASH,
    create_url_safe_token,
    decode_url_safe_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.core.config import settings
from app.core.db.models import FollowStatus, UsedToken, User, UserBlocks, UserFollows
from app.core.errors import (
    EmailNotVerifiedException,
    InvalidCredentials,
    InvalidToken,
    UserAlreadyExistsException,
    UserNotFoundException,
    UserNotUpdated,
)
from app.core.services.celery_worker import send_email
from app.core.services.redis import add_jti_to_blocklist

logger = logging.getLogger(__name__)

_TOKEN_MAX_AGE_SECONDS = 1800


def _enqueue_email(recipients: list[str], subject: str, template_body: dict, template_name: str) -> None:
    try:
        send_email.delay(recipients, subject, template_body, template_name=template_name)
    except Exception as exc:
        logger.error(
            "Failed to enqueue email template=%s error=%s", template_name, type(exc).__name__
        )


def _serialize_value(value: Any) -> Any:
    if isinstance(value, Link):
        ref = getattr(value, "ref", None)
        return str(ref.id) if ref is not None else None
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (PydanticObjectId, ObjectId, uuid.UUID)):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, list):
        return [_serialize_value(item) for item in value]
    if isinstance(value, dict):
        return {str(k): _serialize_value(v) for k, v in value.items()}
    if hasattr(value, "model_dump"):
        return _serialize_value(value.model_dump(mode="python"))
    return value


def _serialize_doc(doc: Any, exclude: set[str] | None = None) -> dict[str, Any]:
    raw = doc.model_dump(mode="python", exclude=exclude or set())
    if "id" in raw:
        raw["id"] = str(raw["id"])
    return {k: _serialize_value(v) for k, v in raw.items()}


async def _decrement_counter(model_cls: Any, doc_id: Any, field_name: str, amount: int) -> None:
    if amount <= 0:
        return
    try:
        result = await model_cls.find(
            {"_id": doc_id, field_name: {"$gte": amount}}
        ).update({"$inc": {field_name: -amount}})
        matched = getattr(result, "matched_count", 0)
        if not matched:
            await model_cls.find(
                {"_id": doc_id, field_name: {"$gt": 0}}
            ).update({"$set": {field_name: 0}})
    except Exception as exc:
        logger.warning(
            "Failed to decrement %s.%s: %s",
            getattr(model_cls, "__name__", "model"),
            field_name,
            type(exc).__name__,
        )


class UserService:
    async def is_token_used(self, token: str) -> bool:
        existing = await UsedToken.find_one(UsedToken.token_hash == hash_token(token))
        return existing is not None

    async def _consume_used_token(
        self, token: str, purpose: str, ttl_seconds: int = _TOKEN_MAX_AGE_SECONDS
    ) -> bool:
        try:
            await UsedToken(
                token_hash=hash_token(token),
                purpose=purpose,
                expires_at=datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds),
            ).insert()
            return True
        except DuplicateKeyError:
            return False

    async def create_user(self, user: UserCreateModel) -> User:
        email = str(user.email).strip().lower()
        username = user.username.strip().lower()

        existing_count = await User.find(
            {"$or": [{"email": email}, {"username": username}]}
        ).count()
        if existing_count > 0:
            raise UserAlreadyExistsException()

        user_dict = user.model_dump()
        user_dict["email"] = email
        user_dict["username"] = username
        user_dict["password_hash"] = hash_password(user_dict.pop("password"))

        new_user = User(**user_dict)
        try:
            await new_user.create()
        except DuplicateKeyError as exc:
            raise UserAlreadyExistsException() from exc

        token = create_url_safe_token(
            {"email": new_user.email, "uid": str(new_user.id)},
            purpose="verify_email",
        )
        link = f"{settings.backend_base_url}/api/v1/auth/users/verify/{token}"
        _enqueue_email(
            [new_user.email],
            "Welcome to Aura",
            {"username": new_user.username, "link": link},
            template_name="verify_email.html",
        )
        return new_user

    async def get_user(self, identifier: str) -> Optional[User]:
        normalized = identifier.strip().lower()
        if not normalized:
            return None
        return await User.find_one(
            {"$or": [{"email": normalized}, {"username": normalized}]}
        )

    async def get_user_by_username(self, username: str) -> Optional[User]:
        normalized = username.strip().lower()
        if not normalized:
            return None
        return await User.find_one(User.username == normalized)

    async def get_user_by_id(self, user_id: str) -> Optional[User]:
        try:
            oid = PydanticObjectId(user_id)
            return await User.get(oid)
        except (InvalidId, TypeError, ValueError):
            return None
        except Exception:
            return None

    async def get_public_profile(self, identifier: str, viewer: User) -> UserPublicModel:
        target: Optional[User] = None
        if ObjectId.is_valid(identifier):
            target = await self.get_user_by_id(identifier)
        if not target:
            target = await self.get_user_by_username(identifier)
        if not target:
            raise UserNotFoundException()

        viewer_id = str(viewer.id)
        target_id = str(target.id)

        if viewer_id != target_id and await is_blocked(viewer_id, target_id):
            raise UserNotFoundException()

        from app.posts.models import Post

        can_view = await can_view_user(viewer_id, target)
        posts_count: Optional[int] = (
            await Post.find(Post.owner_id == target_id).count() if can_view else None
        )

        is_following = False
        is_requested = False
        if viewer_id != target_id:
            follow = await UserFollows.find_one(
                UserFollows.follower_id == viewer_id,
                UserFollows.following_id == target_id,
            )
            if follow:
                is_following = follow.status == FollowStatus.ACTIVE
                is_requested = follow.status == FollowStatus.PENDING

        return UserPublicModel(
            _id=target.id,
            username=target.username,
            first_name=target.first_name,
            last_name=target.last_name,
            bio=target.bio,
            avatar_url=target.avatar_url,
            is_private=target.is_private,
            followers_count=target.followers_count,
            following_count=target.following_count,
            posts_count=posts_count,
            is_following=is_following,
            is_requested=is_requested,
            created_at=target.created_at,
        )

    def _issue_token_pair(self, user: User) -> dict:
        claims = {"sub": str(user.id), "tv": user.token_version}
        access_token = utils.create_access_token(claims)
        refresh_token = utils.create_access_token(claims, refresh=True)
        return {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
        }

    async def authenticate_user(self, identifier: str, password: str) -> dict:
        normalized = identifier.strip().lower()
        is_email_input = "@" in normalized
        user = await self.get_user(normalized)

        if not user:
            verify_password(password, DUMMY_PASSWORD_HASH)
            raise InvalidCredentials()

        if not verify_password(password, user.password_hash):
            raise InvalidCredentials()

        if not user.is_verified:
            raise EmailNotVerifiedException(email=user.email if is_email_input else None)

        return self._issue_token_pair(user)

    async def refresh_tokens(self, token_data: dict) -> dict:
        now = datetime.now(timezone.utc)
        exp_ts = token_data.get("exp")
        if exp_ts is None:
            raise InvalidToken()

        exp_dt = datetime.fromtimestamp(exp_ts, tz=timezone.utc)
        if exp_dt <= now:
            raise InvalidToken("Refresh token has expired")

        user = await self.get_user_by_id(token_data["sub"])
        if not user or not user.is_verified:
            raise InvalidToken("User no longer valid")

        if token_data.get("tv", 0) != user.token_version:
            raise InvalidToken("Token has been revoked")

        remaining_ttl = max(1, int((exp_dt - now).total_seconds()))
        revoked = await add_jti_to_blocklist(token_data["jti"], ttl=remaining_ttl)
        if not revoked:
            logger.error("Failed to blocklist rotated refresh token jti for uid=%s", user.id)
            if settings.REDIS_FAIL_CLOSED:
                raise InvalidToken("Token revocation service unavailable")

        return self._issue_token_pair(user)

    async def refresh_access_token(self, token_data: dict) -> str:
        """Legacy helper returning only the newly issued access token after rotating refresh."""
        pair = await self.refresh_tokens(token_data)
        return pair["access_token"]

    async def logout(self, access_token_data: dict, refresh_token: Optional[str] = None) -> None:
        now = datetime.now(timezone.utc)
        uid = access_token_data.get("sub")
        access_exp = access_token_data.get("exp")
        access_ttl = (
            max(1, int(access_exp - now.timestamp())) if access_exp else settings.JTI_EXPIRY
        )
        access_revoked = await add_jti_to_blocklist(access_token_data["jti"], ttl=access_ttl)
        if not access_revoked:
            logger.warning("Failed to blocklist access token jti during logout for uid=%s", uid)

        if refresh_token:
            refresh_data = utils.decode_access_token(refresh_token)
            if (
                refresh_data
                and refresh_data.get("refresh") is True
                and str(refresh_data.get("sub")) == str(uid)
            ):
                ref_exp = refresh_data.get("exp")
                ref_ttl = (
                    max(1, int(ref_exp - now.timestamp())) if ref_exp else settings.JTI_EXPIRY
                )
                ref_revoked = await add_jti_to_blocklist(refresh_data["jti"], ttl=ref_ttl)
                if not ref_revoked:
                    logger.warning(
                        "Failed to blocklist refresh token jti during logout for uid=%s", uid
                    )

    async def update_user(self, user_data: UserUpdateModel, current_user: User) -> User:
        try:
            updates = user_data.model_dump(exclude_unset=True)
            updates.pop("email", None)

            if "username" in updates:
                new_username = updates["username"].strip().lower()
                if new_username != current_user.username:
                    taken = await User.find_one(User.username == new_username)
                    if taken and str(taken.id) != str(current_user.id):
                        raise UserAlreadyExistsException("Username is already taken")
                updates["username"] = new_username

            for k, v in updates.items():
                setattr(current_user, k, v)

            await current_user.save()
            return current_user
        except UserAlreadyExistsException:
            raise
        except DuplicateKeyError as exc:
            raise UserAlreadyExistsException("Username is already taken") from exc
        except (ValueError, DocumentNotFound) as exc:
            logger.warning("Failed to update user id=%s: %s", current_user.id, type(exc).__name__)
            raise UserNotUpdated() from exc
        except Exception as exc:
            logger.exception("Unexpected error updating user id=%s", current_user.id)
            raise UserNotUpdated() from exc

    async def request_email_change(
        self, current_user: User, new_email: str, password: str
    ) -> dict:
        if not verify_password(password, current_user.password_hash):
            raise InvalidCredentials()

        normalized_new = new_email.strip().lower()
        if normalized_new == str(current_user.email).lower():
            return {"message": "The new email address matches your current email address."}

        existing = await User.find_one(User.email == normalized_new)
        if existing and str(existing.id) != str(current_user.id):
            raise UserAlreadyExistsException("Email is already in use")

        token = create_url_safe_token(
            {
                "uid": str(current_user.id),
                "old_email": str(current_user.email).lower(),
                "new_email": normalized_new,
            },
            purpose="email_change",
        )
        link = f"{settings.backend_base_url}/api/v1/auth/users/email/change-confirm/{token}"
        _enqueue_email(
            [normalized_new],
            "Confirm Your New Aura Email",
            {"username": current_user.username, "link": link},
            template_name="verify_email.html",
        )
        return {"message": "Verification link sent to your new email address."}

    async def confirm_email_change(self, token: str) -> None:
        token_data = decode_url_safe_token(token, expected_purpose="email_change")
        if not token_data:
            raise InvalidToken()

        uid = token_data.get("uid")
        old_email = (token_data.get("old_email") or "").strip().lower()
        new_email = (token_data.get("new_email") or "").strip().lower()
        if not uid or not old_email or not new_email:
            raise InvalidToken()

        user = await self.get_user_by_id(uid)
        if not user or str(user.email).lower() != old_email:
            raise InvalidToken()

        existing = await User.find_one(User.email == new_email)
        if existing and str(existing.id) != str(user.id):
            raise UserAlreadyExistsException("Email is already in use")

        consumed = await self._consume_used_token(token, "email_change", _TOKEN_MAX_AGE_SECONDS)
        if not consumed:
            raise InvalidToken("Email change link has already been used")

        try:
            await User.find_one(User.id == user.id).update(
                {
                    "$set": {"email": new_email, "is_verified": True},
                    "$inc": {"token_version": 1},
                }
            )
        except DuplicateKeyError as exc:
            raise UserAlreadyExistsException("Email is already in use") from exc

    async def export_user_data(self, current_user: User) -> dict[str, Any]:
        from app.engagement.models import Bookmark, Comment, CommentLike, PostLike
        from app.messenger.models import Conversation, Message
        from app.notification.models import Notification
        from app.posts.models import Media, Post
        from app.stories.models import Story, StoryView
        from app.stories.reactions_models import StoryReaction

        uid = str(current_user.id)

        posts = await Post.find(Post.owner_id == uid).to_list()
        media = await Media.find(Media.owner_id == uid).to_list()
        comments = await Comment.find(Comment.user_id == uid).to_list()
        post_likes = await PostLike.find(PostLike.user_id == uid).to_list()
        comment_likes = await CommentLike.find(CommentLike.user_id == uid).to_list()
        bookmarks = await Bookmark.find(Bookmark.user_id == uid).to_list()
        followers = await UserFollows.find(UserFollows.following_id == uid).to_list()
        following = await UserFollows.find(UserFollows.follower_id == uid).to_list()
        blocks = await UserBlocks.find(UserBlocks.blocker_id == uid).to_list()
        stories = await Story.find(Story.owner_id == uid).to_list()
        story_views = await StoryView.find(StoryView.viewer_id == uid).to_list()
        story_reactions = await StoryReaction.find(StoryReaction.user_id == uid).to_list()
        conversations = await Conversation.find({"participants": uid}).to_list()
        messages_sent = await Message.find(Message.sender_id == uid).to_list()
        notifications = await Notification.find(Notification.recipient_id == uid).to_list()

        return {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "profile": _serialize_doc(
                current_user, exclude={"password_hash", "token_version"}
            ),
            "posts": [_serialize_doc(doc) for doc in posts],
            "media": [
                _serialize_doc(doc, exclude={"public_id"}) for doc in media
            ],
            "comments": [_serialize_doc(doc) for doc in comments],
            "post_likes": [_serialize_doc(doc) for doc in post_likes],
            "comment_likes": [_serialize_doc(doc) for doc in comment_likes],
            "bookmarks": [_serialize_doc(doc) for doc in bookmarks],
            "followers": [_serialize_doc(doc) for doc in followers],
            "following": [_serialize_doc(doc) for doc in following],
            "blocks": [_serialize_doc(doc) for doc in blocks],
            "stories": [_serialize_doc(doc) for doc in stories],
            "story_views": [_serialize_doc(doc) for doc in story_views],
            "story_reactions": [_serialize_doc(doc) for doc in story_reactions],
            "conversations": [_serialize_doc(doc) for doc in conversations],
            "messages_sent": [_serialize_doc(doc) for doc in messages_sent],
            "notifications": [_serialize_doc(doc) for doc in notifications],
        }

    async def delete_user_account(
        self,
        current_user: User,
        current_jti: Optional[str] = None,
        current_exp: Optional[int] = None,
        password: Optional[str] = None,
    ) -> None:
        if password is not None and not verify_password(password, current_user.password_hash):
            raise InvalidCredentials()

        from app.core.media.service import MediaService
        from app.discovery.models import Hashtag, PostTag
        from app.engagement.models import Bookmark, Comment, CommentLike, PostLike
        from app.messenger.models import Conversation, Message
        from app.notification.models import Notification
        from app.posts.models import Media, MediaType, Post
        from app.stories.models import Story, StoryView
        from app.stories.reactions_models import StoryReaction

        uid = str(current_user.id)

        # 1. Immediately revoke active sessions / tokens
        await User.find_one(User.id == current_user.id).update({"$inc": {"token_version": 1}})
        if current_jti:
            ttl = (
                max(1, int(current_exp - datetime.now(timezone.utc).timestamp()))
                if current_exp
                else settings.JTI_EXPIRY
            )
            revoked = await add_jti_to_blocklist(current_jti, ttl=ttl)
            if not revoked:
                logger.warning(
                    "Failed to blocklist current access token jti during account deletion for uid=%s",
                    uid,
                )

        # 2. Follow relationships & counters
        outbound_follows = await UserFollows.find(UserFollows.follower_id == uid).to_list()
        inbound_follows = await UserFollows.find(UserFollows.following_id == uid).to_list()
        for f in outbound_follows:
            if f.status == FollowStatus.ACTIVE and ObjectId.is_valid(f.following_id):
                await _decrement_counter(
                    User, PydanticObjectId(f.following_id), "followers_count", 1
                )
        for f in inbound_follows:
            if f.status == FollowStatus.ACTIVE and ObjectId.is_valid(f.follower_id):
                await _decrement_counter(
                    User, PydanticObjectId(f.follower_id), "following_count", 1
                )
        await UserFollows.find({"$or": [{"follower_id": uid}, {"following_id": uid}]}).delete()

        # 3. Blocks
        await UserBlocks.find({"$or": [{"blocker_id": uid}, {"blocked_id": uid}]}).delete()

        # 4. User's posts and dependent records + hashtag counts
        user_posts = await Post.find(Post.owner_id == uid).to_list()
        user_post_ids = [str(p.id) for p in user_posts]
        if user_post_ids:
            post_tags = await PostTag.find(In(PostTag.post_id, user_post_ids)).to_list()
            hashtag_counts = Counter(pt.hashtag_id for pt in post_tags)
            for hashtag_id, cnt in hashtag_counts.items():
                if ObjectId.is_valid(hashtag_id):
                    await _decrement_counter(
                        Hashtag, PydanticObjectId(hashtag_id), "post_count", cnt
                    )
            await PostTag.find(In(PostTag.post_id, user_post_ids)).delete()
            await PostLike.find(In(PostLike.post_id, user_post_ids)).delete()
            await Bookmark.find(In(Bookmark.post_id, user_post_ids)).delete()

            comments_on_posts = await Comment.find(In(Comment.post_id, user_post_ids)).to_list()
            if comments_on_posts:
                cids = [str(c.id) for c in comments_on_posts]
                await CommentLike.find(In(CommentLike.comment_id, cids)).delete()
                await Comment.find(In(Comment.post_id, user_post_ids)).delete()

            await Notification.find(In(Notification.target_id, user_post_ids)).delete()
            await Post.find(Post.owner_id == uid).delete()

        # 5. User's likes, bookmarks, and comments on other posts
        user_post_likes = await PostLike.find(PostLike.user_id == uid).to_list()
        post_like_counts = Counter(pl.post_id for pl in user_post_likes)
        for pid, cnt in post_like_counts.items():
            if ObjectId.is_valid(pid):
                await _decrement_counter(Post, PydanticObjectId(pid), "likes_count", cnt)
        await PostLike.find(PostLike.user_id == uid).delete()

        user_comment_likes = await CommentLike.find(CommentLike.user_id == uid).to_list()
        comment_like_counts = Counter(cl.comment_id for cl in user_comment_likes)
        for cid, cnt in comment_like_counts.items():
            try:
                await _decrement_counter(Comment, uuid.UUID(cid), "like_count", cnt)
            except (ValueError, TypeError):
                pass
        await CommentLike.find(CommentLike.user_id == uid).delete()

        user_comments = await Comment.find(Comment.user_id == uid).to_list()
        if user_comments:
            comment_post_counts = Counter(c.post_id for c in user_comments)
            for pid, cnt in comment_post_counts.items():
                if ObjectId.is_valid(pid):
                    await _decrement_counter(Post, PydanticObjectId(pid), "comments_count", cnt)
            parent_counts = Counter(c.parent_id for c in user_comments if c.parent_id is not None)
            for parent_id, cnt in parent_counts.items():
                await _decrement_counter(Comment, parent_id, "reply_count", cnt)
            user_comment_ids = [str(c.id) for c in user_comments]
            await CommentLike.find(In(CommentLike.comment_id, user_comment_ids)).delete()
            await Comment.find(Comment.user_id == uid).delete()

        await Bookmark.find(Bookmark.user_id == uid).delete()

        # 6. Stories, views, and reactions
        user_stories = await Story.find(Story.owner_id == uid).to_list()
        story_ids = [str(s.id) for s in user_stories]
        if story_ids:
            await StoryView.find(
                {"$or": [{"story_id": {"$in": story_ids}}, {"viewer_id": uid}]}
            ).delete()
            await StoryReaction.find(
                {"$or": [{"story_id": {"$in": story_ids}}, {"user_id": uid}]}
            ).delete()
            await Story.find(Story.owner_id == uid).delete()
        else:
            await StoryView.find(StoryView.viewer_id == uid).delete()
            await StoryReaction.find(StoryReaction.user_id == uid).delete()

        # 7. Conversations & messages
        affected_convs = await Conversation.find({"participants": uid}).to_list()
        await Message.find(Message.sender_id == uid).delete()
        for conv in affected_convs:
            conv_id = str(conv.id)
            await Message.find(Message.conversation_id == conv_id).update(
                {"$pull": {"read_by": uid}}
            )
            remaining_participants = [p for p in conv.participants if p != uid]
            remaining_pinned = [p for p in conv.pinned_by if p != uid]
            if not remaining_participants:
                await Message.find(Message.conversation_id == conv_id).delete()
                await conv.delete()
            else:
                latest_msg = (
                    await Message.find(Message.conversation_id == conv_id)
                    .sort("-created_at")
                    .first_or_none()
                )
                update_payload: dict[str, Any] = {
                    "participants": remaining_participants,
                    "pinned_by": remaining_pinned,
                    "last_message_preview": (
                        latest_msg.content[:80]
                        if latest_msg and latest_msg.content
                        else ("Media attachment" if latest_msg and latest_msg.media else None)
                    ),
                }
                if latest_msg:
                    update_payload["last_message_at"] = latest_msg.created_at
                await Conversation.find_one(Conversation.id == conv.id).update(
                    {"$set": update_payload}
                )

        # 8. Notifications
        await Notification.find(
            {"$or": [{"recipient_id": uid}, {"actor_id": uid}]}
        ).delete()

        # 9. Media & Cloudinary assets
        user_media = await Media.find(Media.owner_id == uid).to_list()
        for item in user_media:
            if item.public_id:
                resource_type = "video" if item.file_type == MediaType.VIDEO else "image"
                await MediaService.delete_asset(item.public_id, resource_type=resource_type)
        await Media.find(Media.owner_id == uid).delete()

        # 10. Finally delete the user record
        await current_user.delete()
        logger.info("Deleted account and cascaded user data for uid=%s", uid)

    async def delete_user(self, user_email: str) -> None:
        user_to_delete = await self.get_user(user_email)
        if not user_to_delete:
            raise UserNotFoundException()
        await self.delete_user_account(user_to_delete)

    async def verify_user_email(self, token: str) -> None:
        token_data = decode_url_safe_token(token, expected_purpose="verify_email")
        if not token_data:
            raise InvalidToken()

        uid = token_data.get("uid")
        email = (token_data.get("email") or "").strip().lower()

        user = await self.get_user_by_id(uid) if uid else None
        if not user and email:
            user = await User.find_one(User.email == email)
        if not user:
            raise InvalidToken()

        consumed = await self._consume_used_token(token, "verify_email", _TOKEN_MAX_AGE_SECONDS)
        if not consumed:
            raise InvalidToken("Verification link has already been used")

        if not user.is_verified:
            await User.find_one(User.id == user.id).update({"$set": {"is_verified": True}})
        logger.info("Email verified for uid=%s", user.id)

    async def initiate_password_reset(self, email: str) -> None:
        normalized = email.strip().lower()
        user = await User.find_one(User.email == normalized)
        if not user:
            return

        token = create_url_safe_token(
            {"email": str(user.email).lower(), "uid": str(user.id)},
            purpose="password_reset",
        )
        link = f"{settings.backend_base_url}/api/v1/auth/users/password_reset/confirm/{token}"
        template_body = {
            "username": user.username,
            "reset_link": link,
            "expiry_minutes": 30,
        }
        _enqueue_email(
            [str(user.email)],
            "Password Reset Request",
            template_body,
            template_name="password_reset.html",
        )

    async def complete_password_reset(self, payload: PasswordResetModel) -> None:
        token_data = decode_url_safe_token(payload.token, expected_purpose="password_reset")
        if not token_data:
            raise InvalidToken()

        token_email = (token_data.get("email") or "").strip().lower()
        uid = token_data.get("uid")
        payload_email = str(payload.email).strip().lower()
        if not token_email or token_email != payload_email:
            raise InvalidToken()

        user = await self.get_user_by_id(uid) if uid else None
        if not user or str(user.email).lower() != payload_email:
            raise InvalidToken()

        consumed = await self._consume_used_token(
            payload.token, "password_reset", _TOKEN_MAX_AGE_SECONDS
        )
        if not consumed:
            raise InvalidToken("Password reset link has already been used")

        new_hash = hash_password(payload.new_password)
        await User.find_one(User.id == user.id).update(
            {
                "$set": {"password_hash": new_hash},
                "$inc": {"token_version": 1},
            }
        )
        logger.info("Password reset completed and sessions revoked for uid=%s", user.id)

    async def get_user_by_username_or_email(self, identifier: str) -> Optional[User]:
        return await self.get_user(identifier)

    async def resend_verification_email(self, email: str) -> dict:
        normalized = email.strip().lower()
        user = await User.find_one(User.email == normalized)
        if user and not user.is_verified:
            token = create_url_safe_token(
                {"email": str(user.email).lower(), "uid": str(user.id)},
                purpose="verify_email",
            )
            link = f"{settings.backend_base_url}/api/v1/auth/users/verify/{token}"
            _enqueue_email(
                [str(user.email)],
                "Welcome to Aura",
                {"username": user.username, "link": link},
                template_name="verify_email.html",
            )
        return {
            "message": "If an unverified account exists for that email, a verification link has been sent."
        }

    async def update_unverified_email(self, payload: UpdateUnverifiedEmailModel) -> dict:
        current_email = str(payload.current_email).strip().lower()
        new_email = str(payload.new_email).strip().lower()

        user = await User.find_one(User.email == current_email)
        if not user:
            verify_password(payload.password, DUMMY_PASSWORD_HASH)
            raise InvalidCredentials()

        if not verify_password(payload.password, user.password_hash):
            raise InvalidCredentials()

        if user.is_verified:
            return {"message": "Email is already verified. Use email change request instead."}

        existing = await User.find_one(User.email == new_email)
        if existing and str(existing.id) != str(user.id):
            raise UserAlreadyExistsException("Email is already in use")

        try:
            user.email = new_email
            await user.save()
        except DuplicateKeyError as exc:
            raise UserAlreadyExistsException("Email is already in use") from exc

        await self.resend_verification_email(new_email)
        return {"message": "Email updated and verification link sent to new email."}