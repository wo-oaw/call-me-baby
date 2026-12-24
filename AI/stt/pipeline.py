from __future__ import annotations

import asyncio
import logging
import uuid
from dataclasses import dataclass
from typing import Protocol

from livekit import rtc

from .bridge import BridgeProcessResult, SttBridgeError
from .config import SttAgentSettings, SttBridgeSettings
from .vad import Utterance, WebRtcVadSegmenter

logger = logging.getLogger(__name__)


class UtteranceBridge(Protocol):
    async def process_utterance(
        self,
        utterance: Utterance,
        *,
        call_room_id: int,
        child_id: int,
        utterance_index: int,
        event_id: str,
    ) -> BridgeProcessResult: ...


@dataclass(frozen=True)
class PendingUtterance:
    utterance: Utterance
    utterance_index: int
    event_id: str


class RealtimeSttPipeline:
    """VAD 발화를 순서대로 STT 처리하고 Spring으로 전달한다."""

    def __init__(
        self,
        segmenter: WebRtcVadSegmenter,
        bridge: UtteranceBridge,
        agent_settings: SttAgentSettings,
        bridge_settings: SttBridgeSettings,
        *,
        session_id: str | None = None,
    ) -> None:
        self._segmenter = segmenter
        self._bridge = bridge
        self._agent_settings = agent_settings
        self._queue: asyncio.Queue[PendingUtterance | None] = asyncio.Queue(
            maxsize=bridge_settings.queue_maxsize
        )
        self._session_id = session_id or uuid.uuid4().hex
        self._next_utterance_index = 0
        self._worker: asyncio.Task[None] | None = None
        self._closed = False

    async def start(self) -> None:
        if self._worker is None:
            self._worker = asyncio.create_task(
                self._run_worker(),
                name="stt-utterance-worker",
            )

    async def __call__(self, frame: rtc.AudioFrame) -> None:
        utterance = self._segmenter.accept(frame)
        if utterance is None:
            return
        try:
            self._enqueue_nowait(utterance)
        except asyncio.QueueFull:
            logger.warning(
                "STT utterance dropped reason=queue_full duration_ms=%d",
                utterance.duration_ms,
            )

    async def flush(self) -> None:
        utterance = self._segmenter.flush()
        if utterance is not None:
            await self._enqueue(utterance)

    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        await self.flush()
        if self._worker is None:
            return
        await self._queue.join()
        await self._queue.put(None)
        await self._worker
        self._worker = None

    def _enqueue_nowait(self, utterance: Utterance) -> None:
        pending = self._pending_utterance(utterance)
        self._queue.put_nowait(pending)
        self._next_utterance_index += 1

    async def _enqueue(self, utterance: Utterance) -> None:
        pending = self._pending_utterance(utterance)
        await self._queue.put(pending)
        self._next_utterance_index += 1

    def _pending_utterance(self, utterance: Utterance) -> PendingUtterance:
        index = self._next_utterance_index
        event_id = str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                (
                    "callmebaby:stt:"
                    f"{self._agent_settings.call_room_id}:"
                    f"{self._agent_settings.child_id}:"
                    f"{self._session_id}:{index}"
                ),
            )
        )
        return PendingUtterance(
            utterance=utterance,
            utterance_index=index,
            event_id=event_id,
        )

    async def _run_worker(self) -> None:
        while True:
            pending = await self._queue.get()
            try:
                if pending is None:
                    return
                await self._process(pending)
            finally:
                self._queue.task_done()

    async def _process(self, pending: PendingUtterance) -> None:
        try:
            result = await self._bridge.process_utterance(
                pending.utterance,
                call_room_id=self._agent_settings.call_room_id,
                child_id=self._agent_settings.child_id,
                utterance_index=pending.utterance_index,
                event_id=pending.event_id,
            )
        except SttBridgeError as exception:
            logger.warning(
                "STT utterance failed index=%d event_id=%s error=%s",
                pending.utterance_index,
                pending.event_id,
                exception,
            )
            return
        except Exception:
            logger.exception(
                "STT utterance failed index=%d event_id=%s",
                pending.utterance_index,
                pending.event_id,
            )
            return

        if not result.delivered:
            logger.info(
                (
                    "STT utterance skipped reason=empty_transcript "
                    "index=%d event_id=%s duration_ms=%d stt_ms=%d "
                    "no_speech_probability=%s average_log_probability=%s"
                ),
                pending.utterance_index,
                pending.event_id,
                pending.utterance.duration_ms,
                round(result.stt_seconds * 1_000),
                result.no_speech_probability,
                result.average_log_probability,
            )
            return

        logger.info(
            (
                "STT utterance delivered index=%d event_id=%s "
                "duration_ms=%d speech_ms=%d stt_ms=%d "
                "provider_inference_ms=%d backend_ms=%d total_ms=%d "
                "eligible_topics=%d no_speech_probability=%s "
                "average_log_probability=%s compression_ratio=%s"
            ),
            pending.utterance_index,
            pending.event_id,
            pending.utterance.duration_ms,
            pending.utterance.speech_ms,
            round(result.stt_seconds * 1_000),
            round(result.provider_inference_seconds * 1_000),
            round(result.backend_seconds * 1_000),
            round(result.total_seconds * 1_000),
            result.eligible_topic_count,
            result.no_speech_probability,
            result.average_log_probability,
            result.compression_ratio,
        )
