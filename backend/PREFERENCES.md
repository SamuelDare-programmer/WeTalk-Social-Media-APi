# Backend Development Preferences

Architectural and coding standards for the Aura FastAPI backend (`backend/app/`). Follow these conventions for all new endpoints, services, models, and tests.

## 1. Directory Structure

The backend uses a **feature-based** layout rooted at `backend/app/`. The FastAPI entry point is **`app/__init__.py`**, launched via `uvicorn app:app` (or `uvicorn app.__init__:app`).

```text
backend/
├── app/
│   ├── __init__.py             # FastAPI app factory, lifespan, health probes (/live, /ready, /health), router mounting
│   ├── core/
│   │   ├── config.py           # Pydantic Settings, URL normalization, Celery/Cloudinary config
│   │   ├── errors.py           # AuraException hierarchy and global exception handlers
│   │   ├── middleware.py       # MaxBodySizeMiddleware, SecurityHeadersMiddleware, CORSMiddleware
│   │   ├── auth/
│   │   │   ├── dependencies.py # Bearer token, current user, and WebSocket ticket dependencies
│   │   │   ├── permissions.py  # Centralized access control (can_view_user, is_blocked, require_media_owner, parse_object_id)
│   │   │   ├── rate_limit.py   # Redis-backed rate limiting dependency
│   │   │   ├── routes.py       # /api/v1/auth/users endpoints
│   │   │   ├── schemas.py      # UserCreateModel, UserSelfModel, UserPublicModel, auth request models
│   │   │   ├── service.py      # UserService (auth, refresh rotation, DSAR export, cascading erasure)
│   │   │   └── utils.py        # Argon2id hashing, JWT helpers, signed URL-safe tokens
│   │   ├── db/
│   │   │   ├── models.py       # User, UserFollows, UserBlocks, UsedToken
│   │   │   └── registry.py     # get_document_models() (all 19 Beanie models) and create_mongo_client()
│   │   ├── media/              # Validation, Cloudinary utilities, MediaService
│   │   ├── services/           # celery_worker.py, mail.py, redis.py
│   │   └── utils/              # Shared text/parsing helpers
│   ├── discovery/              # Search, explore, shorts, tags, locations
│   ├── engagement/             # Likes, comments, bookmarks, shares
│   ├── feed/                   # Personalized timeline feed
│   ├── following/              # Profiles, follow requests, blocking
│   ├── messenger/              # Conversations, messages, Redis Pub/Sub WS
│   ├── notification/           # Persisted + WebSocket notifications (90-day TTL)
│   ├── posts/                  # Posts, media upload, hydrator.py (shared batch hydration)
│   ├── stories/                # 24h stories, views, reactions
│   └── templates/              # Jinja2 email templates
└── tests/                      # pytest / pytest-asyncio test suite
```

## 2. Separation of Concerns

- **Routes (`routes.py`):** Define FastAPI `APIRouter` endpoints, enforce pagination bounds (`limit: int = Query(..., ge=1, le=50)` or `le=100`, `offset: int = Query(0, ge=0)`), inject dependencies (`get_current_user`, `rate_limit`), delegate all logic to services, and return typed Pydantic response schemas.
- **Services (`service.py` / `services.py`):** Encapsulate business logic, enforce authorization via `app/core/auth/permissions.py`, perform atomic updates where concurrency matters, and raise custom exceptions from `app/core/errors.py`.
- **Models (`models.py`):** Define Beanie `Document` classes with explicit `IndexModel` definitions and UTC-aware timestamp factories. Register every new `Document` in `app/core/db/registry.py`.
- **Schemas (`schemas.py`):** Use Pydantic v2 `BaseModel` with separate request and response models. Never include `email` in `UserPublicModel`; use `UserSelfModel` solely for `/api/v1/auth/users/me`.
- **Shared Hydration (`app/posts/hydrator.py`):** Use `hydrate_post` / `hydrate_posts` whenever returning `PostResponse` items so link resolution, privacy checks on `original_post`, author batching, and viewer `is_liked` / `is_bookmarked` flags stay consistent.

## 3. Coding Standards

- **Type Hints & Docstrings:** Annotate all function parameters and return types; add concise docstrings for public classes, helpers, and services.
- **UTC-Aware Datetimes:** Always use `datetime.now(timezone.utc)` (or a `_utc_now()` helper). Never use naive `datetime.now()` or deprecated `datetime.utcnow()`.
- **Structured Logging (No `print`):** Use `logger = logging.getLogger(__name__)` with parameterized formatting (`logger.warning("... %s", exc_type)`). Never use `print()`, and never log raw tokens, passwords, email addresses, signed URLs, or full request payloads.
- **Authorization & Privacy:** Always call `parse_object_id`, `is_blocked`, `can_view_user`, `filter_visible_owner_ids`, and `require_media_owner` from `app/core/auth/permissions.py` rather than re-implementing ad-hoc checks. Respect `is_private`, `FollowStatus.ACTIVE`, and bidirectional `UserBlocks`.
- **Error Handling & `AuraException`:** Do not raise generic `HTTPException` inside services. Subclass **`AuraException`** in `app/core/errors.py` and register its handler in `register_exceptions(app)`.
  > **Deprecation notice:** `WeTalkException` in `app/core/errors.py` is a deprecated backwards-compatibility alias for `AuraException`. Do not reference it in new code.

```python
from app.core.errors import AuraException


class ExampleDomainException(AuraException):
    """Raised when an example domain invariant is violated."""
```

- **Routers & Mounting:** Mount routers in `app/__init__.py` under `/api/v1`. Register static sub-paths (e.g., `/users/blocked`, `/posts/bookmarks`) before dynamic catch-all paths (e.g., `/users/{identifier}`, `/posts/{post_id}`).
- **Background Tasks:** Register all Celery tasks in `app/core/services/celery_worker.py` (`c_app = Celery("aura_api")`), initialize Beanie via `get_document_models()` and `create_mongo_client()` from `app/core/db/registry.py`, and always close Mongo clients in `finally:`.

## 4. Testing Conventions (`pytest`)

- Use `pytest` and `pytest-asyncio` with `httpx.AsyncClient` against the FastAPI app.
- Run tests from `backend/` with isolated local/service-container environment variables:

```bash
ENVIRONMENT=test \
MONGODB_TLS=false \
REDIS_TLS=false \
DB_NAME=aura_test \
pytest
```

- Keep tests deterministic and self-contained using synthetic fixtures (`@example.com` emails, random/dummy secrets, cleaned-up test collections). Never commit real emails, API keys, or production credentials.
- Run static checks and dependency auditing before opening a pull request:

```bash
ruff check backend/app backend/tests
mypy backend/app
pip-audit -r backend/requirements.txt
```
