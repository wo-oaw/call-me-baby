"""Spring 내부 호출용 실시간 토픽 FastAPI를 구성"""

from __future__ import annotations

import os
from collections.abc import Callable
from hmac import compare_digest
from typing import Annotated, Any, Literal, Protocol

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Path,
    Query,
    Request,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from redis import Redis
from redis.exceptions import RedisError

from hybrid_interest_extractor import HybridInterestExtractor
from question_service import QuestionPoolExhaustedError
from redis_topic_session import RedisTopicSessionManager
from topic_pipeline import TopicPipeline


class TopicSessionService(Protocol):
    """FastAPI가 사용하는 세션 서비스 동작을 정의"""

    def process_event(self, event: dict, active_interests: list[dict]) -> dict: ...

    def mark_prompted(self, **kwargs: Any) -> dict: ...

    def record_decision(self, **kwargs: Any) -> dict: ...

    def generate_questions(self, **kwargs: Any) -> dict: ...

    def get_snapshot(self, call_room_id: int, child_id: int) -> dict: ...

    def delete_session(self, call_room_id: int, child_id: int) -> bool: ...

    def health_check(self) -> bool: ...


class ApiModel(BaseModel):
    """알 수 없는 필드를 거절하는 내부 API 공통 모델"""

    model_config = ConfigDict(
        extra="forbid",
        populate_by_name=True,
        str_strip_whitespace=True,
    )


class ActiveInterestRequest(ApiModel):
    interest_id: int = Field(alias="interestId", gt=0)
    interest_key: str | None = Field(
        default=None,
        alias="interestKey",
        min_length=1,
        max_length=128,
    )
    name: str = Field(min_length=1, max_length=100)
    category: str | None = Field(default=None, max_length=100)


class FinalChildSttRequest(ApiModel):
    schema_version: Literal["1.0"] = Field(alias="schemaVersion")
    event_id: str = Field(alias="eventId", min_length=1, max_length=128)
    call_room_id: int = Field(alias="callRoomId", gt=0)
    child_id: int = Field(alias="childId", gt=0)
    utterance_index: int = Field(alias="utteranceIndex", ge=0)
    speaker: Literal["CHILD"]
    is_final: Literal[True] = Field(alias="isFinal")
    text: str = Field(min_length=1, max_length=2000)


class AnalyzeEventRequest(ApiModel):
    event: FinalChildSttRequest
    active_interests: list[ActiveInterestRequest] = Field(
        default_factory=list,
        alias="activeInterests",
        max_length=100,
    )


class PromptExposedRequest(ApiModel):
    child_id: int = Field(alias="childId", gt=0)
    prompt_id: str = Field(alias="promptId", min_length=1, max_length=128)
    topic_key: str = Field(alias="topicKey", min_length=1, max_length=128)
    source_event_id: str = Field(
        alias="sourceEventId",
        min_length=1,
        max_length=128,
    )


class ParentDecisionRequest(ApiModel):
    child_id: int = Field(alias="childId", gt=0)
    prompt_id: str = Field(alias="promptId", min_length=1, max_length=128)
    decision_id: str = Field(
        alias="decisionId",
        min_length=1,
        max_length=128,
    )
    decision: Literal["CONTINUE", "SKIP"]


class QuestionGenerationRequest(ApiModel):
    child_id: int = Field(alias="childId", gt=0)
    prompt_id: str = Field(alias="promptId", min_length=1, max_length=128)
    question_set_id: str = Field(
        alias="questionSetId",
        min_length=1,
        max_length=128,
    )
    count: int = Field(default=3, ge=2, le=3)


def _success(data: Any) -> dict[str, Any]:
    return {"success": True, "data": data, "error": None}


def _error(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {
        "success": False,
        "data": None,
        "error": {"code": code, "message": message, "details": details},
    }


def _api_key_dependency(expected_key: str) -> Callable[..., None]:
    """Spring과 AI 사이의 고정 시간 비교 인증을 적용"""

    def verify(
        provided_key: Annotated[
            str | None,
            Header(alias="X-Internal-Api-Key"),
        ] = None,
    ) -> None:
        if provided_key is None or not compare_digest(provided_key, expected_key):
            raise HTTPException(status_code=401, detail="internal API key is invalid")

    return verify


def create_app(
    service: TopicSessionService,
    *,
    internal_api_key: str,
    enable_docs: bool = False,
) -> FastAPI:
    """주입된 세션 서비스로 테스트 가능한 FastAPI 앱을 생성"""
    if not isinstance(internal_api_key, str) or len(internal_api_key) < 32:
        raise ValueError("internal_api_key must contain at least 32 characters")

    app = FastAPI(
        title="CallMeBaby Topic AI",
        version="1.0.0",
        docs_url="/docs" if enable_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if enable_docs else None,
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request,
        error: RequestValidationError,
    ) -> JSONResponse:
        del request
        # 원문 STT가 오류 응답에 섞이지 않도록 입력값은 제외
        details = [
            {
                "location": list(item["loc"]),
                "message": item["msg"],
                "type": item["type"],
            }
            for item in error.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=_error("VALIDATION_ERROR", "request validation failed", details),
        )

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException) -> JSONResponse:
        del request
        return JSONResponse(
            status_code=error.status_code,
            content=_error("UNAUTHORIZED", str(error.detail)),
        )

    @app.exception_handler(ValueError)
    async def domain_error(request: Request, error: ValueError) -> JSONResponse:
        del request
        return JSONResponse(
            status_code=400,
            content=_error("INVALID_TOPIC_SESSION_REQUEST", str(error)),
        )

    @app.exception_handler(RedisError)
    async def redis_error(request: Request, error: RedisError) -> JSONResponse:
        del request, error
        return JSONResponse(
            status_code=503,
            content=_error("TOPIC_SESSION_STORE_UNAVAILABLE", "Redis is unavailable"),
        )

    @app.exception_handler(QuestionPoolExhaustedError)
    async def question_pool_exhausted(
        request: Request,
        error: QuestionPoolExhaustedError,
    ) -> JSONResponse:
        del request, error
        return JSONResponse(
            status_code=409,
            content=_error(
                "QUESTION_POOL_EXHAUSTED",
                "no unused questions are available",
            ),
        )

    @app.exception_handler(RuntimeError)
    async def runtime_error(request: Request, error: RuntimeError) -> JSONResponse:
        del request, error
        return JSONResponse(
            status_code=503,
            content=_error(
                "TOPIC_SESSION_STORE_UNAVAILABLE",
                "topic session store is unavailable",
            ),
        )

    @app.get("/health/live")
    def liveness() -> dict[str, Any]:
        return _success({"status": "UP"})

    @app.get("/health/ready")
    def readiness() -> Any:
        if not service.health_check():
            return JSONResponse(
                status_code=503,
                content=_error("NOT_READY", "Redis is unavailable"),
            )
        return _success({"status": "UP"})

    auth = _api_key_dependency(internal_api_key)
    router = APIRouter(
        prefix="/internal/ai/topic-sessions",
        dependencies=[Depends(auth)],
    )

    @router.post("/events")
    def analyze_event(request: AnalyzeEventRequest) -> dict[str, Any]:
        event = request.event.model_dump(by_alias=True)
        active_interests = [
            interest.model_dump(by_alias=True, exclude_none=True)
            for interest in request.active_interests
        ]
        return _success(service.process_event(event, active_interests))

    @router.post("/{call_room_id}/prompts")
    def expose_prompt(
        request: PromptExposedRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        return _success(
            service.mark_prompted(
                call_room_id=call_room_id,
                child_id=request.child_id,
                prompt_id=request.prompt_id,
                topic_key=request.topic_key,
                source_event_id=request.source_event_id,
            )
        )

    @router.post("/{call_room_id}/decisions")
    def record_decision(
        request: ParentDecisionRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        return _success(
            service.record_decision(
                call_room_id=call_room_id,
                child_id=request.child_id,
                prompt_id=request.prompt_id,
                decision_id=request.decision_id,
                decision=request.decision,
            )
        )

    @router.post("/{call_room_id}/questions")
    def generate_questions(
        request: QuestionGenerationRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        return _success(
            service.generate_questions(
                call_room_id=call_room_id,
                child_id=request.child_id,
                prompt_id=request.prompt_id,
                question_set_id=request.question_set_id,
                count=request.count,
            )
        )

    @router.get("/{call_room_id}")
    def get_session(
        call_room_id: Annotated[int, Path(gt=0)],
        child_id: Annotated[int, Query(alias="childId", gt=0)],
    ) -> dict[str, Any]:
        return _success(service.get_snapshot(call_room_id, child_id))

    @router.delete("/{call_room_id}")
    def delete_session(
        call_room_id: Annotated[int, Path(gt=0)],
        child_id: Annotated[int, Query(alias="childId", gt=0)],
    ) -> dict[str, Any]:
        return _success(
            {"deleted": service.delete_session(call_room_id, child_id)}
        )

    app.include_router(router)
    return app


def create_default_app() -> FastAPI:
    """환경 변수로 Redis·모델·인증 설정을 읽어 운영 앱을 생성"""
    redis_url = os.getenv("AI_REDIS_URL", "redis://localhost:6379/0")
    internal_api_key = os.getenv("AI_INTERNAL_API_KEY", "")
    ttl_seconds = int(os.getenv("AI_TOPIC_SESSION_TTL_SECONDS", "7200"))
    cooldown_seconds = float(os.getenv("AI_TOPIC_COOLDOWN_SECONDS", "120"))
    model_device = os.getenv("AI_MODEL_DEVICE", "cpu")
    enable_docs = os.getenv("AI_ENABLE_DOCS", "false").lower() == "true"

    redis_client = Redis.from_url(
        redis_url,
        decode_responses=True,
        socket_connect_timeout=2,
        socket_timeout=2,
    )
    extractor = HybridInterestExtractor(device=model_device)
    # 카탈로그 벡터를 미리 생성
    extractor.semantic_retriever.warm_up()
    pipeline = TopicPipeline(extractor=extractor)
    service = RedisTopicSessionManager(
        redis_client,
        pipeline,
        session_ttl_seconds=ttl_seconds,
        cooldown_seconds=cooldown_seconds,
    )
    return create_app(
        service,
        internal_api_key=internal_api_key,
        enable_docs=enable_docs,
    )
