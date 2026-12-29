import re
from datetime import datetime
from typing import Optional
from urllib.parse import urlparse

from beanie import PydanticObjectId
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)

from app.core.config import settings

_USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,30}$")
_UNSAFE_URL_CHARS = re.compile(r"[\s\"'()<>\\]")


def _validate_username(value: str) -> str:
    cleaned = value.strip()
    if not _USERNAME_RE.match(cleaned):
        raise ValueError(
            "Username must be 3-30 characters and contain only letters, numbers, '.', '_', or '-'."
        )
    return cleaned.lower()


def _validate_non_blank_name(value: str, field_label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} cannot be blank.")
    if len(cleaned) > 50:
        raise ValueError(f"{field_label} must be at most 50 characters.")
    return cleaned


def _validate_avatar_url(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 2048:
        raise ValueError("avatar_url must be at most 2048 characters.")
    if _UNSAFE_URL_CHARS.search(cleaned):
        raise ValueError("avatar_url contains invalid characters.")

    parsed = urlparse(cleaned)
    scheme = parsed.scheme.lower()
    hostname = (parsed.hostname or "").lower()

    if scheme == "https" and parsed.netloc:
        return cleaned
    if (
        scheme == "http"
        and settings.ENVIRONMENT != "production"
        and hostname in {"localhost", "127.0.0.1"}
    ):
        return cleaned
    raise ValueError("avatar_url must use https:// (or localhost http:// in non-production).")


class UserCreateModel(BaseModel):
    username: str
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    first_name: str = Field(..., min_length=1, max_length=50)
    middle_name: Optional[str] = Field(default=None, max_length=50)
    last_name: str = Field(..., min_length=1, max_length=50)
    bio: Optional[str] = Field(default=None, max_length=500)
    avatar_url: Optional[str] = None
    is_private: bool = False

    @field_validator("username")
    @classmethod
    def check_username(cls, v: str) -> str:
        return _validate_username(v)

    @field_validator("email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("first_name")
    @classmethod
    def check_first_name(cls, v: str) -> str:
        return _validate_non_blank_name(v, "First name")

    @field_validator("last_name")
    @classmethod
    def check_last_name(cls, v: str) -> str:
        return _validate_non_blank_name(v, "Last name")

    @field_validator("middle_name")
    @classmethod
    def check_middle_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @field_validator("avatar_url")
    @classmethod
    def check_avatar_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_avatar_url(v)


class UserUpdateModel(BaseModel):
    username: Optional[str] = None
    first_name: Optional[str] = None
    middle_name: Optional[str] = None
    last_name: Optional[str] = None
    bio: Optional[str] = Field(default=None, max_length=500)
    avatar_url: Optional[str] = None
    is_private: Optional[bool] = None
    is_email_notifications_enabled: Optional[bool] = None

    @field_validator("username")
    @classmethod
    def check_username(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_username(v)

    @field_validator("first_name")
    @classmethod
    def check_first_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_non_blank_name(v, "First name")

    @field_validator("last_name")
    @classmethod
    def check_last_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_non_blank_name(v, "Last name")

    @field_validator("middle_name")
    @classmethod
    def check_middle_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) > 50:
            raise ValueError("Middle name must be at most 50 characters.")
        return cleaned or None

    @field_validator("avatar_url")
    @classmethod
    def check_avatar_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_avatar_url(v)

    @model_validator(mode="after")
    def reject_null_required_fields(self) -> "UserUpdateModel":
        for field_name in (
            "username",
            "first_name",
            "last_name",
            "is_private",
            "is_email_notifications_enabled",
        ):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


class UserPublicModel(BaseModel):
    id: PydanticObjectId = Field(alias="_id")
    username: str
    first_name: str
    last_name: str
    bio: Optional[str] = None
    avatar_url: Optional[str] = None
    is_private: bool = False
    followers_count: int = 0
    following_count: int = 0
    posts_count: Optional[int] = None
    is_following: Optional[bool] = None
    is_requested: Optional[bool] = None
    created_at: datetime

    model_config = ConfigDict(
        populate_by_name=True,
        arbitrary_types_allowed=True,
        from_attributes=True,
    )

    @field_serializer("id")
    def serialize_id(self, value: PydanticObjectId) -> str:
        return str(value)


class UserSelfModel(UserPublicModel):
    email: EmailStr
    middle_name: Optional[str] = None
    is_verified: bool = False
    is_email_notifications_enabled: bool = True


class PasswordResetRequestModel(BaseModel):
    email: EmailStr

    @field_validator("email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class PasswordResetModel(BaseModel):
    email: EmailStr
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class ResendVerificationModel(BaseModel):
    email: EmailStr

    @field_validator("email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class UpdateUnverifiedEmailModel(BaseModel):
    current_email: EmailStr
    new_email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("current_email", "new_email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class EmailChangeRequestModel(BaseModel):
    new_email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("new_email", mode="after")
    @classmethod
    def lowercase_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class LogoutRequestModel(BaseModel):
    refresh_token: Optional[str] = None


class AccountDeleteRequestModel(BaseModel):
    password: Optional[str] = None