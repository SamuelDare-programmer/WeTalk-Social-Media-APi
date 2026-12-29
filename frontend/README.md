# Aura Frontend

Next.js 15 App Router frontend for **Aura**, built with React 19, Tailwind CSS, TanStack Query v5, Framer Motion, and `pnpm` (`10.17.1`).

## Prerequisites

- Node.js 22+
- `pnpm` 10.17.1 (`corepack enable` or `npm install -g pnpm@10.17.1`)
- Running Aura FastAPI backend (default `http://localhost:8000/api/v1`)

## Setup

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
```

### Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | No (dev) / Yes (prod) | `http://localhost:8000/api/v1` | Base REST API URL (no trailing slash). Also used by `next.config.mjs` to build CSP origins. |
| `API_PROXY_TARGET` | No | unset | Optional server-side proxy/rewrite target when routing API requests through Next.js. |
| `NEXT_PUBLIC_WS_URL` | No | derived | Optional explicit WebSocket base URL override. By default, `src/api/config.ts` derives `ws://` or `wss://` directly from `NEXT_PUBLIC_API_URL`. |

## Available Scripts

| Script | Command | Description |
| --- | --- | --- |
| `pnpm dev` | `next dev` | Start the local development server on `http://localhost:3000`. |
| `pnpm build` | `next build` | Create a production build. |
| `pnpm start` | `next start` | Run the compiled production server (also aliased as `pnpm preview`). |
| `pnpm lint` | `eslint .` | Run ESLint across the frontend workspace. |
| `pnpm typecheck` | `tsc --noEmit` | Run TypeScript type checking without emitting files. |
| `pnpm test` | `vitest run` | Execute unit tests with Vitest. |

## Playwright Smoke Tests

End-to-end smoke specs live in `tests/` (`tests/smoke.spec.ts`, configured by `playwright.config.ts`).

1. Install Playwright Chromium once (from `frontend/`):

   ```bash
   pnpm exec playwright install chromium
   ```

2. Ensure the Aura frontend (`http://localhost:3000`) is running (and backend for optional authenticated assertions using `E2E_USERNAME` / `E2E_PASSWORD`), then execute:

   ```bash
   pnpm exec playwright test tests/smoke.spec.ts
   ```

Generated `audit_*.png` screenshots, `test-results/`, and Playwright reports are ignored by the root `.gitignore`.

## Project Structure

- `app/(auth)/` — Login, signup, forgot-password, and password-reset confirmation routes.
- `app/(main)/` — Authenticated app routes (home feed, timeline, explore, shorts, create post/story, messages, notifications, relationships, profile, edit profile).
- `app/privacy/` & `app/terms/` — Static legal and privacy notice pages.
- `src/api/` — Axios client (`axios.ts` with single-flight refresh rotation) and URL/WebSocket config (`config.ts`).
- `src/context/` — Auth, theme, and video playback contexts.
- `src/components/` — Reusable UI primitives (`UserAvatar`, `Dialog`, `ToastProvider`) and feature components.
- `src/views/` — Client view components rendered by App Router pages.
- `next.config.mjs` — Strict security headers and CSP configuration.
