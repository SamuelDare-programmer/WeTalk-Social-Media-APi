from app.core.auth import utils
from app.core.auth.schemas import UserCreateModel, UserUpdateModel, PasswordResetModel, ResendVerificationModel, UpdateUnverifiedEmailModel
from app.core.auth.utils import hash_password, verify_password, create_url_safe_token
from app.core.db.models import User
from app.core.errors import UserAlreadyExistsException,InvalidToken, UserNotFoundException,InvalidCredentials, UserNotUpdated, EmailNotVerifiedException
from datetime import datetime

from app.core.services.mail import send_email_background
from ..config import settings
import logging
import beanie
from fastapi.templating import Jinja2Templates
from ..services.celery_worker import send_email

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
        
        # FIX 2: Ensure protocol is present
        protocol = "http" if "localhost" in settings.DOMAIN_NAME or "127.0.0.1" in settings.DOMAIN_NAME else "https"
        link = f"{protocol}://{settings.DOMAIN_NAME}/api/v1/auth/users/verify/{token}"
        
        template_body = {"username": new_user.username, "link": link}
        
        # Ensure your Celery worker expects a LIST. If not, remove brackets.
        # await send_email_background([new_user.email], template_body, "Welcome to WeTalk", template_name="verify_email.html")
        send_email.delay([new_user.email], "Welcome to WeTalk",template_body,template_name="verify_email.html")
        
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
        if not user.is_verified:
            raise EmailNotVerifiedException(email=user.email)
        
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
        
        await user_to_delete.delete()

    async def verify_user_email(self, token: str):
        token_data = utils.decode_url_safe_token(token)
        if not token_data:
            logging.error("Verification token decode failed")
            raise InvalidToken()

        email = token_data.get("email")
        uid = token_data.get("uid")
        
        logging.info(f"Attempting to verify user: email={email}, uid={uid}")

        # Find user by ID or Email
        user = None
        if uid:
            try:
                user = await User.get(uid)
            except Exception as e:
                logging.error(f"Error fetching user by ID {uid}: {str(e)}")

        if not user and email:
            user = await User.find_one(User.email == email)
        
        if not user:
            logging.error(f"Verification failed: User not found (email={email}, uid={uid})")
            raise UserNotFoundException()
        
        if user.is_verified:
            logging.info(f"User {user.email} is already verified. Proceeding to redirect.")
            return

        logging.info(f"User found: {user.email} (verified={user.is_verified}). Performing update.")

        # Use atomic $set on the collection to avoid race conditions/stale document issues
        # We use a more direct Beanie update method that is known to be very reliable
        await User.find_one(User.id == user.id).update({"$set": {"is_verified": True}})

        # Verify the update by fetching a fresh copy from the database
        # This bypasses any instance-level state
        final_user = await User.find_one(User.id == user.id)

        if final_user and final_user.is_verified:
            logging.info(f"Verification successfully confirmed in DB for {user.email}")
            print(f"DEBUG: User {user.email} verified successfully.")
        else:
            logging.warning(f"Initial update attempt for {user.email} failed to persist. Attempting emergency save.")
            # Emergency fallback using save() on a fresh document
            if final_user:
                final_user.is_verified = True
                await final_user.save()
            else:
                user.is_verified = True
                await user.save()

            # Final, final check
            final_user_v2 = await User.find_one(User.id == user.id)
            if final_user_v2 and final_user_v2.is_verified:
                logging.info(f"Verification confirmed after emergency save for {user.email}")
            else:
                logging.error(f"CRITICAL: Verification state persistently failed for {user.email}")
                print(f"ERROR: Failed to verify user {user.email} in DB.")
        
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

    async def resend_verification_email(self, email: str):
        user = await self.get_user(email)
        if not user:
             raise UserNotFoundException()

        if user.is_verified:
            return {"message": "Email is already verified."}

        token = create_url_safe_token({"email": user.email, "uid": str(user.id)})
        protocol = "http" if "localhost" in settings.DOMAIN_NAME or "127.0.0.1" in settings.DOMAIN_NAME else "https"
        link = f"{protocol}://{settings.DOMAIN_NAME}/api/v1/auth/users/verify/{token}"
        template_body = {"username": user.username, "link": link}
        send_email.delay([user.email], "Welcome to WeTalk", template_body, template_name="verify_email.html")
        return {"message": "Verification email resent successfully."}

    async def update_unverified_email(self, payload: UpdateUnverifiedEmailModel):
        user = await self.get_user(payload.current_email)
        if not user:
            raise UserNotFoundException()

        if not verify_password(payload.password, user.password_hash):
            raise InvalidCredentials()

        if user.is_verified:
            return {"message": "Email is already verified. You cannot change it this way."}

        # Check if new email already exists
        existing_user = await self.get_user(payload.new_email)
        if existing_user and str(existing_user.id) != str(user.id):
            raise UserAlreadyExistsException()

        user.email = payload.new_email
        await user.save()

        # Resend verification to new email
        await self.resend_verification_email(user.email)
        return {"message": "Email updated and verification link sent to new email."}
    