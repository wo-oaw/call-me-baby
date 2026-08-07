"""Spring 내부 호출용 실시간 토픽 FastAPI를 구성"""

from __future__ import annotations

import json
import logging
import os
from collections.abc import Callable
from hmac import compare_digest
from time import perf_counter
from typing import Annotated, Any, Literal, Protocol
from uuid import uuid4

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


logger = logging.getLogger("uvicorn.error.callmebaby.interest")


def _log(level: int, event: str, **fields: Any) -> None:
    """운영 도구용 JSON 로그 생성"""
    logger.log(
        level,
        json.dumps(
            {"event": event, **fields},
            ensure_ascii=False,
            separators=(",", ":"),
        ),
    )


def _similarity_band(similarity: Any) -> str:
    """의미 유사도 구간 분류"""
    if not isinstance(similarity, (int, float)):
        return "NONE"
    if similarity >= 0.70:
        return "HIGH"
    if similarity >= 0.60:
        return "MEDIUM"
    return "LOW"


def _topic_log_fields(topic: dict[str, Any]) -> dict[str, Any]:
    """실시간 토픽 진단 필드 구성"""
    evidence = topic.get("evidence", {})
    cooldown = topic.get("cooldown", {})
    similarity = evidence.get("semanticSimilarity")
    match_types = topic.get("matchTypes", [])
    return {
        "topicKey": topic.get("topicKey"),
        "topicName": topic.get("topicName"),
        "matchTypes": match_types,
        "directMatch": bool(
            {"STRONG_DIRECT", "CONTEXT_REQUIRED", "DIRECT"}
            & set(match_types)
        ),
        "semanticSimilarity": similarity,
        "semanticSimilarityBand": _similarity_band(similarity),
        "top1Similarity": evidence.get("top1Similarity"),
        "top2Similarity": evidence.get("top2Similarity"),
        "top1Top2Margin": evidence.get("top1Top2Margin"),
        "accumulatedUtteranceCount": evidence.get(
            "accumulatedUtteranceCount"
        ),
        "eligible": bool(topic.get("realtimePromptEligible")),
        "eligibilityReason": topic.get("realtimeEligibilityReason"),
        "cooldownRemainingSeconds": cooldown.get("remainingSeconds"),
        "relationToActive": topic.get("relationToActive"),
        "preference": topic.get("preference"),
    }


def _diagnostic_evidence(
    evidence: Any,
    *,
    include_raw_text: bool,
) -> Any:
    if include_raw_text or not isinstance(evidence, list):
        return evidence
    return [
        {key: value for key, value in item.items() if key != "text"}
        if isinstance(item, dict)
        else item
        for item in evidence
    ]


def _candidate_log_fields(
    candidate: dict[str, Any],
    *,
    include_raw_text: bool,
) -> dict[str, Any]:
    """통화 후 관심사 진단 필드 구성"""
    return {
        "topicKey": candidate.get("topicKey"),
        "rank": candidate.get("rank"),
        "utteranceCount": candidate.get("utteranceCount"),
        "matchTypes": candidate.get("matchTypes"),
        "directMatch": candidate.get("directMatch"),
        "maxSemanticSimilarity": candidate.get("maxSemanticSimilarity"),
        "semanticSimilarityBand": candidate.get("semanticSimilarityBand"),
        "preferenceCounts": candidate.get("preferenceCounts"),
        "realtimeDecisionCounts": candidate.get("realtimeDecisionCounts"),
        "eligibleReasons": candidate.get("eligibleReasons"),
        "scoreBreakdown": candidate.get("scoreBreakdown"),
        "score": candidate.get("score"),
        "evidence": _diagnostic_evidence(
            candidate.get("evidence"),
            include_raw_text=include_raw_text,
        ),
    }


def _excluded_topic_log_fields(
    topic: dict[str, Any],
    *,
    include_raw_text: bool,
) -> dict[str, Any]:
    return {
        **topic,
        "evidence": _diagnostic_evidence(
            topic.get("evidence"),
            include_raw_text=include_raw_text,
        ),
    }


class TopicSessionService(Protocol):
    """FastAPI가 사용하는 세션 서비스 동작을 정의"""

    def process_event(self, event: dict, active_interests: list[dict]) -> dict: ...

    def mark_prompted(self, **kwargs: Any) -> dict: ...

    def record_decision(self, **kwargs: Any) -> dict: ...

    def generate_questions(self, **kwargs: Any) -> dict: ...

    def summarize_interest_candidates(
        self,
        call_room_id: int,
        child_id: int,
    ) -> dict: ...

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


class PostCallInterestCandidatesRequest(ApiModel):
    child_id: int = Field(alias="childId", gt=0)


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
    diagnostic_raw_text_enabled: bool = False,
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

    @app.middleware("http")
    async def request_log(request: Request, call_next: Callable[..., Any]) -> Any:
        request_id = request.headers.get("X-Request-Id") or f"ai-{uuid4().hex}"
        request.state.request_id = request_id
        started = perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            _log(
                logging.ERROR,
                "ai_http_unhandled_error",
                requestId=request_id,
                method=request.method,
                path=request.url.path,
                durationMs=round((perf_counter() - started) * 1000, 2),
            )
            raise
        response.headers["X-Request-Id"] = request_id
        _log(
            logging.INFO if response.status_code < 500 else logging.ERROR,
            "ai_http_request_completed",
            requestId=request_id,
            method=request.method,
            path=request.url.path,
            statusCode=response.status_code,
            durationMs=round((perf_counter() - started) * 1000, 2),
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request,
        error: RequestValidationError,
    ) -> JSONResponse:
        # 원문 STT가 오류 응답에 섞이지 않도록 입력값은 제외
        details = [
            {
                "location": list(item["loc"]),
                "message": item["msg"],
                "type": item["type"],
            }
            for item in error.errors()
        ]
        _log(
            logging.WARNING,
            "ai_request_rejected",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            errorCode="VALIDATION_ERROR",
            violationCount=len(details),
        )
        return JSONResponse(
            status_code=422,
            content=_error("VALIDATION_ERROR", "request validation failed", details),
        )

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException) -> JSONResponse:
        _log(
            logging.WARNING,
            "ai_request_rejected",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            errorCode="UNAUTHORIZED",
        )
        return JSONResponse(
            status_code=error.status_code,
            content=_error("UNAUTHORIZED", str(error.detail)),
        )

    @app.exception_handler(ValueError)
    async def domain_error(request: Request, error: ValueError) -> JSONResponse:
        _log(
            logging.WARNING,
            "ai_request_rejected",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            errorCode="INVALID_TOPIC_SESSION_REQUEST",
            errorType=type(error).__name__,
        )
        return JSONResponse(
            status_code=400,
            content=_error("INVALID_TOPIC_SESSION_REQUEST", str(error)),
        )

    @app.exception_handler(RedisError)
    async def redis_error(request: Request, error: RedisError) -> JSONResponse:
        del error
        _log(
            logging.ERROR,
            "ai_dependency_failed",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            dependency="REDIS",
            errorCode="TOPIC_SESSION_STORE_UNAVAILABLE",
        )
        return JSONResponse(
            status_code=503,
            content=_error("TOPIC_SESSION_STORE_UNAVAILABLE", "Redis is unavailable"),
        )

    @app.exception_handler(QuestionPoolExhaustedError)
    async def question_pool_exhausted(
        request: Request,
        error: QuestionPoolExhaustedError,
    ) -> JSONResponse:
        del error
        _log(
            logging.WARNING,
            "ai_request_rejected",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            errorCode="QUESTION_POOL_EXHAUSTED",
        )
        return JSONResponse(
            status_code=409,
            content=_error(
                "QUESTION_POOL_EXHAUSTED",
                "no unused questions are available",
            ),
        )

    @app.exception_handler(RuntimeError)
    async def runtime_error(request: Request, error: RuntimeError) -> JSONResponse:
        del error
        _log(
            logging.ERROR,
            "ai_dependency_failed",
            requestId=getattr(request.state, "request_id", None),
            path=request.url.path,
            dependency="TOPIC_SESSION_STORE",
            errorCode="TOPIC_SESSION_STORE_UNAVAILABLE",
        )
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
        started_at = perf_counter()
        event = request.event.model_dump(by_alias=True)
        active_interests = [
            interest.model_dump(by_alias=True, exclude_none=True)
            for interest in request.active_interests
        ]
        result = service.process_event(event, active_interests)
        analysis_ms = round((perf_counter() - started_at) * 1000, 2)
        topics = result.get("analysis", {}).get("topics", [])
        speech_quality = result.get("analysis", {}).get("speechQuality", {})
        diagnostic_fields: dict[str, Any] = {}
        if diagnostic_raw_text_enabled:
            diagnostic_fields["text"] = request.event.text
        _log(
            logging.INFO,
            "topic_event_processed",
            callRoomId=request.event.call_room_id,
            childId=request.event.child_id,
            eventId=request.event.event_id,
            utteranceIndex=request.event.utterance_index,
            duplicateEvent=bool(result.get("duplicateEvent")),
            analysisMs=analysis_ms,
            topicCount=len(topics),
            eligibleTopicCount=sum(
                bool(topic.get("realtimePromptEligible"))
                for topic in topics
                if isinstance(topic, dict)
            ),
            speechAccepted=speech_quality.get("accepted"),
            speechTextLength=speech_quality.get("textLength"),
            speechCompactLength=speech_quality.get("compactLength"),
            speechRepetitionRatio=speech_quality.get("repetitionRatio"),
            speechQualityReason=speech_quality.get("reason"),
            topics=[
                _topic_log_fields(topic)
                for topic in topics
                if isinstance(topic, dict)
            ],
            **diagnostic_fields,
        )
        return _success(result)

    @router.post("/{call_room_id}/prompts")
    def expose_prompt(
        request: PromptExposedRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        result = service.mark_prompted(
            call_room_id=call_room_id,
            child_id=request.child_id,
            prompt_id=request.prompt_id,
            topic_key=request.topic_key,
            source_event_id=request.source_event_id,
        )
        _log(
            logging.INFO,
            "topic_prompt_exposed",
            callRoomId=call_room_id,
            childId=request.child_id,
            topicKey=request.topic_key,
            duplicatePrompt=bool(result.get("duplicatePrompt")),
        )
        return _success(result)

    @router.post("/{call_room_id}/decisions")
    def record_decision(
        request: ParentDecisionRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        result = service.record_decision(
            call_room_id=call_room_id,
            child_id=request.child_id,
            prompt_id=request.prompt_id,
            decision_id=request.decision_id,
            decision=request.decision,
        )
        _log(
            logging.INFO,
            "topic_parent_decision_recorded",
            callRoomId=call_room_id,
            childId=request.child_id,
            decision=request.decision,
            duplicateDecision=bool(result.get("duplicateDecision")),
        )
        return _success(result)

    @router.post("/{call_room_id}/questions")
    def generate_questions(
        request: QuestionGenerationRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        result = service.generate_questions(
            call_room_id=call_room_id,
            child_id=request.child_id,
            prompt_id=request.prompt_id,
            question_set_id=request.question_set_id,
            count=request.count,
        )
        _log(
            logging.INFO,
            "topic_questions_generated",
            callRoomId=call_room_id,
            childId=request.child_id,
            questionCount=len(result.get("questions", [])),
            generationMode=result.get("mode"),
            duplicateQuestionSet=bool(result.get("duplicateQuestionSet")),
        )
        return _success(result)

    @router.post("/{call_room_id}/interest-candidates")
    def summarize_interest_candidates(
        request: PostCallInterestCandidatesRequest,
        call_room_id: Annotated[int, Path(gt=0)],
    ) -> dict[str, Any]:
        result = service.summarize_interest_candidates(
            call_room_id,
            request.child_id,
        )
        _log(
            logging.INFO,
            "post_call_interest_candidates_summarized",
            callRoomId=call_room_id,
            childId=request.child_id,
            policyVersion=result.get("policyVersion"),
            evaluatedTopicCount=result.get("evaluatedTopicCount"),
            candidateCount=result.get("candidateCount"),
            excludedTopicCount=result.get("excludedTopicCount"),
            exclusionReasonCounts=result.get("exclusionReasonCounts"),
            candidates=[
                _candidate_log_fields(
                    candidate,
                    include_raw_text=diagnostic_raw_text_enabled,
                )
                for candidate in result.get("candidates", [])
                if isinstance(candidate, dict)
            ],
            excludedTopics=[
                _excluded_topic_log_fields(
                    topic,
                    include_raw_text=diagnostic_raw_text_enabled,
                )
                for topic in result.get("excludedTopics", [])
                if isinstance(topic, dict)
            ],
        )
        return _success(result)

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
    cooldown_seconds = float(os.getenv("AI_TOPIC_COOLDOWN_SECONDS", "60"))
    model_device = os.getenv("AI_MODEL_DEVICE", "cpu")
    enable_docs = os.getenv("AI_ENABLE_DOCS", "false").lower() == "true"
    diagnostic_raw_text_enabled = (
        os.getenv("AI_DIAGNOSTIC_RAW_TEXT_ENABLED", "false").lower()
        == "true"
    )
    log_level = os.getenv("AI_LOG_LEVEL", "INFO").upper()
    logger.setLevel(getattr(logging, log_level, logging.INFO))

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
        diagnostic_raw_text_enabled=diagnostic_raw_text_enabled,
    )
