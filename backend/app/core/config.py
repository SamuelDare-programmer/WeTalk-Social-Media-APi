import ssl
from typing import List, Literal, Optional
from urllib.parse import quote, urlparse

import cloudinary
from celery.schedules import crontab
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0"}
_LOCAL_MONGO_HOSTS = {"localhost", "127.0.0.1", "mongo", "mongodb"}
_CELERY_CERT_REQS_MAP = {
    "required": "CERT_REQUIRED",
    "optional": "CERT_OPTIONAL",
    "none": "CERT_NONE",
}
_SSL_CERT_REQS_CONST = {
    "required": ssl.CERT_REQUIRED,
    "optional": ssl.CERT_OPTIONAL,
    "none": ssl.CERT_NONE,
}


def _normalize_base_url(value: str) -> str:
    raw = (value or "").strip().rstrip("/")
    if not raw:
        return ""
    if raw.startswith(("http://", "https://")):
        return raw
    host = raw.split("/", 1)[0].split(":", 1)[0].lower()
    protocol = "http" if host in _LOCAL_HOSTS else "https"
    return f"{protocol}://{raw}"


def _extract_origin(url: str) -> str:
    normalized = _normalize_base_url(url)
    if not normalized:
        return ""
    parsed = urlparse(normalized)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    return normalized


class Settings(BaseSettings):
    ENVIRONMENT: Literal["development", "staging", "production", "test"] = "development"

    FRONTEND_DOMAIN_NAME: str
    DOMAIN_NAME: str
    CORS_ALLOWED_ORIGINS: str = ""

    MONGODB_URL: str
    MONGODB_TLS: Optional[bool] = None
    DB_NAME: str

    JTI_EXPIRY: int = 604800
    SECRET_KEY: str
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_MINUTES: int = 10080
    ALGORITHM: Literal["HS256", "RS256"] = "HS256"
    URL_SAFE_SERIALIZER_SALT: str

    REDIS_HOST: str
    REDIS_PORT: int
    REDIS_USERNAME: str = ""
    REDIS_PASSWORD: str = ""
    REDIS_DB: int = 0
    REDIS_TLS: bool = True
    REDIS_SSL_CERT_REQS: Literal["required", "optional", "none"] = "required"
    REDIS_FAIL_CLOSED: bool = True

    MAIL_USERNAME: str = ""
    MAIL_PASSWORD: str = ""
    MAIL_FROM: str
    MAIL_PORT: int
    MAIL_SERVER: str
    MAIL_FROM_NAME: str = "Aura"
    MAIL_STARTTLS: bool = False
    MAIL_SSL_TLS: bool = True
    USE_CREDENTIALS: bool = True
    VALIDATE_CERTS: bool = True

    CLOUDINARY_CLOUD_NAME: str
    CLOUDINARY_API_KEY: str
    CLOUDINARY_API_SECRET: str

    RADAR_SECRET_KEY: Optional[str] = None

    MAX_UPLOAD_SIZE_BYTES: int = 30 * 1024 * 1024
    MAX_BODY_SIZE_BYTES: int = 35 * 1024 * 1024

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_security_settings(self) -> "Settings":
        if self.ENVIRONMENT != "test" and len(self.SECRET_KEY) < 32:
            raise ValueError(
                "SECRET_KEY must be at least 32 characters long outside the test environment."
            )
        raw_origins = [o.strip() for o in self.CORS_ALLOWED_ORIGINS.split(",") if o.strip()]
        if "*" in raw_origins:
            raise ValueError(
                "CORS_ALLOWED_ORIGINS must not contain '*' when credentials are enabled."
            )
        return self

    @property
    def frontend_base_url(self) -> str:
        return _normalize_base_url(self.FRONTEND_DOMAIN_NAME)

    @property
    def backend_base_url(self) -> str:
        return _normalize_base_url(self.DOMAIN_NAME)

    @property
    def cors_origins(self) -> List[str]:
        origins: List[str] = []
        seen = set()

        for entry in self.CORS_ALLOWED_ORIGINS.split(","):
            cleaned = entry.strip()
            if not cleaned:
                continue
            if cleaned == "*":
                raise ValueError(
                    "CORS_ALLOWED_ORIGINS must not contain '*' when credentials are enabled."
                )
            origin = _extract_origin(cleaned)
            if origin and origin not in seen:
                origins.append(origin)
                seen.add(origin)

        fe_origin = _extract_origin(self.frontend_base_url)
        if fe_origin and fe_origin not in seen:
            origins.append(fe_origin)
            seen.add(fe_origin)

        return origins

    @property
    def use_mongodb_tls(self) -> bool:
        if self.MONGODB_TLS is not None:
            return self.MONGODB_TLS
        parsed = urlparse(self.MONGODB_URL)
        if parsed.scheme == "mongodb+srv":
            return True
        hostname = (parsed.hostname or "").lower()
        return hostname not in _LOCAL_MONGO_HOSTS

    def _build_redis_url(self, for_celery: bool = False) -> str:
        scheme = "rediss" if self.REDIS_TLS else "redis"
        auth = ""
        if self.REDIS_USERNAME or self.REDIS_PASSWORD:
            user = quote(self.REDIS_USERNAME, safe="")
            password = quote(self.REDIS_PASSWORD, safe="")
            auth = f"{user}:{password}@"
        base = f"{scheme}://{auth}{self.REDIS_HOST}:{self.REDIS_PORT}/{self.REDIS_DB}"
        if self.REDIS_TLS:
            cert_reqs = (
                _CELERY_CERT_REQS_MAP[self.REDIS_SSL_CERT_REQS]
                if for_celery
                else self.REDIS_SSL_CERT_REQS
            )
            return f"{base}?ssl_cert_reqs={cert_reqs}"
        return base

    @property
    def redis_url(self) -> str:
        """Redis URL for async redis-py client."""
        return self._build_redis_url(for_celery=False)

    @property
    def celery_broker_url(self) -> str:
        """Celery broker URL (Redis)."""
        return self._build_redis_url(for_celery=True)

    @property
    def celery_result_backend(self) -> str:
        """Celery result backend URL (Redis)."""
        return self._build_redis_url(for_celery=True)


settings = Settings()


def configure_cloudinary() -> None:
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET,
        secure=True,
    )


# Celery Configuration
# These variables are used by Celery when it loads config via config_from_object
broker_url = settings.celery_broker_url
result_backend = settings.celery_result_backend

if settings.REDIS_TLS:
    _ssl_opts = {"ssl_cert_reqs": _SSL_CERT_REQS_CONST[settings.REDIS_SSL_CERT_REQS]}
    broker_use_ssl = _ssl_opts
    redis_backend_use_ssl = _ssl_opts
else:
    broker_use_ssl = None
    redis_backend_use_ssl = None

# Celery Task Settings
task_serializer = "json"
accept_content = ["json"]
result_serializer = "json"
timezone = "UTC"
enable_utc = True

# Task execution settings
task_track_started = True
task_acks_late = True
task_reject_on_worker_lost = True
task_time_limit = 30 * 60  # 30 minutes (1800s)
task_soft_time_limit = 25 * 60  # 25 minutes (1500s)

# Result backend settings
result_expires = 3600  # Results expire after 1 hour

# Worker settings
worker_prefetch_multiplier = 1
worker_max_tasks_per_child = 1000

# Connection retry settings
broker_connection_retry_on_startup = True
broker_connection_retry = True
broker_connection_max_retries = 10
broker_pool_limit = 1  # Limit connection pool for serverless Redis

# Queue Routing
task_routes = {
    "app.core.services.celery_worker.send_email": {"queue": "emails"},
    "app.core.services.celery_worker.upload_video_task": {"queue": "media"},
    "app.core.services.celery_worker.cleanup_temp_files": {"queue": "media"},
    "app.core.services.celery_worker.cleanup_expired_stories": {"queue": "media"},
}

# Beat Schedule
beat_schedule = {
    "cleanup-temp-files-hourly": {
        "task": "app.core.services.celery_worker.cleanup_temp_files",
        "schedule": crontab(minute=0),  # Run hourly (matches expiry_time = 3600s)
    },
    "cleanup-expired-stories-minutely": {
        "task": "app.core.services.celery_worker.cleanup_expired_stories",
        "schedule": crontab(minute="*"),  # Run every minute
    },
}