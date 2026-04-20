from app.core.auth import utils
from app.core.auth.schemas import UserCreateModel, UserUpdateModel, PasswordResetModel
from app.core.auth.utils import hash_password, verify_password, create_url_safe_token
from app.core.db.models import User
from app.core.errors import UserAlreadyExistsException, UserNotFoundException,InvalidCredentials, UserNotUpdated, EmailNotVerifiedException
from datetime import datetime

from app.core.services.mail import send_email_background
from ..config import settings
import logging
import beanie
from fastapi.templating import Jinja2Templates
from ..services.celery_worker import send_email
from app.posts.models import Post, Media
from app.engagement.models import PostLike, Comment, Bookmark, CommentLike
from app.core.db.models import UserFollows, UserBlocks
from app.stories.models import Story, StoryView
from app.notification.models import Notification
from app.messenger.models import Message, Conversation
import cloudinary.uploader
from beanie import PydanticObjectId

templates = Jinja2Templates(directory="app/templates")
class UserService:
    async def create_user(self, user: UserCreateModel):
        # Rule 1: Projections - Use count() instead of fetching the document
        existing_count = await User.find(
            {"$or": [{"email": user.email}, {"username": user.username}]}
        ).count()
        
        if existing_count > 0:
             raise UserAlreadyExistsException()
        
        user_dict = user.model_dump()
        user_dict["password_hash"] = hash_password(user_dict.pop("password"))
        
        new_user = User(**user_dict)
        await new_user.create()
        
        token = create_url_safe_token({"email": new_user.email, "uid": str(new_user.id)})
        
        # FIX 2: Ensure protocol is present (unless handled in settings)
        # Using https:// explicitly is safer if settings.DOMAIN_NAME is just "example.com"
        link = f"https://{settings.DOMAIN_NAME}/api/v1/auth/users/verify/{token}"
        
        template_body = {"username": new_user.username, "link": link}
        
        # Ensure your Celery worker expects a LIST. If not, remove brackets.
        # await send_email_background([new_user.email], template_body, "Welcome to Bookly", template_name="verify_email.html")
        send_email.delay([new_user.email], "Welcome to Bookly",template_body,template_name="verify_email.html")
        
    async def get_user(self, identifier: str):
        # The correct Beanie/Mongo syntax
        user = await User.find_one({"$or": [{"email": identifier}, {"username": identifier}]})
        return user 
    
    async def get_user_by_id(self, user_id: str):
        try:
            user = await User.get(user_id)
            return user
        except Exception:
            return None
    
    async def authenticate_user(self, identifier: str, password: str) -> dict:
        # 1. Find User
        user = await self.get_user(identifier)
        
        # 2. Verify Password
        if not user:
            raise UserNotFoundException() # Ideally returns 401 Unauthorized
        if not verify_password(password, user.password_hash):
            raise InvalidCredentials()
        if user.is_verified is False:
            raise EmailNotVerifiedException()
        
        # 3. Create Tokens (Use 'sub' for the user ID!)
        access_token = utils.create_access_token({"sub": str(user.id)})
        
        refresh_token = utils.create_access_token({"sub": str(user.id)}, refresh=True)
        token = {"access_token": access_token, "refresh_token": refresh_token, "token_type": "bearer"}
        return token
    
    async def refresh_access_token(self, token_data: dict):
        expiry_data = token_data['exp']

        if datetime.fromtimestamp(expiry_data) > datetime.now():
            access_token = utils.create_access_token({"sub": token_data['sub']})

            return access_token
        
    async def update_user(self, user_data: UserUpdateModel, current_user: User):
        try:
            # FIX 3: Critical - exclude unset fields to prevent data wiping
            user_data_dict = user_data.model_dump(exclude_unset=True)

            for k,v in user_data_dict.items():
                setattr(current_user, k, v)
            
            await current_user.save() 
            return current_user
            
        except (ValueError, beanie.exceptions.DocumentNotFound):
            logging.error("Failed to update user")
            raise UserNotUpdated()
        except Exception as e:
            logging.exception(e)
            raise UserNotUpdated()
        
    async def delete_user(self, user_email: str):
        user_to_delete = await self.get_user(user_email)

        if not user_to_delete:
            raise UserNotFoundException()
        
        user_id = str(user_to_delete.id)

        # 1. Delete Media and Cloudinary assets
        user_media = await Media.find(Media.owner_id == user_id).to_list()
        for media in user_media:
            try:
                resource_type = "video" if media.file_type == "video" else "image"
                cloudinary.uploader.destroy(media.public_id, resource_type=resource_type)
            except Exception as e:
                logging.error(f"Failed to delete Cloudinary asset {media.public_id}: {e}")
            await media.delete()

        # 2. Delete Posts and their shares
        user_posts = await Post.find(Post.owner_id == user_id).to_list()
        user_post_ids = [str(post.id) for post in user_posts]

        # Delete shares of user's posts
        if user_post_ids:
            await Post.find({"original_post.$id": {"$in": [PydanticObjectId(pid) for pid in user_post_ids]}}).delete()

        # Delete user's posts
        await Post.find(Post.owner_id == user_id).delete()

        # 3. Engagement cleanup
        user_comments = await Comment.find(Comment.user_id == user_id).to_list()
        user_comment_ids = [str(c.id) for c in user_comments]

        # Delete comments on user's posts OR made by the user
        await Comment.find({"$or": [{"user_id": user_id}, {"post_id": {"$in": user_post_ids}}]}).delete()

        # Delete likes on user's posts OR made by the user
        await PostLike.find({"$or": [{"user_id": user_id}, {"post_id": {"$in": user_post_ids}}]}).delete()

        # Delete bookmarks of user's posts OR made by the user
        await Bookmark.find({"$or": [{"user_id": user_id}, {"post_id": {"$in": user_post_ids}}]}).delete()

        # Delete comment likes made by the user OR on user's comments
        await CommentLike.find({"$or": [{"user_id": user_id}, {"comment_id": {"$in": user_comment_ids}}]}).delete()

        # 4. Social Graph cleanup
        await UserFollows.find({"$or": [{"follower_id": user_id}, {"following_id": user_id}]}).delete()
        await UserBlocks.find({"$or": [{"blocker_id": user_id}, {"blocked_id": user_id}]}).delete()

        # 5. Stories cleanup
        user_stories = await Story.find(Story.owner_id == user_id).to_list()
        user_story_ids = [str(story.id) for story in user_stories]
        await Story.find(Story.owner_id == user_id).delete()
        await StoryView.find({"$or": [{"viewer_id": user_id}, {"story_id": {"$in": user_story_ids}}]}).delete()

        # 6. Notifications cleanup
        await Notification.find({"$or": [{"actor_id": user_id}, {"recipient_id": user_id}]}).delete()

        # 7. Messages and Conversations cleanup
        await Message.find(Message.sender_id == user_id).delete()
        # Conversation participants are stored as strings in models.py (List[str])
        conversations = await Conversation.find(Conversation.participants == user_id).to_list()
        for conv in conversations:
            if user_id in conv.participants:
                conv.participants.remove(user_id)
                if not conv.participants:
                    await conv.delete()
                else:
                    await conv.save()

        # 8. Finally delete the user document
        await user_to_delete.delete()

    async def verify_user_email(self, token: str):
        token_data = utils.decode_url_safe_token(token)
        email = token_data.get("email")
        
        user = await self.get_user(email)
        
        if not user:
            raise UserNotFoundException()
        
        user.is_verified = True
        await user.save()
        
    async def initiate_password_reset(self, email: str):
        user = await self.get_user(email)
        
        if not user:
            raise UserNotFoundException()
        
        token = create_url_safe_token({"email": user.email, "uid": str(user.id)})
        
        link = f"https://{settings.DOMAIN_NAME}/api/v1/auth/users/password_reset/confirm/{token}"
        
        template_body = {"username": user.username, "reset_link": link, "expiry_minutes": 30}
        
        # await send_email_background([user.email], template_body, "Password Reset Request", template_name="password_reset.html")
        send_email.delay([user.email], "Password Reset Request",template_body,template_name="password_reset.html")

    async def complete_password_reset(self, payload: PasswordResetModel):
        user = await self.get_user(payload.email)
        if not user:
            raise UserNotFoundException()

        user.password_hash = hash_password(payload.new_password)
        await user.save()
    
    async def get_user_by_username_or_email(self, identifier: str):
        return await self.get_user(identifier)
    