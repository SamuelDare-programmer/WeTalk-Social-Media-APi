# Build Context: backend/
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /code

# Create non-root user and group
RUN addgroup --system appgroup && adduser --system --ingroup appgroup appuser

# Install system dependencies for SSL/TLS
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Prepare app and temporary upload directories with non-root ownership
RUN mkdir -p /code/.temp_uploads && chown appuser:appgroup /code /code/.temp_uploads

# Copy and install Python dependencies
COPY --chown=appuser:appgroup requirements.txt .
RUN pip install -r requirements.txt

# Copy application code and entrypoint script
COPY --chown=appuser:appgroup app ./app
COPY --chown=appuser:appgroup start.sh .
RUN chmod +x /code/start.sh

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/live', timeout=3)" || exit 1

USER appuser

CMD ["./start.sh"]