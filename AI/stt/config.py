from __future__ import annotations

import os
from dataclasses import dataclass
from urllib.parse import urlparse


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

    def __post_init__(self) -> None:
        parsed_url = urlparse(self.livekit_url)
        if parsed_url.scheme not in {"ws", "wss"} or not parsed_url.netloc:
            raise ValueError("LIVEKIT_URL must be an absolute ws or wss URL")
        self._require_value(self.livekit_api_key, "LIVEKIT_API_KEY")
        self._require_value(self.livekit_api_secret, "LIVEKIT_API_SECRET")
        self._require_positive(self.call_room_id, "STT_CALL_ROOM_ID")
        self._require_positive(self.child_id, "STT_CHILD_ID")
        self._require_positive(self.token_ttl_seconds, "STT_AGENT_TOKEN_TTL_SECONDS")
        self._require_positive(self.audio_sample_rate, "STT_AUDIO_SAMPLE_RATE")
        self._require_positive(self.audio_channels, "STT_AUDIO_CHANNELS")
        self._require_positive(self.audio_frame_size_ms, "STT_AUDIO_FRAME_SIZE_MS")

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

