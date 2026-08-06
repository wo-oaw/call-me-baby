from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse


@dataclass(frozen=True)
class SttApiSettings:
    """병합 Whisper 모델을 제공하는 내부 FastAPI 설정."""

    model_path: Path
    internal_api_key: str
    backend: str = "transformers"
    device: str = "auto"
    compute_type: str = "auto"
    cpu_threads: int = 0
    beam_size: int = 1
    local_files_only: bool = True
    max_file_bytes: int = 10 * 1024 * 1024
    min_audio_seconds: float = 0.2
    max_audio_seconds: float = 15.0
    max_new_tokens: int = 128
    enable_docs: bool = False

    def __post_init__(self) -> None:
        if len(self.internal_api_key) < 32:
            raise ValueError(
                "STT_INTERNAL_API_KEY must contain at least 32 characters"
            )
        if not str(self.model_path).strip():
            raise ValueError("STT_MODEL_PATH is required")
        if self.backend not in {"transformers", "faster-whisper"}:
            raise ValueError(
                "STT_MODEL_BACKEND must be transformers or faster-whisper"
            )
        if not self.device.strip():
            raise ValueError("STT_MODEL_DEVICE must not be blank")
        if not self.compute_type.strip():
            raise ValueError("STT_COMPUTE_TYPE must not be blank")
        if self.cpu_threads < 0:
            raise ValueError("STT_CPU_THREADS must not be negative")
        if self.beam_size <= 0:
            raise ValueError("STT_BEAM_SIZE must be positive")
        if self.max_file_bytes <= 0:
            raise ValueError("STT_MAX_FILE_BYTES must be positive")
        if self.min_audio_seconds <= 0:
            raise ValueError("STT_MIN_AUDIO_SECONDS must be positive")
        if self.max_audio_seconds <= self.min_audio_seconds:
            raise ValueError(
                "STT_MAX_AUDIO_SECONDS must exceed STT_MIN_AUDIO_SECONDS"
            )
        if self.max_new_tokens <= 0:
            raise ValueError("STT_MAX_NEW_TOKENS must be positive")

    @classmethod
    def from_env(cls) -> "SttApiSettings":
        return cls(
            model_path=Path(cls._required_env("STT_MODEL_PATH")),
            internal_api_key=cls._required_env("STT_INTERNAL_API_KEY"),
            backend=os.getenv("STT_MODEL_BACKEND", "transformers").strip(),
            device=os.getenv("STT_MODEL_DEVICE", "auto").strip(),
            compute_type=os.getenv("STT_COMPUTE_TYPE", "auto").strip(),
            cpu_threads=cls._int_env("STT_CPU_THREADS", 0),
            beam_size=cls._int_env("STT_BEAM_SIZE", 1),
            local_files_only=cls._bool_env("STT_LOCAL_FILES_ONLY", True),
            max_file_bytes=cls._int_env(
                "STT_MAX_FILE_BYTES",
                10 * 1024 * 1024,
            ),
            min_audio_seconds=cls._float_env(
                "STT_MIN_AUDIO_SECONDS",
                0.2,
            ),
            max_audio_seconds=cls._float_env(
                "STT_MAX_AUDIO_SECONDS",
                15.0,
            ),
            max_new_tokens=cls._int_env("STT_MAX_NEW_TOKENS", 128),
            enable_docs=cls._bool_env("STT_ENABLE_DOCS", False),
        )

    @staticmethod
    def _required_env(name: str) -> str:
        value = os.getenv(name, "").strip()
        if not value:
            raise ValueError(f"{name} is required")
        return value

    @staticmethod
    def _bool_env(name: str, default: bool) -> bool:
        raw = os.getenv(name)
        if raw is None:
            return default
        normalized = raw.strip().lower()
        if normalized not in {"true", "false"}:
            raise ValueError(f"{name} must be true or false")
        return normalized == "true"

    @staticmethod
    def _int_env(name: str, default: int) -> int:
        raw = os.getenv(name)
        if raw is None:
            return default
        try:
            return int(raw)
        except ValueError as exception:
            raise ValueError(f"{name} must be an integer") from exception

    @staticmethod
    def _float_env(name: str, default: float) -> float:
        raw = os.getenv(name)
        if raw is None:
            return default
        try:
            return float(raw)
        except ValueError as exception:
            raise ValueError(f"{name} must be a number") from exception


@dataclass(frozen=True)
class SttBridgeSettings:
    """LiveKit Agent가 STT API와 Spring 내부 API를 호출하는 설정."""

    stt_api_base_url: str
    stt_internal_api_key: str
    backend_api_base_url: str
    backend_internal_api_key: str
    stt_timeout_seconds: float = 30.0
    backend_timeout_seconds: float = 5.0
    max_retries: int = 2
    retry_backoff_seconds: float = 0.25
    queue_maxsize: int = 8
    diagnostic_raw_text_enabled: bool = False

    def __post_init__(self) -> None:
        self._require_http_url(self.stt_api_base_url, "STT_API_BASE_URL")
        self._require_http_url(self.backend_api_base_url, "BACKEND_API_BASE_URL")
        self._require_value(self.stt_internal_api_key, "STT_INTERNAL_API_KEY")
        self._require_value(
            self.backend_internal_api_key,
            "BACKEND_INTERNAL_API_KEY",
        )
        if self.stt_timeout_seconds <= 0:
            raise ValueError("STT_API_TIMEOUT_SECONDS must be positive")
        if self.backend_timeout_seconds <= 0:
            raise ValueError("BACKEND_API_TIMEOUT_SECONDS must be positive")
        if self.max_retries < 0:
            raise ValueError("STT_BRIDGE_MAX_RETRIES must not be negative")
        if self.retry_backoff_seconds < 0:
            raise ValueError(
                "STT_BRIDGE_RETRY_BACKOFF_SECONDS must not be negative"
            )
        if self.queue_maxsize <= 0:
            raise ValueError("STT_BRIDGE_QUEUE_MAXSIZE must be positive")

    @property
    def transcription_url(self) -> str:
        return (
            f"{self.stt_api_base_url.rstrip('/')}"
            "/internal/ai/stt/transcriptions"
        )

    def stt_event_url(self, call_room_id: int) -> str:
        return (
            f"{self.backend_api_base_url.rstrip('/')}"
            f"/internal/call-rooms/{call_room_id}/stt-events"
        )

    @classmethod
    def from_env(cls) -> "SttBridgeSettings":
        return cls(
            stt_api_base_url=cls._required_env("STT_API_BASE_URL"),
            stt_internal_api_key=cls._required_env("STT_INTERNAL_API_KEY"),
            backend_api_base_url=cls._required_env("BACKEND_API_BASE_URL"),
            backend_internal_api_key=cls._required_env(
                "BACKEND_INTERNAL_API_KEY"
            ),
            stt_timeout_seconds=cls._float_env(
                "STT_API_TIMEOUT_SECONDS",
                30.0,
            ),
            backend_timeout_seconds=cls._float_env(
                "BACKEND_API_TIMEOUT_SECONDS",
                5.0,
            ),
            max_retries=cls._int_env("STT_BRIDGE_MAX_RETRIES", 2),
            retry_backoff_seconds=cls._float_env(
                "STT_BRIDGE_RETRY_BACKOFF_SECONDS",
                0.25,
            ),
            queue_maxsize=cls._int_env("STT_BRIDGE_QUEUE_MAXSIZE", 8),
            diagnostic_raw_text_enabled=cls._bool_env(
                "STT_DIAGNOSTIC_RAW_TEXT_ENABLED",
                False,
            ),
        )

    @staticmethod
    def _bool_env(name: str, default: bool) -> bool:
        raw = os.getenv(name)
        if raw is None:
            return default
        normalized = raw.strip().lower()
        if normalized not in {"true", "false"}:
            raise ValueError(f"{name} must be true or false")
        return normalized == "true"

    @staticmethod
    def _required_env(name: str) -> str:
        value = os.getenv(name, "").strip()
        if not value:
            raise ValueError(f"{name} is required")
        return value

    @staticmethod
    def _int_env(name: str, default: int) -> int:
        raw = os.getenv(name)
        if raw is None:
            return default
        try:
            return int(raw)
        except ValueError as exception:
            raise ValueError(f"{name} must be an integer") from exception

    @staticmethod
    def _float_env(name: str, default: float) -> float:
        raw = os.getenv(name)
        if raw is None:
            return default
        try:
            return float(raw)
        except ValueError as exception:
            raise ValueError(f"{name} must be a number") from exception

    @staticmethod
    def _require_value(value: str, name: str) -> None:
        if value is None or not value.strip():
            raise ValueError(f"{name} is required")

    @staticmethod
    def _require_http_url(value: str, name: str) -> None:
        parsed_url = urlparse(value)
        if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
            raise ValueError(f"{name} must be an absolute http or https URL")


@dataclass(frozen=True)
class SttAgentSettings:
    """LiveKit Agent 접속 설정."""

    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str
    call_room_id: int
    child_id: int
    token_ttl_seconds: int = 600
    audio_sample_rate: int = 16_000
    audio_channels: int = 1
    audio_frame_size_ms: int = 20
    vad_aggressiveness: int = 2
    vad_speech_start_ms: int = 120
    vad_silence_end_ms: int = 600
    vad_min_speech_ms: int = 350
    vad_pre_roll_ms: int = 200
    vad_max_utterance_ms: int = 15_000

    def __post_init__(self) -> None:
        parsed_url = urlparse(self.livekit_url)
        if parsed_url.scheme not in {"ws", "wss"} or not parsed_url.netloc:
            raise ValueError("LIVEKIT_URL must be an absolute ws or wss URL")
        self._require_value(self.livekit_api_key, "LIVEKIT_API_KEY")
        self._require_value(self.livekit_api_secret, "LIVEKIT_API_SECRET")
        self._require_positive(self.call_room_id, "STT_CALL_ROOM_ID")
        self._require_positive(self.child_id, "STT_CHILD_ID")
        self._require_positive(self.token_ttl_seconds, "STT_AGENT_TOKEN_TTL_SECONDS")
        if self.audio_sample_rate not in {8_000, 16_000, 32_000, 48_000}:
            raise ValueError("STT_AUDIO_SAMPLE_RATE is not supported by WebRTC VAD")
        if self.audio_channels != 1:
            raise ValueError("STT_AUDIO_CHANNELS must be 1 for WebRTC VAD")
        self._require_positive(self.audio_frame_size_ms, "STT_AUDIO_FRAME_SIZE_MS")
        if self.audio_frame_size_ms not in {10, 20, 30}:
            raise ValueError("STT_AUDIO_FRAME_SIZE_MS must be 10, 20, or 30")
        if self.vad_aggressiveness not in range(4):
            raise ValueError("STT_VAD_AGGRESSIVENESS must be between 0 and 3")
        self._require_frame_multiple(self.vad_speech_start_ms, "STT_VAD_SPEECH_START_MS")
        self._require_frame_multiple(self.vad_silence_end_ms, "STT_VAD_SILENCE_END_MS")
        # 최소 음성 길이는 정책 임계값이다. 20ms 프레임 환경에서 350ms는
        # 누적 음성이 처음 임계값을 넘는 360ms에 실제로 충족된다.
        self._require_positive(self.vad_min_speech_ms, "STT_VAD_MIN_SPEECH_MS")
        self._require_frame_multiple(self.vad_pre_roll_ms, "STT_VAD_PRE_ROLL_MS")
        self._require_frame_multiple(self.vad_max_utterance_ms, "STT_VAD_MAX_UTTERANCE_MS")

    @property
    def room_name(self) -> str:
        return f"call-room-{self.call_room_id}"

    @property
    def child_identity(self) -> str:
        return f"child-{self.child_id}-room-{self.call_room_id}"

    @property
    def agent_identity(self) -> str:
        return f"ai-agent-{self.child_id}-room-{self.call_room_id}"

    @classmethod
    def from_env(cls) -> SttAgentSettings:
        return cls(
            livekit_url=cls._required_env("LIVEKIT_URL"),
            livekit_api_key=cls._required_env("LIVEKIT_API_KEY"),
            livekit_api_secret=cls._required_env("LIVEKIT_API_SECRET"),
            call_room_id=cls._int_env("STT_CALL_ROOM_ID"),
            child_id=cls._int_env("STT_CHILD_ID"),
            token_ttl_seconds=cls._int_env("STT_AGENT_TOKEN_TTL_SECONDS", 600),
            audio_sample_rate=cls._int_env("STT_AUDIO_SAMPLE_RATE", 16_000),
            audio_channels=cls._int_env("STT_AUDIO_CHANNELS", 1),
            audio_frame_size_ms=cls._int_env("STT_AUDIO_FRAME_SIZE_MS", 20),
            vad_aggressiveness=cls._int_env("STT_VAD_AGGRESSIVENESS", 2),
            vad_speech_start_ms=cls._int_env("STT_VAD_SPEECH_START_MS", 120),
            vad_silence_end_ms=cls._int_env("STT_VAD_SILENCE_END_MS", 600),
            vad_min_speech_ms=cls._int_env("STT_VAD_MIN_SPEECH_MS", 350),
            vad_pre_roll_ms=cls._int_env("STT_VAD_PRE_ROLL_MS", 200),
            vad_max_utterance_ms=cls._int_env("STT_VAD_MAX_UTTERANCE_MS", 15_000),
        )

    @staticmethod
    def _required_env(name: str) -> str:
        value = os.getenv(name)
        if value is None or not value.strip():
            raise ValueError(f"{name} is required")
        return value.strip()

    @staticmethod
    def _int_env(name: str, default: int | None = None) -> int:
        value = os.getenv(name)
        if value is None:
            if default is None:
                raise ValueError(f"{name} is required")
            return default
        try:
            return int(value)
        except ValueError as exception:
            raise ValueError(f"{name} must be an integer") from exception

    @staticmethod
    def _require_value(value: str, name: str) -> None:
        if value is None or not value.strip():
            raise ValueError(f"{name} is required")

    @staticmethod
    def _require_positive(value: int, name: str) -> None:
        if value <= 0:
            raise ValueError(f"{name} must be positive")

    def _require_frame_multiple(self, value: int, name: str) -> None:
        self._require_positive(value, name)
        if value % self.audio_frame_size_ms != 0:
            raise ValueError(f"{name} must be a multiple of STT_AUDIO_FRAME_SIZE_MS")
