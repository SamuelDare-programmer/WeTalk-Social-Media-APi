from pathlib import Path
from typing import List

from app.core.config import settings
from fastapi_mail import ConnectionConfig, FastMail, MessageSchema, MessageType
from pydantic import EmailStr

config = ConnectionConfig(
    MAIL_USERNAME=settings.MAIL_USERNAME,
    MAIL_PASSWORD=settings.MAIL_PASSWORD,
    MAIL_FROM=settings.MAIL_FROM,
    MAIL_PORT=settings.MAIL_PORT,
    MAIL_SERVER=settings.MAIL_SERVER,
    MAIL_FROM_NAME=settings.MAIL_FROM_NAME,
    MAIL_STARTTLS=settings.MAIL_STARTTLS,
    MAIL_SSL_TLS=settings.MAIL_SSL_TLS,
    USE_CREDENTIALS=settings.USE_CREDENTIALS,
    VALIDATE_CERTS=settings.VALIDATE_CERTS,
    TEMPLATE_FOLDER=Path(__file__).parent.parent.parent / "templates",
)

mail = FastMail(config)


def create_message(recipients: List[EmailStr], template_body: dict, subject: str) -> MessageSchema:
    return MessageSchema(
        recipients=recipients,
        template_body=template_body,
        subject=subject,
        subtype=MessageType.html,
    )


async def send_email_background(
    recipients: list, body: dict, subject: str, template_name: str
) -> None:
    message = MessageSchema(
        subject=subject,
        recipients=recipients,
        template_body=body,
        subtype=MessageType.html,
    )
    await mail.send_message(message, template_name=template_name)