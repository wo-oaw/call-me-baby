from __future__ import annotations

import io
import unittest
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from AI.stt.api import create_app
from AI.stt.config import SttApiSettings
from AI.stt.transcriber import TranscriptionResult


API_KEY = "test-only-0000000000000000000000000"
AUTH_HEADERS = {"X-Internal-Api-Key": API_KEY}


class FakeTranscriber:
    model_name = "whisper-small-child-ko-v2-merged"
    device_name = "cuda:0"

    def __init__(self) -> None:
        self.received_bytes = 0

    def health_check(self) -> bool:
        return True

    def transcribe_encoded(self, audio_bytes: bytes) -> TranscriptionResult:
        self.received_bytes = len(audio_bytes)
        return TranscriptionResult(
            text="오늘 친구랑 놀았어요",
            duration_seconds=1.0,
            inference_seconds=0.05,
            model=self.model_name,
            device=self.device_name,
            no_speech_probability=0.12,
            average_log_probability=-0.34,
            compression_ratio=1.08,
        )


def wav_bytes(duration_ms: int = 1_000) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(16_000)
        writer.writeframes(bytes(16_000 * 2 * duration_ms // 1_000))
    return buffer.getvalue()


class SttApiTest(unittest.TestCase):
    def setUp(self) -> None:
        self.transcriber = FakeTranscriber()
        settings = SttApiSettings(
            model_path=Path("unused-in-tests"),
            internal_api_key=API_KEY,
            max_file_bytes=100_000,
        )
        self.client_context = TestClient(create_app(settings, self.transcriber))
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)

    def test_health_endpoints_do_not_require_api_key(self) -> None:
        self.assertEqual(200, self.client.get("/health/live").status_code)
        ready = self.client.get("/health/ready")
        self.assertEqual(200, ready.status_code)
        self.assertEqual("cuda:0", ready.json()["data"]["device"])

    def test_transcription_requires_internal_api_key(self) -> None:
        response = self.client.post(
            "/internal/ai/stt/transcriptions",
            files={"audio": ("sample.wav", wav_bytes(), "audio/wav")},
        )
        self.assertEqual(401, response.status_code)
        self.assertEqual("UNAUTHORIZED", response.json()["error"]["code"])

    def test_audio_is_forwarded_and_response_contract_is_stable(self) -> None:
        transcript = "오늘 친구랑 놀았어요"
        with self.assertLogs("uvicorn.error", level="INFO") as captured:
            response = self.client.post(
                "/internal/ai/stt/transcriptions",
                headers={
                    **AUTH_HEADERS,
                    "X-Request-Id": "integration-test-1",
                },
                files={"audio": ("sample.wav", wav_bytes(), "audio/wav")},
            )
        self.assertEqual(200, response.status_code)
        self.assertGreater(self.transcriber.received_bytes, 0)
        self.assertEqual(transcript, response.json()["data"]["text"])
        self.assertEqual(
            "integration-test-1",
            response.headers["X-Request-Id"],
        )
        self.assertEqual(
            "whisper-small-child-ko-v2-merged",
            response.json()["data"]["model"],
        )
        self.assertEqual(0.12, response.json()["data"]["noSpeechProbability"])
        self.assertEqual(-0.34, response.json()["data"]["averageLogProbability"])
        self.assertEqual(1.08, response.json()["data"]["compressionRatio"])
        logs = "\n".join(captured.output)
        self.assertIn("request_id=integration-test-1", logs)
        self.assertIn("inference_ms=", logs)
        self.assertIn("no_speech_probability=0.12", logs)
        self.assertNotIn(transcript, logs)

    def test_empty_audio_is_rejected(self) -> None:
        response = self.client.post(
            "/internal/ai/stt/transcriptions",
            headers=AUTH_HEADERS,
            files={"audio": ("empty.wav", b"", "audio/wav")},
        )
        self.assertEqual(400, response.status_code)
        self.assertEqual("INVALID_AUDIO", response.json()["error"]["code"])

    def test_oversized_audio_is_rejected_before_inference(self) -> None:
        settings = SttApiSettings(
            model_path=Path("unused-in-tests"),
            internal_api_key=API_KEY,
            max_file_bytes=16,
        )
        with TestClient(create_app(settings, self.transcriber)) as client:
            response = client.post(
                "/internal/ai/stt/transcriptions",
                headers=AUTH_HEADERS,
                files={"audio": ("large.wav", b"x" * 17, "audio/wav")},
            )
        self.assertEqual(413, response.status_code)
        self.assertEqual("HTTP_ERROR", response.json()["error"]["code"])


if __name__ == "__main__":
    unittest.main()
