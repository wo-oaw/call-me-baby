FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app/AI/interest

RUN apt-get update \
    && apt-get install --yes --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY AI/interest/requirements.txt /tmp/requirements.txt
RUN pip install -r /tmp/requirements.txt

COPY AI/interest /app/AI/interest

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
    CMD curl --fail http://127.0.0.1:8001/health/ready || exit 1

CMD ["python", "-m", "uvicorn", "topic_api:create_default_app", "--factory", "--host", "0.0.0.0", "--port", "8001", "--workers", "1"]
