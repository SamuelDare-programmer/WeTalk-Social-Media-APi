from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm

from app.core.auth.dependencies import (
    AccessTokenBearer,
    RefreshTokenBearer,
    get_current_user,
)
from app.core.auth.rate_limit import rate_limit
from app.core.auth.schemas import (
    AccountDeleteRequestModel,
    EmailChangeRequestModel,
    LogoutRequestModel,
    PasswordResetModel,
    PasswordResetRequestModel,
    ResendVerificationModel,
    UpdateUnverifiedEmailModel,
    UserCreateModel,
    UserPublicModel,
    UserSelfModel,
    UserUpdateModel,
)
from app.core.auth.service import UserService
from app.core.auth.utils import decode_url_safe_token
from app.core.config import settings
from app.core.db.models import User
from app.core.errors import InvalidToken
from app.core.services.redis import create_ws_ticket

user_service = UserService()

router = APIRouter(prefix="/auth/users", tags=["users"])


@router.post(
    "/signup",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("auth_signup", 5, 3600))],
)
async def create_user(user: UserCreateModel):
    await user_service.create_user(user)
    return {
        "message": "User created successfully. Please check your email to verify your account."
    }


@router.post(
    "/login",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit("auth_login", 10, 60))],
)
async def login_user(form_data: OAuth2PasswordRequestForm = Depends()):
    return await user_service.authenticate_user(form_data.username, form_data.password)


@router.post(
    "/resend-verification",
    dependencies=[Depends(rate_limit("resend_verification", 5, 3600))],
)
async def resend_verification(payload: ResendVerificationModel):
    return await user_service.resend_verification_email(payload.email)


@router.post(
    "/update-unverified-email",
    dependencies=[Depends(rate_limit("update_unverified_email", 5, 3600))],
)
async def update_unverified_email(payload: UpdateUnverifiedEmailModel):
    return await user_service.update_unverified_email(payload)


@router.post("/refresh-token")
async def refresh_token(token_data: dict = Depends(RefreshTokenBearer())):
    tokens = await user_service.refresh_tokens(token_data)
    return JSONResponse(
        content=tokens,
        headers={"Cache-Control": "no-store"},
    )


@router.post("/logout", status_code=status.HTTP_200_OK)
async def logout(
    payload: Optional[LogoutRequestModel] = Body(default=None),
    token_data: dict = Depends(AccessTokenBearer()),
):
    await user_service.logout(
        access_token_data=token_data,
        refresh_token=payload.refresh_token if payload else None,
    )
    return {"message": "Logged out successfully."}


@router.post(
    "/ws-ticket",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit("ws_ticket", 30, 60))],
)
async def issue_ws_ticket(current_user: User = Depends(get_current_user)):
    ticket = await create_ws_ticket(str(current_user.id), ttl=60)
    return {"ticket": ticket, "expires_in": 60}


@router.get("/me", response_model=UserSelfModel)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=UserSelfModel)
async def update_profile(
    user_data: UserUpdateModel,
    current_user: User = Depends(get_current_user),
):
    return await user_service.update_user(user_data, current_user)


@router.get(
    "/me/export",
    dependencies=[Depends(rate_limit("dsar_export", 5, 3600))],
)
async def export_my_data(current_user: User = Depends(get_current_user)):
    data = await user_service.export_user_data(current_user)
    return JSONResponse(
        content=data,
        headers={
            "Cache-Control": "no-store",
            "Content-Disposition": 'attachment; filename="aura-data-export.json"',
        },
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    payload: Optional[AccountDeleteRequestModel] = Body(default=None),
    token_data: dict = Depends(AccessTokenBearer()),
    current_user: User = Depends(get_current_user),
):
    await user_service.delete_user_account(
        current_user=current_user,
        current_jti=token_data.get("jti"),
        current_exp=token_data.get("exp"),
        password=payload.password if payload else None,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/email/change-request",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit("email_change", 5, 3600))],
)
async def request_email_change(
    payload: EmailChangeRequestModel,
    current_user: User = Depends(get_current_user),
):
    return await user_service.request_email_change(
        current_user=current_user,
        new_email=payload.new_email,
        password=payload.password,
    )


@router.get("/email/change-confirm/{token:str}")
async def confirm_email_change(token: str):
    await user_service.confirm_email_change(token)
    return RedirectResponse(url=f"{settings.frontend_base_url}/login?email_changed=true")


@router.get("/verify/{token:str}")
async def verify_email(token: str):
    await user_service.verify_user_email(token)
    return RedirectResponse(url=f"{settings.frontend_base_url}/login?verified=true")


@router.post(
    "/password_reset",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit("password_reset", 5, 3600))],
)
async def request_password_reset(payload: PasswordResetRequestModel):
    await user_service.initiate_password_reset(payload.email)
    return JSONResponse(
        content={"message": "If the email exists, a password reset link has been sent."}
    )


@router.get("/password_reset/confirm/{token:str}")
async def password_reset_confirm(token: str):
    token_data = decode_url_safe_token(token, expected_purpose="password_reset")
    if not token_data:
        raise InvalidToken()
    if await user_service.is_token_used(token):
        raise InvalidToken("Password reset link has already been used")

    email = token_data.get("email")
    if not email:
        raise InvalidToken()

    frontend_url = (
        f"{settings.frontend_base_url}/reset-password/confirm"
        f"#email={quote(str(email), safe='')}&token={quote(token, safe='')}"
    )
    return RedirectResponse(url=frontend_url)


@router.post(
    "/password_reset/confirm",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit("password_reset_confirm", 10, 3600))],
)
async def confirm_password_reset(payload: PasswordResetModel):
    await user_service.complete_password_reset(payload)
    return JSONResponse(content={"message": "Password has been reset successfully."})


@router.get("/{identifier}", response_model=UserPublicModel)
async def get_user_by_identifier(
    identifier: str,
    current_user: User = Depends(get_current_user),
):
    return await user_service.get_public_profile(identifier, current_user)