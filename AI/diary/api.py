"""그림일기 내부 API"""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from hmac import compare_digest
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException

from .models import (
    DiaryGenerationRequest,
    DiaryGenerationResponse,
    HealthResponse,
)
from .provider import OpenAICompatibleConfig, OpenAICompatibleProvider
from .service import DiaryGenerationService


def _required_api_key() -> str:
    """내부 API 키 조회"""
    key = os.getenv("AI_INTERNAL_API_KEY", "")
    if len(key) < 32:
        raise RuntimeError("AI_INTERNAL_API_KEY must contain at least 32 characters")
    return key


def verify_internal_api_key(
    api_key: Annotated[str | None, Header(alias="X-Internal-Api-Key")] = None,
) -> None:
    """내부 API 키 검증"""
    if api_key is None or not compare_digest(api_key, _required_api_key()):
        raise HTTPException(status_code=401, detail="internal API key is invalid")


def create_app(
    service: DiaryGenerationService | None = None,
) -> FastAPI:
    """FastAPI 앱 생성"""
    provider = OpenAICompatibleProvider(OpenAICompatibleConfig.from_env())
    diary_service = service or DiaryGenerationService(provider)
    warmup_required = (
        service is None
        and provider.config.provider_mode == "local"
        and os.getenv("DIARY_LLM_WARMUP_ON_START", "true").lower() == "true"
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        """로컬 모델 워밍업"""
        if warmup_required:
            provider.warmup()
        yield

    app = FastAPI(
        title="CallMeBaby Diary AI",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.post(
        "/internal/ai/diaries/generate",
        response_model=DiaryGenerationResponse,
        dependencies=[Depends(verify_internal_api_key)],
    )
    def generate_diary(request: DiaryGenerationRequest) -> DiaryGenerationResponse:
        """그림일기 생성"""
        return DiaryGenerationResponse(data=diary_service.generate(request))

    @app.get("/health/live", response_model=HealthResponse)
    def liveness() -> HealthResponse:
        """프로세스 상태 확인"""
        return HealthResponse(status="UP", model=diary_service.provider.model_name)

    @app.get("/health/ready", response_model=HealthResponse)
    def readiness() -> HealthResponse:
        """모델 준비 상태 확인"""
        ready = diary_service.provider.health_check()
        if not ready:
            raise HTTPException(status_code=503, detail="diary model is not ready")
        return HealthResponse(status="UP", model=diary_service.provider.model_name)

    return app


app = create_app()
