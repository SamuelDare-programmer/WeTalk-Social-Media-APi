#!/usr/bin/env bash
set -euo pipefail

PROCESS_TYPE="${PROCESS_TYPE:-api}"

case "${PROCESS_TYPE}" in
  api)
    exec uvicorn app:app \
      --host 0.0.0.0 \
      --port "${PORT:-8000}" \
      --proxy-headers \
      --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}"
    ;;
  worker)
    exec celery -A app.core.services.celery_worker.c_app worker \
      --loglevel="${CELERY_LOGLEVEL:-info}" \
      -Q "${CELERY_QUEUES:-celery,emails,media}" \
      --concurrency="${CELERY_CONCURRENCY:-2}"
    ;;
  beat)
    exec celery -A app.core.services.celery_worker.c_app beat \
      --loglevel="${CELERY_LOGLEVEL:-info}"
    ;;
  all)
    echo "WARNING: PROCESS_TYPE=all is for local development only; do not use in multi-replica production." >&2
    trap 'trap - EXIT INT TERM; kill 0 2>/dev/null || true; wait 2>/dev/null || true' EXIT INT TERM
    celery -A app.core.services.celery_worker.c_app worker \
      --loglevel="${CELERY_LOGLEVEL:-info}" \
      -Q "${CELERY_QUEUES:-celery,emails,media}" \
      --concurrency="${CELERY_CONCURRENCY:-2}" &
    celery -A app.core.services.celery_worker.c_app beat \
      --loglevel="${CELERY_LOGLEVEL:-info}" &
    uvicorn app:app \
      --host 0.0.0.0 \
      --port "${PORT:-8000}" \
      --proxy-headers \
      --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}" &
    wait -n
    ;;
  *)
    echo "ERROR: Unknown PROCESS_TYPE '${PROCESS_TYPE}'. Expected one of: api, worker, beat, all." >&2
    exit 1
    ;;
esac