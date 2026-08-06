"""병합 아동 STT 모델을 제공하는 내부 FastAPI."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from hmac import compare_digest
from typing import Annotated, Any
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    File,
    Header,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.responses import JSONResponse

from .config import SttApiSettings
from .transcriber import (
    InvalidAudioError,
    Transcriber,
    create_transcriber,
)

logger = logging.getLogger("uvicorn.error")


def _success(data: Any) -> dict[str, Any]:
    return {"success": True, "data": data, "error": None}


def _error(code: str, message: str) -> dict[str, Any]:
    return {
        "success": False,
        "data": None,
        "error": {"code": code, "message": message, "details": None},
    }


def _api_key_dependency(expected_key: str) -> Callable[..., None]:
    def verify(
        provided_key: Annotated[
            str | None,
            Header(alias="X-Internal-Api-Key"),
        ] = None,
    ) -> None:
        if provided_key is None or not compare_digest(provided_key, expected_key):
            raise HTTPException(status_code=401, detail="internal API key is invalid")

    return verify


def _safe_request_id(value: str | None) -> str:
    if value:
        candidate = value.strip()
        if 1 <= len(candidate) <= 64 and all(
            character.isalnum() or character in {"-", "_", "."}
            for character in candidate
        ):
            return candidate
    return uuid4().hex


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "unknown")


def _elapsed_ms(request: Request) -> int:
    started = getattr(request.state, "started_at", time.perf_counter())
    return round((time.perf_counter() - started) * 1_000)


def create_app(
    settings: SttApiSettings,
    transcriber: Transcriber | None = None,
) -> FastAPI:
    """실제 모델 또는 테스트 대역을 주입할 수 있는 STT 앱 생성."""

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        service = transcriber
        load_started = time.perf_counter()
        logger.info(
            "STT model loading backend=%s configured_device=%s model=%s",
            settings.backend,
            settings.device,
            settings.model_path.name,
        )
        if service is None:
            service = create_transcriber(settings)
            try:
                await asyncio.to_thread(service.load)
            except Exception:
                logger.exception(
                    "STT model load failed backend=%s configured_device=%s model=%s",
                    settings.backend,
                    settings.device,
                    settings.model_path.name,
                )
                raise
        application.state.transcriber = service
        application.state.inference_lock = asyncio.Lock()
        logger.info(
            "STT model ready model=%s device=%s load_ms=%d",
            service.model_name,
            service.device_name,
            round((time.perf_counter() - load_started) * 1_000),
        )
        yield
        logger.info(
            "STT API shutting down model=%s device=%s",
            service.model_name,
            service.device_name,
        )
        application.state.transcriber = None

    app = FastAPI(
        title="CallMeBaby Child STT AI",
        version="2.0.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
    )

    @app.middleware("http")
    async def request_context(
        request: Request,
        call_next: Callable[[Request], Any],
    ) -> Any:
        request.state.request_id = _safe_request_id(
            request.headers.get("X-Request-Id")
        )
        request.state.started_at = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-Id"] = request.state.request_id
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException) -> JSONResponse:
        code = "UNAUTHORIZED" if error.status_code == 401 else "HTTP_ERROR"
        logger.warning(
            "STT request rejected request_id=%s status=%d code=%s total_ms=%d",
            _request_id(request),
            error.status_code,
            code,
            _elapsed_ms(request),
        )
        return JSONResponse(
            status_code=error.status_code,
            content=_error(code, str(error.detail)),
        )

    @app.exception_handler(InvalidAudioError)
    async def invalid_audio(
        request: Request,
        error: InvalidAudioError,
    ) -> JSONResponse:
        logger.warning(
            "STT audio rejected request_id=%s reason=invalid_audio total_ms=%d",
            _request_id(request),
            _elapsed_ms(request),
        )
        return JSONResponse(
            status_code=400,
            content=_error("INVALID_AUDIO", str(error)),
        )

    @app.exception_handler(RuntimeError)
    async def inference_error(request: Request, error: RuntimeError) -> JSONResponse:
        logger.error(
            "STT inference failed request_id=%s total_ms=%d",
            _request_id(request),
            _elapsed_ms(request),
            exc_info=(type(error), error, error.__traceback__),
        )
        return JSONResponse(
            status_code=503,
            content=_error("STT_UNAVAILABLE", "STT inference is unavailable"),
        )

    @app.get("/health/live")
    def liveness() -> dict[str, Any]:
        return _success({"status": "UP"})

    @app.get("/health/ready")
    def readiness(request: Request) -> Any:
        service = getattr(request.app.state, "transcriber", None)
        if service is None or not service.health_check():
            return JSONResponse(
                status_code=503,
                content=_error("NOT_READY", "STT model is not ready"),
            )
        return _success(
            {
                "status": "UP",
                "model": service.model_name,
                "device": service.device_name,
            }
        )

    auth = _api_key_dependency(settings.internal_api_key)
    router = APIRouter(
        prefix="/internal/ai/stt",
        dependencies=[Depends(auth)],
    )

    @router.post("/transcriptions")
    async def transcribe(
        request: Request,
        audio: Annotated[UploadFile, File(description="WAV, FLAC or OGG audio")],
    ) -> dict[str, Any]:
        payload = await audio.read(settings.max_file_bytes + 1)
        await audio.close()
        if not payload:
            raise InvalidAudioError("audio file must not be empty")
        if len(payload) > settings.max_file_bytes:
            raise HTTPException(status_code=413, detail="audio file is too large")

        service: Transcriber = request.app.state.transcriber
        lock: asyncio.Lock = request.app.state.inference_lock
        queue_started = time.perf_counter()
        async with lock:
            queue_wait_ms = round((time.perf_counter() - queue_started) * 1_000)
            result = await asyncio.to_thread(service.transcribe_encoded, payload)

        logger.info(
            (
                "STT transcription completed request_id=%s bytes=%d "
                "audio_ms=%d queue_wait_ms=%d inference_ms=%d total_ms=%d "
                "model=%s device=%s empty=%s no_speech_probability=%s "
                "average_log_probability=%s compression_ratio=%s"
            ),
            _request_id(request),
            len(payload),
            round(result.duration_seconds * 1_000),
            queue_wait_ms,
            round(result.inference_seconds * 1_000),
            _elapsed_ms(request),
            result.model,
            result.device,
            not bool(result.text.strip()),
            result.no_speech_probability,
            result.average_log_probability,
            result.compression_ratio,
        )
        return _success(
            {
                "text": result.text,
                "durationSeconds": round(result.duration_seconds, 3),
                "inferenceSeconds": round(result.inference_seconds, 3),
                "model": result.model,
                "device": result.device,
                "noSpeechProbability": result.no_speech_probability,
                "averageLogProbability": result.average_log_probability,
                "compressionRatio": result.compression_ratio,
            }
        )

    app.include_router(router)
    return app


def create_default_app() -> FastAPI:
    """환경 변수에서 설정을 읽는 Uvicorn factory."""
    return create_app(SttApiSettings.from_env())
