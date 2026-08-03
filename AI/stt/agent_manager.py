"""통화방별 LiveKit STT Agent 프로세스 관리"""

from __future__ import annotations

import asyncio
import logging
import os
import signal
import sys
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from hmac import compare_digest
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

logger = logging.getLogger("uvicorn.error")


def _success(data: Any) -> dict[str, Any]:
    return {"success": True, "data": data, "error": None}


def _error(code: str, message: str) -> dict[str, Any]:
    return {
        "success": False,
        "data": None,
        "error": {"code": code, "message": message, "details": None},
    }


def _required_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise ValueError(f"{name} is required")
    return value


@dataclass(frozen=True)
class SttAgentManagerSettings:
    internal_api_key: str
    shutdown_timeout_seconds: float = 10.0

    def __post_init__(self) -> None:
        if len(self.internal_api_key) < 32:
            raise ValueError(
                "STT_AGENT_MANAGER_INTERNAL_API_KEY must contain at least 32 characters"
            )
        if self.shutdown_timeout_seconds <= 0:
            raise ValueError("STT_AGENT_SHUTDOWN_TIMEOUT_SECONDS must be positive")

    @classmethod
    def from_env(cls) -> "SttAgentManagerSettings":
        return cls(
            internal_api_key=_required_env("STT_AGENT_MANAGER_INTERNAL_API_KEY"),
            shutdown_timeout_seconds=float(
                os.getenv("STT_AGENT_SHUTDOWN_TIMEOUT_SECONDS", "10")
            ),
        )


class StartAgentRequest(BaseModel):
    call_room_id: int = Field(alias="callRoomId", gt=0)
    child_id: int = Field(alias="childId", gt=0)


class ManagedAgent(BaseModel):
    call_room_id: int = Field(alias="callRoomId")
    child_id: int = Field(alias="childId")
    pid: int
    started_at_epoch_seconds: float = Field(alias="startedAtEpochSeconds")


class AgentIdentityConflictError(Exception):
    """통화방 Agent의 아이 식별자 충돌"""

    def __init__(
        self,
        call_room_id: int,
        running_child_id: int,
        requested_child_id: int,
    ) -> None:
        super().__init__("call room already has an agent for another child")
        self.call_room_id = call_room_id
        self.running_child_id = running_child_id
        self.requested_child_id = requested_child_id


class AgentProcessManager:
    def __init__(self, settings: SttAgentManagerSettings) -> None:
        self._settings = settings
        self._agents: dict[int, tuple[int, float, asyncio.subprocess.Process]] = {}
        self._lock = asyncio.Lock()

    async def start(self, request: StartAgentRequest) -> dict[str, Any]:
        async with self._lock:
            existing = self._agents.get(request.call_room_id)
            if existing is not None:
                child_id, started_at, process = existing
                if process.returncode is None:
                    if child_id != request.child_id:
                        raise AgentIdentityConflictError(
                            request.call_room_id,
                            child_id,
                            request.child_id,
                        )
                    return {
                        "callRoomId": request.call_room_id,
                        "childId": child_id,
                        "pid": process.pid,
                        "alreadyRunning": True,
                        "startedAtEpochSeconds": started_at,
                    }
                self._agents.pop(request.call_room_id, None)

            environment = os.environ.copy()
            environment["STT_CALL_ROOM_ID"] = str(request.call_room_id)
            environment["STT_CHILD_ID"] = str(request.child_id)
            process = await asyncio.create_subprocess_exec(
                sys.executable,
                "-m",
                "AI.stt.main",
                env=environment,
            )
            started_at = time.time()
            self._agents[request.call_room_id] = (
                request.child_id,
                started_at,
                process,
            )
            asyncio.create_task(
                self._watch(request.call_room_id, process),
                name=f"stt-agent-watch-{request.call_room_id}",
            )
            logger.info(
                "STT Agent process started call_room_id=%s child_id=%s pid=%s",
                request.call_room_id,
                request.child_id,
                process.pid,
            )
            return {
                "callRoomId": request.call_room_id,
                "childId": request.child_id,
                "pid": process.pid,
                "alreadyRunning": False,
                "startedAtEpochSeconds": started_at,
            }

    async def stop(self, call_room_id: int) -> dict[str, Any]:
        async with self._lock:
            entry = self._agents.pop(call_room_id, None)

        if entry is None:
            return {"callRoomId": call_room_id, "stopped": False, "reason": "not_found"}

        child_id, _started_at, process = entry
        await self._terminate(call_room_id, process)
        logger.info(
            "STT Agent process stopped call_room_id=%s child_id=%s pid=%s",
            call_room_id,
            child_id,
            process.pid,
        )
        return {"callRoomId": call_room_id, "childId": child_id, "stopped": True}

    async def stop_all(self) -> None:
        """전체 Agent 병렬 종료"""
        async with self._lock:
            items = list(self._agents.items())
            self._agents.clear()
        await asyncio.gather(
            *(
                self._terminate(call_room_id, process)
                for call_room_id, (_child_id, _started_at, process) in items
            )
        )

    async def list_agents(self) -> list[ManagedAgent]:
        """실행 중 Agent 목록 조회"""
        async with self._lock:
            return [
                ManagedAgent(
                    callRoomId=call_room_id,
                    childId=child_id,
                    pid=process.pid or -1,
                    startedAtEpochSeconds=started_at,
                )
                for call_room_id, (child_id, started_at, process) in self._agents.items()
                if process.returncode is None
            ]

    async def _watch(
        self,
        call_room_id: int,
        process: asyncio.subprocess.Process,
    ) -> None:
        return_code = await process.wait()
        async with self._lock:
            current = self._agents.get(call_room_id)
            if current is not None and current[2] is process:
                self._agents.pop(call_room_id, None)
        logger.info(
            "STT Agent process exited call_room_id=%s pid=%s return_code=%s",
            call_room_id,
            process.pid,
            return_code,
        )

    async def _terminate(
        self,
        call_room_id: int,
        process: asyncio.subprocess.Process,
    ) -> None:
        if process.returncode is not None:
            return
        process.send_signal(signal.SIGTERM)
        try:
            await asyncio.wait_for(
                process.wait(),
                timeout=self._settings.shutdown_timeout_seconds,
            )
        except TimeoutError:
            logger.warning(
                "STT Agent process kill required call_room_id=%s pid=%s",
                call_room_id,
                process.pid,
            )
            process.kill()
            await process.wait()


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


def create_app(settings: SttAgentManagerSettings) -> FastAPI:
    manager = AgentProcessManager(settings)

    @asynccontextmanager
    async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
        yield
        await manager.stop_all()

    app = FastAPI(
        title="CallMeBaby STT Agent Manager",
        version="1.0.0",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    auth = _api_key_dependency(settings.internal_api_key)

    @app.get("/health/live")
    def liveness() -> dict[str, Any]:
        return _success({"status": "UP"})

    @app.get("/health/ready")
    async def readiness() -> dict[str, Any]:
        return _success({"status": "UP", "activeAgents": len(await manager.list_agents())})

    @app.get("/internal/stt-agents", dependencies=[Depends(auth)])
    async def list_agents() -> dict[str, Any]:
        agents = await manager.list_agents()
        return _success({"items": [agent.model_dump(by_alias=True) for agent in agents]})

    @app.post("/internal/stt-agents", dependencies=[Depends(auth)])
    async def start_agent(request: StartAgentRequest) -> dict[str, Any]:
        return _success(await manager.start(request))

    @app.post("/internal/stt-agents/{call_room_id}/stop", dependencies=[Depends(auth)])
    async def stop_agent(call_room_id: int) -> dict[str, Any]:
        if call_room_id <= 0:
            raise HTTPException(status_code=400, detail="callRoomId must be positive")
        return _success(await manager.stop(call_room_id))

    @app.exception_handler(HTTPException)
    async def http_error(_request: Any, error: HTTPException) -> JSONResponse:
        code = "UNAUTHORIZED" if error.status_code == 401 else "HTTP_ERROR"
        return JSONResponse(
            status_code=error.status_code,
            content=_error(code, str(error.detail)),
        )

    @app.exception_handler(AgentIdentityConflictError)
    async def agent_identity_conflict(
        _request: Any,
        error: AgentIdentityConflictError,
    ) -> JSONResponse:
        logger.warning(
            "STT Agent child mismatch call_room_id=%s running_child_id=%s requested_child_id=%s",
            error.call_room_id,
            error.running_child_id,
            error.requested_child_id,
        )
        return JSONResponse(
            status_code=409,
            content=_error(
                "STT_AGENT_CHILD_MISMATCH",
                "call room already has an agent for another child",
            ),
        )

    return app


def create_default_app() -> FastAPI:
    return create_app(SttAgentManagerSettings.from_env())
