# Deployment Guide

Aura is deployed using a split cloud topology:

- **Backend (API, Worker, Beat):** Koyeb (Root Directory: `backend`, Docker build)
- **Frontend (Next.js 15):** Vercel (Root Directory: `frontend`)
- **Data & Media Services:** MongoDB Atlas (MongoDB 7+), managed Redis 7+ with TLS (e.g., Upstash or Redis Cloud), Cloudinary, SMTP provider, and optional Radar.io geocoding

## Backend Environment Variables

All settings are validated at startup in `backend/app/core/config.py` (template in `backend/.env.example`).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `ENVIRONMENT` | No | `development` | `development`, `staging`, `production`, or `test`. Disables `/docs`, `/redoc`, and `/openapi.json` when set to `production`. |
| `FRONTEND_DOMAIN_NAME` | Yes | — | Frontend base URL (normalized by `_normalize_base_url`). Used for email/reset redirects and automatically included in CORS origins. |
| `DOMAIN_NAME` | Yes | — | Backend base URL (normalized by `_normalize_base_url`). |
| `CORS_ALLOWED_ORIGINS` | No | `""` | Comma-separated additional allowed origins. Wildcard `*` is rejected because credentials are enabled. |
| `MONGODB_URL` | Yes | — | MongoDB connection string (`mongodb+srv://...` or `mongodb://...`). |
| `MONGODB_TLS` | No | auto | Optional `true`/`false` override. When unset, TLS is auto-enabled for `mongodb+srv` and non-local hosts using `certifi.where()`. |
| `DB_NAME` | Yes | — | Database name (e.g., `aura`). |
| `SECRET_KEY` | Yes | — | Cryptographically random signing secret (must be at least 32 characters outside `ENVIRONMENT=test`). |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm (`HS256` or `RS256`). |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` | Access token lifetime in minutes. |
| `REFRESH_TOKEN_EXPIRE_MINUTES` | No | `10080` | Refresh token lifetime in minutes (7 days). |
| `JTI_EXPIRY` | No | `604800` | Default Redis JTI blocklist TTL in seconds (7 days). |
| `URL_SAFE_SERIALIZER_SALT` | Yes | — | Random salt for signed email verification, password reset, email change, and fallback WS tokens. |
| `REDIS_HOST` | Yes | — | Redis hostname. |
| `REDIS_PORT` | Yes | — | Redis port (commonly `6379`). |
| `REDIS_USERNAME` | No | `""` | Redis ACL username (if required). |
| `REDIS_PASSWORD` | No | `""` | Redis password. |
| `REDIS_DB` | No | `0` | Redis database index. |
| `REDIS_TLS` | No | `true` | Enable `rediss://` TLS connections. Set `false` only for local plaintext Redis. |
| `REDIS_SSL_CERT_REQS` | No | `required` | TLS certificate verification mode when `REDIS_TLS=true`: `required`, `optional`, or `none`. |
| `REDIS_FAIL_CLOSED` | No | `true` | Reject blocklist/rate-limit checks if Redis is unreachable. Keep `true` in staging and production. |
| `MAIL_SERVER` | Yes | — | SMTP server hostname. |
| `MAIL_PORT` | Yes | — | SMTP server port (e.g., `465` for SSL/TLS or `587` for STARTTLS). |
| `MAIL_USERNAME` | No | `""` | SMTP authentication username. |
| `MAIL_PASSWORD` | No | `""` | SMTP authentication password. |
| `MAIL_FROM` | Yes | — | Sender email address. |
| `MAIL_FROM_NAME` | No | `Aura` | Sender display name. |
| `MAIL_STARTTLS` | No | `false` | Enable SMTP STARTTLS. |
| `MAIL_SSL_TLS` | No | `true` | Enable implicit SMTP SSL/TLS. |
| `USE_CREDENTIALS` | No | `true` | Authenticate with SMTP server. |
| `VALIDATE_CERTS` | No | `true` | Validate SMTP TLS certificates. |
| `CLOUDINARY_CLOUD_NAME` | Yes | — | Cloudinary cloud name. |
| `CLOUDINARY_API_KEY` | Yes | — | Cloudinary API key. |
| `CLOUDINARY_API_SECRET` | Yes | — | Cloudinary API secret. |
| `RADAR_SECRET_KEY` | No | unset | Optional Radar.io secret key enabling place autocomplete and reverse geocoding. |
| `MAX_UPLOAD_SIZE_BYTES` | No | `31457280` | Maximum media upload size in bytes (30 MiB). |
| `MAX_BODY_SIZE_BYTES` | No | `36700160` | Maximum HTTP request body size enforced by `MaxBodySizeMiddleware` (35 MiB). |
| `PROCESS_TYPE` | No | `api` | Runtime mode handled by `backend/start.sh`: `api`, `worker`, `beat` (or `all` for local dev only). |
| `PORT` | No | `8000` | Port bound by `uvicorn` when `PROCESS_TYPE=api` (also used by the Dockerfile `HEALTHCHECK`). |
| `FORWARDED_ALLOW_IPS` | No | `127.0.0.1` | Trusted proxy IP list passed to `uvicorn --forwarded-allow-ips`. |
| `CELERY_QUEUES` | No | `celery,emails,media` | Comma-separated queues consumed by `PROCESS_TYPE=worker`. |
| `CELERY_CONCURRENCY` | No | `2` | Worker concurrency when `PROCESS_TYPE=worker`. |
| `CELERY_LOGLEVEL` | No | `info` | Celery log level for `worker` and `beat`. |

### URL Normalization Contract (`_normalize_base_url`)

`FRONTEND_DOMAIN_NAME` and `DOMAIN_NAME` are normalized via `_normalize_base_url` in `backend/app/core/config.py`:

1. Leading/trailing whitespace and trailing `/` characters are stripped.
2. Values already starting with `http://` or `https://` are preserved as-is.
3. Bare hostnames default to `http://` only for `localhost`, `127.0.0.1`, and `0.0.0.0`; all other hosts default to `https://`.
4. `_extract_origin` strips paths when building `settings.cors_origins`, deduplicates entries from `CORS_ALLOWED_ORIGINS`, appends `frontend_base_url`'s origin, and raises a `ValueError` if `*` is present.

## Backend Deployment (Koyeb)

1. Connect your GitHub repository to Koyeb.
2. Set **Root Directory** to `backend` and build using `backend/Dockerfile` (`python:3.12-slim`, entrypoint `./start.sh`, runs as non-root `appuser`).
3. Provision the environment variables listed above across three split services sharing the same MongoDB, Redis, SMTP, and Cloudinary configuration:

| Service | `PROCESS_TYPE` | Command (via `./start.sh`) | Scaling |
| --- | --- | --- | --- |
| **API** | `api` | `uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers` | Scale horizontally (WebSockets fan out via Redis Pub/Sub) |
| **Worker** | `worker` | `celery -A app.core.services.celery_worker.c_app worker -Q celery,emails,media --concurrency=2` | Scale as needed for email & media throughput |
| **Beat** | `beat` | `celery -A app.core.services.celery_worker.c_app beat --loglevel=info` | **Singleton — exactly 1 instance** to avoid duplicate scheduled jobs |

> Note: Never use `PROCESS_TYPE=all` in multi-replica production. Also note that queued video uploads (`upload_video_task`) read from `.temp_uploads/`; when `api` and `worker` run in separate containers, mount a shared volume for `.temp_uploads/` or use shared storage for async video processing.

### Health Checks

Configure Koyeb HTTP health checks against the FastAPI root probes:

- **Liveness:** `GET /live` — returns `200 {"status": "ok"}` when the process is responsive.
- **Readiness:** `GET /ready` — pings MongoDB and Redis; returns `200 {"status": "ok", "checks": {"mongodb": "ok", "redis": "ok"}}` or `503` if either dependency is unhealthy.
- **MongoDB-only check:** `GET /health` — returns `200 {"status": "ok"}` or `503`.

## Frontend Deployment (Vercel)

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `frontend`. Vercel detects Next.js 15 and `pnpm@10.17.1` automatically.
3. Configure environment variables:
   - `NEXT_PUBLIC_API_URL` (required): Public backend API base URL including `/api/v1`, e.g., `https://your-api.koyeb.app/api/v1`.
   - `API_PROXY_TARGET` (optional): Upstream backend origin if you route `/api/*` requests through a server-side proxy or Next.js rewrite.
   - `NEXT_PUBLIC_WS_URL` (optional): Explicit WebSocket base URL if terminating WebSockets on a separate host. By default, `frontend/src/api/config.ts` derives `ws://` or `wss://` automatically from `NEXT_PUBLIC_API_URL`.
4. Deploy. `frontend/next.config.mjs` automatically builds the `Content-Security-Policy` header (including `img-src`, `media-src`, and `connect-src`) using `NEXT_PUBLIC_API_URL`.

## Post-Deployment Verification

1. Confirm `FRONTEND_DOMAIN_NAME` and `CORS_ALLOWED_ORIGINS` on Koyeb match your exact Vercel production (and any custom) origin(s) with no wildcard `*`.
2. Confirm `NEXT_PUBLIC_API_URL` on Vercel matches your Koyeb API URL ending in `/api/v1` and uses `https://`.
3. Verify `GET https://your-api.koyeb.app/ready` returns `200` with both `mongodb` and `redis` reporting `"ok"`.
4. Verify `/docs` returns `404` when `ENVIRONMENT=production`.
5. Confirm only **one** Celery Beat instance is running and that `cleanup-expired-stories-minutely` and `cleanup-temp-files-hourly` execute cleanly in logs.
6. Test signup/verification email redirects, password reset `#fragment` redirects, media upload, and WebSocket messaging/notifications end to end.
