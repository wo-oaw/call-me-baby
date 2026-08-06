import os
import unittest
from pathlib import Path
from unittest.mock import patch

from AI.stt.config import SttAgentSettings, SttApiSettings, SttBridgeSettings
from AI.stt.transcriber import (
    FasterWhisperTranscriber,
    WhisperTranscriber,
    create_transcriber,
)


class SttAgentSettingsTest(unittest.TestCase):
    def test_builds_room_and_participant_identities(self) -> None:
        settings = SttAgentSettings(
            livekit_url="ws://localhost:7880",
            livekit_api_key="devkey",
            livekit_api_secret="secret",
            call_room_id=15,
            child_id=7,
        )

        self.assertEqual("call-room-15", settings.room_name)
        self.assertEqual("child-7-room-15", settings.child_identity)
        self.assertEqual("ai-agent-7-room-15", settings.agent_identity)

    def test_rejects_non_websocket_url(self) -> None:
        with self.assertRaisesRegex(ValueError, "ws or wss"):
            SttAgentSettings(
                livekit_url="https://localhost:7880",
                livekit_api_key="devkey",
                livekit_api_secret="secret",
                call_room_id=15,
                child_id=7,
            )


class SttBridgeSettingsTest(unittest.TestCase):
    def test_reads_service_urls_and_retry_environment(self) -> None:
        environment = {
            "STT_API_BASE_URL": "https://stt.example.com/",
            "STT_INTERNAL_API_KEY": "stt-key",
            "BACKEND_API_BASE_URL": "https://api.example.com/",
            "BACKEND_INTERNAL_API_KEY": "backend-key",
            "STT_API_TIMEOUT_SECONDS": "12.5",
            "BACKEND_API_TIMEOUT_SECONDS": "3",
            "STT_BRIDGE_MAX_RETRIES": "3",
            "STT_BRIDGE_RETRY_BACKOFF_SECONDS": "0.1",
            "STT_BRIDGE_QUEUE_MAXSIZE": "4",
            "STT_DIAGNOSTIC_RAW_TEXT_ENABLED": "true",
        }
        with patch.dict(os.environ, environment, clear=True):
            settings = SttBridgeSettings.from_env()

        self.assertEqual(
            "https://stt.example.com/internal/ai/stt/transcriptions",
            settings.transcription_url,
        )
        self.assertEqual(
            "https://api.example.com/internal/call-rooms/15/stt-events",
            settings.stt_event_url(15),
        )
        self.assertEqual(12.5, settings.stt_timeout_seconds)
        self.assertEqual(3, settings.max_retries)
        self.assertEqual(4, settings.queue_maxsize)
        self.assertTrue(settings.diagnostic_raw_text_enabled)

    def test_raw_text_diagnostic_logging_is_disabled_by_default(self) -> None:
        environment = {
            "STT_API_BASE_URL": "https://stt.example.com/",
            "STT_INTERNAL_API_KEY": "stt-key",
            "BACKEND_API_BASE_URL": "https://api.example.com/",
            "BACKEND_INTERNAL_API_KEY": "backend-key",
        }
        with patch.dict(os.environ, environment, clear=True):
            settings = SttBridgeSettings.from_env()

        self.assertFalse(settings.diagnostic_raw_text_enabled)

    def test_rejects_invalid_raw_text_diagnostic_flag(self) -> None:
        environment = {
            "STT_API_BASE_URL": "https://stt.example.com/",
            "STT_INTERNAL_API_KEY": "stt-key",
            "BACKEND_API_BASE_URL": "https://api.example.com/",
            "BACKEND_INTERNAL_API_KEY": "backend-key",
            "STT_DIAGNOSTIC_RAW_TEXT_ENABLED": "yes",
        }
        with patch.dict(os.environ, environment, clear=True):
            with self.assertRaisesRegex(ValueError, "must be true or false"):
                SttBridgeSettings.from_env()

    def test_rejects_non_http_service_url(self) -> None:
        with self.assertRaisesRegex(ValueError, "STT_API_BASE_URL"):
            SttBridgeSettings(
                stt_api_base_url="ws://stt.example.com",
                stt_internal_api_key="stt-key",
                backend_api_base_url="https://api.example.com",
                backend_internal_api_key="backend-key",
            )


class SttApiSettingsTest(unittest.TestCase):
    def test_reads_cpu_backend_environment(self) -> None:
        environment = {
            "STT_MODEL_PATH": "C:/models/child-v2-ct2-int8",
            "STT_INTERNAL_API_KEY": "a" * 32,
            "STT_MODEL_BACKEND": "faster-whisper",
            "STT_MODEL_DEVICE": "cpu",
            "STT_COMPUTE_TYPE": "int8",
            "STT_CPU_THREADS": "8",
            "STT_BEAM_SIZE": "1",
        }
        with patch.dict(os.environ, environment, clear=True):
            settings = SttApiSettings.from_env()

        self.assertEqual(Path(environment["STT_MODEL_PATH"]), settings.model_path)
        self.assertEqual("faster-whisper", settings.backend)
        self.assertEqual("cpu", settings.device)
        self.assertEqual("int8", settings.compute_type)
        self.assertEqual(8, settings.cpu_threads)

    def test_rejects_unknown_backend(self) -> None:
        with self.assertRaisesRegex(ValueError, "STT_MODEL_BACKEND"):
            SttApiSettings(
                model_path=Path("model"),
                internal_api_key="a" * 32,
                backend="unknown",
            )

    def test_factory_selects_configured_backend_without_loading_model(self) -> None:
        common = {
            "model_path": Path("model"),
            "internal_api_key": "a" * 32,
        }
        self.assertIsInstance(
            create_transcriber(SttApiSettings(**common)),
            WhisperTranscriber,
        )
        self.assertIsInstance(
            create_transcriber(
                SttApiSettings(**common, backend="faster-whisper")
            ),
            FasterWhisperTranscriber,
        )


class SttAgentSettingsValidationTest(unittest.TestCase):

    def test_reads_required_environment(self) -> None:
        environment = {
            "LIVEKIT_URL": "wss://livekit.example.com",
            "LIVEKIT_API_KEY": "key",
            "LIVEKIT_API_SECRET": "secret",
            "STT_CALL_ROOM_ID": "21",
            "STT_CHILD_ID": "8",
        }
        with patch.dict(os.environ, environment, clear=True):
            settings = SttAgentSettings.from_env()

        self.assertEqual(21, settings.call_room_id)
        self.assertEqual(8, settings.child_id)
        self.assertEqual(16_000, settings.audio_sample_rate)
        self.assertEqual(2, settings.vad_aggressiveness)
        self.assertEqual(120, settings.vad_speech_start_ms)
        self.assertEqual(350, settings.vad_min_speech_ms)
        self.assertEqual(600, settings.vad_silence_end_ms)

    def test_rejects_vad_window_not_aligned_to_audio_frame(self) -> None:
        with self.assertRaisesRegex(ValueError, "multiple"):
            SttAgentSettings(
                livekit_url="ws://localhost:7880",
                livekit_api_key="devkey",
                livekit_api_secret="secret",
                call_room_id=15,
                child_id=7,
                vad_speech_start_ms=55,
            )

    def test_rejects_stereo_audio_for_webrtc_vad(self) -> None:
        with self.assertRaisesRegex(ValueError, "must be 1"):
            SttAgentSettings(
                livekit_url="ws://localhost:7880",
                livekit_api_key="devkey",
                livekit_api_secret="secret",
                call_room_id=15,
                child_id=7,
                audio_channels=2,
            )


if __name__ == "__main__":
    unittest.main()
