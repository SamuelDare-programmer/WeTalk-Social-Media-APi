# Aura

Aura is a full-stack social media platform for posts, short-form vertical video, 24-hour ephemeral stories, real-time direct messaging, and content discovery. Built with Next.js 15 on the frontend and FastAPI, MongoDB 7, Redis 7, Celery, and Cloudinary on the backend, Aura emphasizes responsive UX, strict authorization boundaries, and GDPR / NDPA 2023 privacy-by-design defaults.

## Core Features

- **Home & Following Feed:** Chronological and personalized feeds with paginated infinite scroll, likes, nested comments, comment likes, bookmarks, and reposts/shares.
- **Shorts:** Vertical video experience with HLS streaming fallback via `hls.js`, engagement actions, and deterministic pagination.
- **Stories:** 24-hour ephemeral photo and video stories with view tracking, owner-only viewer lists, emoji reactions, and automated Celery Beat cleanup.
- **Explore & Discovery:** Search across people, hashtags, and places; trending hashtags; explore grid; suggested users; and optional Radar.io reverse geocoding.
- **Real-Time Messaging:** 1-on-1 and group conversations backed by REST endpoints and ticket-authenticated WebSockets with Redis Pub/Sub fan-out, read receipts, unread counts, pinning, and media attachments.
- **Notifications:** Real-time WebSocket and persisted alerts for likes, comments, mentions, follows, follow requests, messages, and shares with a 90-day retention TTL.
- **Profiles & Social Graph:** Public and private accounts, follow requests, bidirectional user blocking, follower removal, media galleries, and profile editing with verified email-change flows.
- **Privacy & Account Controls:** In-app data export (DSAR JSON download), password-confirmed cascading account deletion, email notification opt-out, and dedicated `/privacy` and `/terms` pages.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, Tailwind CSS, TanStack Query v5, Framer Motion, Lucide React, Axios, `hls.js`, `date-fns`, Vitest, Playwright, `pnpm` 10 |
| **Backend** | FastAPI, Python 3.12 (Docker: `python:3.12-slim`), MongoDB 7 + Beanie ODM (19 document models), Redis 7, Celery + Celery Beat, Cloudinary, `fastapi-mail` (SMTP), optional Radar.io geocoding |
| **Tooling & CI** | GitHub Actions, Ruff, mypy, `pip-audit`, pytest, ESLint, TypeScript, `pnpm audit`, Docker, Gitleaks |
| **Deployment** | Koyeb (`backend` root directory: API, worker, beat) and Vercel (`frontend` root directory) |

## Architecture & Diagrams

### System Architecture

```mermaid
flowchart LR
    User(["User Browser"])
    Web["Next.js 15 App Router"]
    API["FastAPI API (/api/v1 & WS)"]
    Mongo[("MongoDB 7 (Beanie ODM)")]
    Redis[("Redis 7 (Blocklist, Tickets, Pub/Sub & Broker)")]
    Worker["Celery Worker (Emails & Media)"]
    Beat["Celery Beat (Singleton Scheduler)"]
    Cloud["Cloudinary (Media CDN)"]
    SMTP["SMTP Mail Provider"]
    Radar["Radar.io (Optional Geocoding)"]

    User --> Web
    Web -->|"REST (Bearer JWT) & WebSockets"| API
    API --> Mongo
    API --> Redis
    API --> Cloud
    API -->|"Optional"| Radar
    Redis --> Worker
    Beat --> Redis
    Worker --> Mongo
    Worker --> Cloud
    Worker --> SMTP
```

### Core Domain Models

All 19 Beanie document models are registered centrally in `backend/app/core/db/registry.py`.

```mermaid
classDiagram
    class User {
        +ObjectId _id
        +String username
        +String email
        +String password_hash
        +String first_name
        +String last_name
        +Boolean is_verified
        +Boolean is_private
        +Int followers_count
        +Int following_count
        +Int token_version
        +String role
        +Boolean is_email_notifications_enabled
        +DateTime created_at
    }
    class Post {
        +ObjectId _id
        +String owner_id
        +String caption
        +List~String~ tags
        +List~Media~ media
        +Location location
        +Post original_post
        +Int likes_count
        +Int comments_count
        +Int share_count
        +DateTime created_at
        +DateTime updated_at
    }
    class Media {
        +ObjectId _id
        +String owner_id
        +MediaStatus status
        +MediaType file_type
        +String filename
        +String public_id
        +String view_link
        +String thumbnail_url
        +DateTime created_at
    }
    class Story {
        +ObjectId _id
        +String owner_id
        +Media media
        +String caption
        +Int views_count
        +DateTime created_at
        +DateTime expires_at
    }
    class Conversation {
        +ObjectId _id
        +List~String~ participants
        +String participants_key
        +Boolean is_group
        +String group_name
        +String last_message_preview
        +DateTime last_message_at
        +List~String~ pinned_by
    }
    class Message {
        +ObjectId _id
        +String conversation_id
        +String sender_id
        +String content
        +Media media
        +List~String~ read_by
        +DateTime created_at
    }
    class Notification {
        +ObjectId _id
        +String recipient_id
        +String actor_id
        +NotificationType type
        +String target_id
        +Dict metadata
        +Boolean is_read
        +DateTime created_at
    }

    User "1" -- "0..*" Post : creates
    Post "0..*" -- "0..*" Media : attaches
    User "1" -- "0..*" Story : shares
    Story "1" -- "1" Media : displays
    User "2..*" -- "0..*" Conversation : participates
    Conversation "1" -- "0..*" Message : contains
    User "1" -- "0..*" Notification : receives
```

### Post Creation & Media Upload Flow

```mermaid
sequenceDiagram
    actor User
    participant Client as Next.js 15 Frontend
    participant API as FastAPI Backend
    participant Worker as Celery Worker
    participant Cloud as Cloudinary
    participant DB as MongoDB 7

    User->>Client: Compose post and attach media
    alt Image upload
        Client->>API: POST /api/v1/posts/upload/image
        API->>API: Stream 30MB cap and magic-byte validation
        API->>Cloud: Upload image asset
        Cloud-->>API: Return public_id and secure_url
        API->>DB: Insert Media (status ACTIVE)
        API-->>Client: 201 Created (media_id, view_link)
    else Video upload
        Client->>API: POST /api/v1/posts/upload/video
        API->>API: Stream to .temp_uploads and validate file
        API->>DB: Insert Media (status PENDING)
        API->>Worker: Enqueue upload_video_task
        API-->>Client: 202 Accepted (media_id)
        Worker->>Cloud: upload_large (chunked video)
        Cloud-->>Worker: Return public_id and secure_url
        Worker->>DB: Update Media (status ACTIVE, thumbnail_url)
    end
    Client->>API: POST /api/v1/posts/ (caption, media_ids, tags, location)
    API->>API: Verify media ownership and parse ObjectIds
    API->>DB: Insert Post and update hashtags
    API-->>Client: 201 Created (PostResponse)
```

### Ticket-Authenticated WebSocket Flow

```mermaid
sequenceDiagram
    actor User
    participant Client as Next.js 15 Frontend
    participant API as FastAPI Backend
    participant Redis as Redis 7

    User->>Client: Open Messages or Notifications
    Client->>API: POST /api/v1/auth/users/ws-ticket (Bearer JWT)
    API->>Redis: SET ws_ticket (TTL 60s)
    API-->>Client: 200 OK (ticket, expires_in)
    Client->>API: WS /api/v1/conversations/ws?ticket=...
    API->>API: Validate Origin against CORS allowlist
    API->>Redis: GETDEL ws_ticket (single-use)
    Redis-->>API: user_id
    API-->>Client: 101 Switching Protocols
    API->>Redis: Pub/Sub fan-out for messages and alerts
    Redis-->>API: Event payload
    API-->>Client: Push real-time JSON frame
```

### Story Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Uploading : User selects media
    Uploading --> Active : Media saved with 24h expires_at
    Active --> Expired : 24 hours elapsed
    Active --> Deleted : Owner calls DELETE /api/v1/stories/{id}
    Expired --> Purged : Celery Beat deletes views, reactions, Cloudinary, Media, and Story
    Deleted --> [*]
    Purged --> [*]
```

## API Summary (`/api/v1`)

Interactive OpenAPI documentation is available at `/docs` and `/redoc` outside `ENVIRONMENT=production`.

### Root Health Probes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/live` | Liveness probe (returns `200 {"status": "ok"}`) |
| `GET` | `/ready` | Readiness probe checking MongoDB and Redis connectivity (`200` / `503`) |
| `GET` | `/health` | MongoDB ping health check (`200` / `503`) |

### Versioned Routers

| Group | Base Prefix | Key Endpoints |
| --- | --- | --- |
| **Auth & Account** | `/api/v1/auth/users` | `POST /signup`, `POST /login`, `POST /resend-verification`, `POST /update-unverified-email`, `POST /refresh-token`, `POST /logout`, `POST /ws-ticket`, `GET /me`, `PUT /me`, `GET /me/export`, `DELETE /me`, `POST /email/change-request`, `GET /email/change-confirm/{token}`, `GET /verify/{token}`, `POST /password_reset`, `GET /password_reset/confirm/{token}`, `POST /password_reset/confirm`, `GET /{identifier}` |
| **Feed** | `/api/v1/feed` | `GET /timeline` |
| **Users & Social Graph** | `/api/v1/users` | `GET /blocked`, `GET /requests/pending`, `POST /requests/{request_id}/action`, `DELETE /followers/{follower_id}`, `GET /{identifier}`, `GET /{user_id}/followers`, `GET /{user_id}/following`, `POST /{user_id}/follow`, `DELETE /{user_id}/follow`, `POST /{user_id}/block`, `DELETE /{user_id}/block` |
| **Posts & Media** | `/api/v1/posts` | `POST /upload/image`, `POST /upload/video`, `POST /`, `GET /`, `GET /medialist` (admin only), `GET /media/user/{user_id}`, `GET /user/{user_id}`, `GET /user/{user_id}/likes`, `GET /{post_id}`, `PUT /{post_id}`, `DELETE /{post_id}` |
| **Engagement** | `/api/v1/posts` | `POST/DELETE /{post_id}/likes`, `POST /{post_id}/comments`, `GET /{post_id}/comments`, `DELETE /comments/{comment_id}`, `POST/DELETE /comments/{comment_id}/likes`, `POST/DELETE /{post_id}/bookmark`, `GET /bookmarks`, `POST /{post_id}/share` |
| **Discovery** | `/api/v1/discovery` | `GET /search`, `GET /suggestions`, `GET /trending`, `GET /places/{location_id}`, `GET /tags/{tag_name}`, `GET /geocode/reverse`, `POST /places/custom`, `GET /explore`, `GET /shorts` |
| **Stories** | `/api/v1/stories` | `POST /`, `GET /feed`, `POST /{story_id}/view`, `GET /{story_id}/viewers`, `POST /{story_id}/react`, `GET /{story_id}/reactions`, `DELETE /{story_id}` |
| **Messenger** | `/api/v1/conversations` | `POST /`, `GET /`, `GET /{conversation_id}/messages`, `POST /{conversation_id}/messages`, `POST /{conversation_id}/read`, `PATCH /{conversation_id}/pin`, `DELETE /{conversation_id}`, `DELETE /{conversation_id}/messages/{message_id}`, `WS /ws` |
| **Notifications** | `/api/v1/notifications` | `GET ""`, `PATCH /{notification_id}/read`, `POST /read-all`, `DELETE /{notification_id}`, `WS /ws` |

## Security & Privacy (GDPR / NDPA 2023)

- **Authentication & Token Hygiene:** Argon2id password hashing (`pwdlib`), constant-time dummy verification on unknown users, JWT Bearer tokens (`HS256` or `RS256`) with `token_version` invalidation, single-use refresh token rotation, Redis JTI revocation blocklist (`REDIS_FAIL_CLOSED=true` by default), and Redis-backed per-route rate limiting.
- **WebSocket Security:** Short-lived (60s), single-use tickets issued by `POST /api/v1/auth/users/ws-ticket` and atomically consumed via Redis `GETDEL`, avoiding long-lived JWTs in WebSocket query strings; `Origin` header checked against `settings.cors_origins`; frame size and per-user connection caps enforced.
- **Strict CORS & Security Headers:** Wildcard `*` origins are rejected when credentials are enabled. Backend responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS in staging/production. The frontend applies a strict CSP derived from `NEXT_PUBLIC_API_URL` in `frontend/next.config.mjs`.
- **Upload Hardening:** Streaming 30 MB upload cap (`413`), `MaxBodySizeMiddleware` (35 MB), MIME and magic-byte inspection, and UUID-generated filenames.
- **Data Minimization & Public Schema Split:** `UserPublicModel` omits `email`; `UserSelfModel` is returned exclusively on `/api/v1/auth/users/me`. Password reset redirects pass tokens via URL `#fragment` without exposing `?email=` in query logs.
- **Centralized Authorization:** `can_view_user`, `is_blocked`, `filter_visible_owner_ids`, and `require_media_owner` in `backend/app/core/auth/permissions.py` uniformly enforce `is_private` accounts, active follow status, and bidirectional blocks.
- **Data Subject Rights:**
  - **Access & Portability:** `GET /api/v1/auth/users/me/export` downloads a JSON archive of the authenticated user's data (`Cache-Control: no-store`).
  - **Erasure:** `DELETE /api/v1/auth/users/me` performs password-confirmed cascading deletion across user records, content, relationships, and media assets.
  - **Retention & Consent:** Notifications expire automatically after 90 days; expired stories are purged by Celery Beat (with a 24-hour MongoDB TTL safety buffer); signup enforces explicit `13+` and Privacy/Terms consent linking to `/privacy` and `/terms`.
- **Zero Third-Party Avatar Leaks:** Missing avatars render locally using `<UserAvatar>` initials instead of sending usernames or visitor IPs to external avatar services.

## Quickstart

### Clone the Repository

```bash
git clone https://github.com/SamuelDare-programmer/WeTalk-Social-Media-APi.git
cd WeTalk-Social-Media-APi
```

### Option 1: Docker Compose

Start MongoDB 7, Redis 7, `backend-api`, `celery-worker`, `celery-beat`, and the Next.js `frontend`:

```bash
docker compose up --build
```

To build just the backend container image directly:

```bash
docker build -t aura-backend ./backend
```

### Option 2: Local Development

**Backend** (requires local MongoDB 7 and Redis 7):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Edit .env with local MongoDB, Redis (REDIS_TLS=false locally), SMTP, and Cloudinary values
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Run Celery worker and Beat scheduler in separate terminals from `backend/`:

```bash
celery -A app.core.services.celery_worker.c_app worker --loglevel=info --pool=solo
celery -A app.core.services.celery_worker.c_app beat --loglevel=info
```

**Frontend** (requires Node.js 22 and `pnpm` 10.17.1):

```bash
cd frontend
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Visit `http://localhost:3000` (API docs at `http://localhost:8000/docs`).

## Testing & Verification

### Backend

From the repository root (with `requirements-dev.txt` installed):

```bash
ruff check backend/app backend/tests
mypy --config-file backend/pyproject.toml backend/app
pip-audit -r backend/requirements.txt
```

Run the test suite from `backend/` with MongoDB and Redis running:

```bash
cd backend
ENVIRONMENT=test MONGODB_TLS=false REDIS_TLS=false pytest
```

### Frontend

From `frontend/`:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm audit --prod --audit-level=high
pnpm build
```

For end-to-end Playwright smoke checks, see [frontend/README.md](frontend/README.md). For production deployment instructions, see [DEPLOYMENT.md](DEPLOYMENT.md).
