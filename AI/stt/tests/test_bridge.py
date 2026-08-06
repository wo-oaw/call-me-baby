from __future__ import annotations

import io
import json
import unittest
import wave

import httpx

from AI.stt.bridge import SttBridgeClient, utterance_to_wav_bytes
from AI.stt.config import SttBridgeSettings
from AI.stt.vad import Utterance


def utterance() -> Utterance:
    return Utterance(
        pcm=bytes(16_000 * 2),
        sample_rate=16_000,
        num_channels=1,
        duration_ms=1_000,
        speech_ms=800,
    )


def settings(**overrides: object) -> SttBridgeSettings:
    values: dict[str, object] = {
        "stt_api_base_url": "https://stt.example.com",
        "stt_internal_api_key": "stt-key",
        "backend_api_base_url": "https://backend.example.com",
        "backend_internal_api_key": "backend-key",
        "max_retries": 0,
        "retry_backoff_seconds": 0,
    }
    values.update(overrides)
    return SttBridgeSettings(**values)


class SttBridgeClientTest(unittest.IsolatedAsyncioTestCase):
    @staticmethod
    def diagnostic_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/transcriptions"):
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {
                        "text": "티니핑 새 장난감이 좋아",
                        "inferenceSeconds": 0.08,
                        "noSpeechProbability": 0.12,
                        "averageLogProbability": -0.31,
                        "compressionRatio": 1.07,
                    },
                    "error": None,
                },
            )
        return httpx.Response(
            200,
            json={
                "success": True,
                "data": {"eligibleTopics": []},
                "error": None,
            },
        )

    async def test_encodes_pcm_as_16khz_mono_wav(self) -> None:
        encoded = utterance_to_wav_bytes(utterance())

        with wave.open(io.BytesIO(encoded), "rb") as reader:
            self.assertEqual(16_000, reader.getframerate())
            self.assertEqual(1, reader.getnchannels())
            self.assertEqual(2, reader.getsampwidth())
            self.assertEqual(16_000, reader.getnframes())

    async def test_converts_pcm_and_delivers_final_child_event(self) -> None:
        captured: dict[str, object] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path.endswith("/transcriptions"):
                captured["stt_key"] = request.headers["X-Internal-Api-Key"]
                captured["stt_request_id"] = request.headers["X-Request-Id"]
                captured["wav_body"] = request.content
                return httpx.Response(
                    200,
                    json={
                        "success": True,
                        "data": {
                            "text": " 오늘 그림을 그렸어요 ",
                            "durationSeconds": 1.0,
                            "inferenceSeconds": 0.08,
                            "noSpeechProbability": 0.14,
                            "averageLogProbability": -0.23,
                            "compressionRatio": 1.04,
                        },
                        "error": None,
                    },
                )

            captured["backend_key"] = request.headers["X-Internal-Api-Key"]
            captured["backend_request_id"] = request.headers["X-Request-Id"]
            captured["event"] = json.loads(request.content)
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {
                        "duplicateEvent": False,
                        "eligibleTopics": [{"topicKey": "drawing"}],
                    },
                    "error": None,
                },
            )

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as http_client:
            bridge = SttBridgeClient(settings(), http_client)
            result = await bridge.process_utterance(
                utterance(),
                call_room_id=15,
                child_id=7,
                utterance_index=3,
                event_id="event-3",
            )

        self.assertTrue(result.delivered)
        self.assertEqual(1, result.eligible_topic_count)
        self.assertEqual(0.14, result.no_speech_probability)
        self.assertEqual(-0.23, result.average_log_probability)
        self.assertEqual(1.04, result.compression_ratio)
        self.assertEqual("stt-key", captured["stt_key"])
        self.assertEqual("backend-key", captured["backend_key"])
        self.assertEqual("event-3", captured["stt_request_id"])
        self.assertEqual("event-3", captured["backend_request_id"])
        self.assertIn(b"RIFF", captured["wav_body"])
        event = captured["event"]
        self.assertEqual("event-3", event["eventId"])
        self.assertEqual(3, event["utteranceIndex"])
        self.assertEqual("CHILD", event["speaker"])
        self.assertTrue(event["isFinal"])
        self.assertEqual("오늘 그림을 그렸어요", event["text"])

    async def test_empty_transcript_is_not_sent_to_backend(self) -> None:
        paths: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            paths.append(request.url.path)
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {
                        "text": "   ",
                        "durationSeconds": 1.0,
                        "inferenceSeconds": 0.01,
                    },
                    "error": None,
                },
            )

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as http_client:
            bridge = SttBridgeClient(settings(), http_client)
            result = await bridge.process_utterance(
                utterance(),
                call_room_id=15,
                child_id=7,
                utterance_index=0,
                event_id="event-0",
            )

        self.assertFalse(result.delivered)
        self.assertEqual(
            ["/internal/ai/stt/transcriptions"],
            paths,
        )

    async def test_raw_transcript_diagnostic_log_is_opt_in(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(self.diagnostic_handler)
        ) as http_client:
            bridge = SttBridgeClient(settings(), http_client)
            with self.assertNoLogs("AI.stt.bridge", level="INFO"):
                await bridge.process_utterance(
                    utterance(),
                    call_room_id=15,
                    child_id=7,
                    utterance_index=4,
                    event_id="event-disabled",
                )

    async def test_raw_transcript_diagnostic_log_contains_correlation_fields(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(self.diagnostic_handler)
        ) as http_client:
            bridge = SttBridgeClient(
                settings(diagnostic_raw_text_enabled=True),
                http_client,
            )
            with self.assertLogs("AI.stt.bridge", level="INFO") as captured:
                await bridge.process_utterance(
                    utterance(),
                    call_room_id=15,
                    child_id=7,
                    utterance_index=4,
                    event_id="event-enabled",
                )

        log = "\n".join(captured.output)
        self.assertIn("event=stt_transcription_diagnostic", log)
        self.assertIn("event_id=event-enabled", log)
        self.assertIn("utterance_index=4", log)
        self.assertIn("duration_ms=1000", log)
        self.assertIn("speech_ms=800", log)
        self.assertIn("no_speech_probability=0.12", log)
        self.assertIn("average_log_probability=-0.31", log)
        self.assertIn("compression_ratio=1.07", log)
        self.assertIn("티니핑 새 장난감이 좋아", log)
        self.assertNotIn("stt-key", log)
        self.assertNotIn("backend-key", log)

    async def test_backend_retry_reuses_the_same_event_id(self) -> None:
        backend_events: list[dict[str, object]] = []

        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path.endswith("/transcriptions"):
                return httpx.Response(
                    200,
                    json={
                        "success": True,
                        "data": {
                            "text": "친구와 놀았어요",
                            "inferenceSeconds": 0.03,
                        },
                        "error": None,
                    },
                )

            backend_events.append(json.loads(request.content))
            if len(backend_events) == 1:
                return httpx.Response(503, json={"success": False})
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {"eligibleTopics": []},
                    "error": None,
                },
            )

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as http_client:
            bridge = SttBridgeClient(
                settings(max_retries=1),
                http_client,
            )
            result = await bridge.process_utterance(
                utterance(),
                call_room_id=15,
                child_id=7,
                utterance_index=9,
                event_id="stable-event",
            )

        self.assertTrue(result.delivered)
        self.assertEqual(2, len(backend_events))
        self.assertEqual(
            ["stable-event", "stable-event"],
            [event["eventId"] for event in backend_events],
        )

    async def test_stt_network_error_is_retried(self) -> None:
        stt_attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal stt_attempts
            if request.url.path.endswith("/transcriptions"):
                stt_attempts += 1
                if stt_attempts == 1:
                    raise httpx.ConnectTimeout(
                        "test timeout",
                        request=request,
                    )
                return httpx.Response(
                    200,
                    json={
                        "success": True,
                        "data": {
                            "text": "동물원에 갔어요",
                            "inferenceSeconds": 0.03,
                        },
                        "error": None,
                    },
                )
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "data": {"eligibleTopics": []},
                    "error": None,
                },
            )

        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler)
        ) as http_client:
            bridge = SttBridgeClient(
                settings(max_retries=1),
                http_client,
            )
            result = await bridge.process_utterance(
                utterance(),
                call_room_id=15,
                child_id=7,
                utterance_index=1,
                event_id="event-timeout",
            )

        self.assertTrue(result.delivered)
        self.assertEqual(2, stt_attempts)


if __name__ == "__main__":
    unittest.main()
