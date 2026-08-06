from __future__ import annotations

import asyncio
import io
import logging
import time
import wave
from dataclasses import dataclass
from typing import Any

import httpx

from .config import SttBridgeSettings
from .vad import Utterance

logger = logging.getLogger(__name__)


class SttBridgeError(RuntimeError):
    """STT 또는 Spring 내부 API 연동 실패."""


@dataclass(frozen=True)
class BridgeProcessResult:
    delivered: bool
    stt_seconds: float
    backend_seconds: float
    total_seconds: float
    provider_inference_seconds: float
    eligible_topic_count: int
    no_speech_probability: float | None = None
    average_log_probability: float | None = None
    compression_ratio: float | None = None


def utterance_to_wav_bytes(utterance: Utterance) -> bytes:
    """16-bit PCM 발화를 표준 WAV 컨테이너로 인코딩한다."""

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(utterance.num_channels)
        writer.setsampwidth(2)
        writer.setframerate(utterance.sample_rate)
        writer.writeframes(utterance.pcm)
    return buffer.getvalue()


class SttBridgeClient:
    """발화를 STT로 변환한 뒤 Spring 내부 이벤트 API로 전달한다."""

    _RETRYABLE_STATUS_CODES = {408, 425, 429}

    def __init__(
        self,
        settings: SttBridgeSettings,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._settings = settings
        self._client = client or httpx.AsyncClient(follow_redirects=False)
        self._owns_client = client is None

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def process_utterance(
        self,
        utterance: Utterance,
        *,
        call_room_id: int,
        child_id: int,
        utterance_index: int,
        event_id: str,
    ) -> BridgeProcessResult:
        started = time.perf_counter()
        (
            transcription,
            stt_seconds,
            provider_inference_seconds,
            no_speech_probability,
            average_log_probability,
            compression_ratio,
        ) = await self._transcribe(utterance, request_id=event_id)
        if self._settings.diagnostic_raw_text_enabled:
            logger.info(
                "event=stt_transcription_diagnostic event_id=%s "
                "utterance_index=%d duration_ms=%d speech_ms=%d "
                "text_length=%d no_speech_probability=%s "
                "average_log_probability=%s compression_ratio=%s text=%r",
                event_id,
                utterance_index,
                utterance.duration_ms,
                utterance.speech_ms,
                len(transcription),
                no_speech_probability,
                average_log_probability,
                compression_ratio,
                transcription,
            )
        if not transcription:
            return BridgeProcessResult(
                delivered=False,
                stt_seconds=stt_seconds,
                backend_seconds=0.0,
                total_seconds=time.perf_counter() - started,
                provider_inference_seconds=provider_inference_seconds,
                eligible_topic_count=0,
                no_speech_probability=no_speech_probability,
                average_log_probability=average_log_probability,
                compression_ratio=compression_ratio,
            )

        backend_started = time.perf_counter()
        backend_payload = await self._post_json(
            self._settings.stt_event_url(call_room_id),
            api_key=self._settings.backend_internal_api_key,
            timeout_seconds=self._settings.backend_timeout_seconds,
            payload={
                "schemaVersion": "1.0",
                "eventId": event_id,
                "childId": child_id,
                "utteranceIndex": utterance_index,
                "speaker": "CHILD",
                "isFinal": True,
                "text": transcription,
            },
            operation="backend_delivery",
            request_id=event_id,
        )
        backend_seconds = time.perf_counter() - backend_started
        eligible_topics = self._response_data(backend_payload).get(
            "eligibleTopics",
            [],
        )
        eligible_topic_count = (
            len(eligible_topics) if isinstance(eligible_topics, list) else 0
        )
        return BridgeProcessResult(
            delivered=True,
            stt_seconds=stt_seconds,
            backend_seconds=backend_seconds,
            total_seconds=time.perf_counter() - started,
            provider_inference_seconds=provider_inference_seconds,
            eligible_topic_count=eligible_topic_count,
            no_speech_probability=no_speech_probability,
            average_log_probability=average_log_probability,
            compression_ratio=compression_ratio,
        )

    async def _transcribe(
        self,
        utterance: Utterance,
        *,
        request_id: str,
    ) -> tuple[
        str,
        float,
        float,
        float | None,
        float | None,
        float | None,
    ]:
        wav_bytes = utterance_to_wav_bytes(utterance)
        started = time.perf_counter()
        payload = await self._post_files(
            self._settings.transcription_url,
            api_key=self._settings.stt_internal_api_key,
            timeout_seconds=self._settings.stt_timeout_seconds,
            files={
                "audio": (
                    "utterance.wav",
                    wav_bytes,
                    "audio/wav",
                )
            },
            operation="stt_transcription",
            request_id=request_id,
        )
        stt_seconds = time.perf_counter() - started
        data = self._response_data(payload)
        text = data.get("text")
        if not isinstance(text, str):
            raise SttBridgeError("stt_transcription returned invalid text")
        inference_seconds = data.get("inferenceSeconds", 0.0)
        if not isinstance(inference_seconds, (int, float)):
            inference_seconds = 0.0
        return (
            text.strip(),
            stt_seconds,
            float(inference_seconds),
            self._optional_metric(data.get("noSpeechProbability")),
            self._optional_metric(data.get("averageLogProbability")),
            self._optional_metric(data.get("compressionRatio")),
        )

    @staticmethod
    def _optional_metric(value: Any) -> float | None:
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            return None
        return float(value)

    async def _post_files(
        self,
        url: str,
        *,
        api_key: str,
        timeout_seconds: float,
        files: dict[str, Any],
        operation: str,
        request_id: str,
    ) -> dict[str, Any]:
        return await self._request_with_retry(
            url,
            api_key=api_key,
            timeout_seconds=timeout_seconds,
            operation=operation,
            files=files,
            request_id=request_id,
        )

    async def _post_json(
        self,
        url: str,
        *,
        api_key: str,
        timeout_seconds: float,
        payload: dict[str, Any],
        operation: str,
        request_id: str,
    ) -> dict[str, Any]:
        return await self._request_with_retry(
            url,
            api_key=api_key,
            timeout_seconds=timeout_seconds,
            operation=operation,
            json=payload,
            request_id=request_id,
        )

    async def _request_with_retry(
        self,
        url: str,
        *,
        api_key: str,
        timeout_seconds: float,
        operation: str,
        request_id: str,
        **request_kwargs: Any,
    ) -> dict[str, Any]:
        attempts = self._settings.max_retries + 1
        for attempt in range(1, attempts + 1):
            try:
                response = await self._client.post(
                    url,
                    headers={
                        "X-Internal-Api-Key": api_key,
                        "X-Request-Id": request_id,
                    },
                    timeout=timeout_seconds,
                    **request_kwargs,
                )
            except httpx.RequestError as exception:
                if attempt == attempts:
                    raise SttBridgeError(
                        f"{operation} failed after {attempt} attempts"
                    ) from exception
                logger.warning(
                    "%s retry reason=request_error attempt=%d/%d",
                    operation,
                    attempt,
                    attempts,
                )
                await self._backoff(attempt)
                continue

            if 200 <= response.status_code < 300:
                try:
                    payload = response.json()
                except ValueError as exception:
                    raise SttBridgeError(
                        f"{operation} returned invalid JSON"
                    ) from exception
                if not isinstance(payload, dict):
                    raise SttBridgeError(
                        f"{operation} returned invalid response"
                    )
                return payload

            retryable = (
                response.status_code in self._RETRYABLE_STATUS_CODES
                or response.status_code >= 500
            )
            if retryable and attempt < attempts:
                logger.warning(
                    "%s retry status=%d attempt=%d/%d",
                    operation,
                    response.status_code,
                    attempt,
                    attempts,
                )
                await self._backoff(attempt)
                continue
            raise SttBridgeError(
                f"{operation} failed with status={response.status_code}"
            )

        raise SttBridgeError(f"{operation} failed")

    async def _backoff(self, attempt: int) -> None:
        delay = self._settings.retry_backoff_seconds * (2 ** (attempt - 1))
        if delay > 0:
            await asyncio.sleep(delay)

    @staticmethod
    def _response_data(payload: dict[str, Any]) -> dict[str, Any]:
        if payload.get("success") is not True:
            raise SttBridgeError("internal API returned success=false")
        data = payload.get("data")
        if not isinstance(data, dict):
            raise SttBridgeError("internal API returned invalid data")
        return data
