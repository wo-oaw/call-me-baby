"""병합 아동 STT 모델을 제공하는 내부 FastAPI."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from hmac import compare_digest
from typing import Annotated, Any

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
    WhisperTranscriber,
)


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


def create_app(
    settings: SttApiSettings,
    transcriber: Transcriber | None = None,
) -> FastAPI:
    """실제 모델 또는 테스트 대역을 주입할 수 있는 STT 앱 생성."""

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        service = transcriber
        if service is None:
            whisper = WhisperTranscriber(settings)
            await asyncio.to_thread(whisper.load)
            service = whisper
        application.state.transcriber = service
        application.state.inference_lock = asyncio.Lock()
        yield
        application.state.transcriber = None

    app = FastAPI(
        title="CallMeBaby Child STT AI",
        version="2.0.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
    )

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException) -> JSONResponse:
        del request
        code = "UNAUTHORIZED" if error.status_code == 401 else "HTTP_ERROR"
        return JSONResponse(
            status_code=error.status_code,
            content=_error(code, str(error.detail)),
        )

    @app.exception_handler(InvalidAudioError)
    async def invalid_audio(
        request: Request,
        error: InvalidAudioError,
    ) -> JSONResponse:
        del request
        return JSONResponse(
            status_code=400,
            content=_error("INVALID_AUDIO", str(error)),
        )

    @app.exception_handler(RuntimeError)
    async def inference_error(request: Request, error: RuntimeError) -> JSONResponse:
        del request, error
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
        async with lock:
            result = await asyncio.to_thread(service.transcribe_encoded, payload)

        return _success(
            {
                "text": result.text,
                "durationSeconds": round(result.duration_seconds, 3),
                "inferenceSeconds": round(result.inference_seconds, 3),
                "model": result.model,
                "device": result.device,
            }
        )

    app.include_router(router)
    return app


def create_default_app() -> FastAPI:
    """환경 변수에서 설정을 읽는 Uvicorn factory."""
    return create_app(SttApiSettings.from_env())
