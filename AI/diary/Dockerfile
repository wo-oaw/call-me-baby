FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY AI/diary/requirements.txt /tmp/requirements.txt
RUN pip install -r /tmp/requirements.txt

COPY AI/diary /app/AI/diary

EXPOSE 8002

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
    CMD curl --fail http://127.0.0.1:8002/health/ready || exit 1

CMD ["python", "-m", "uvicorn", "AI.diary.api:app", "--host", "0.0.0.0", "--port", "8002", "--workers", "1"]
