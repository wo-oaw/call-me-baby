from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Protocol

from livekit import rtc

try:
    import webrtcvad
except ImportError:  # pragma: no cover - production image installs the wheel.
    webrtcvad = None  # type: ignore[assignment]

from .config import SttAgentSettings


class SpeechDetector(Protocol):
    """PCM 프레임의 음성 여부 판정."""

    def is_speech(self, pcm: bytes, sample_rate: int) -> bool: ...


@dataclass(frozen=True)
class Utterance:
    """STT Provider로 넘길 한 발화의 PCM 데이터."""

    pcm: bytes
    sample_rate: int
    num_channels: int
    duration_ms: int
    speech_ms: int


class WebRtcVadSegmenter:
    """WebRTC VAD 결과를 발화 단위 PCM으로 조합."""

    def __init__(
        self,
        settings: SttAgentSettings,
        detector: SpeechDetector | None = None,
    ) -> None:
        self._settings = settings
        if detector is None:
            if webrtcvad is None:
                raise RuntimeError(
                    "webrtcvad-wheels is required when no speech detector is provided"
                )
            detector = webrtcvad.Vad(settings.vad_aggressiveness)
        self._detector = detector
        self._pre_roll: deque[tuple[bytes, bool]] = deque(
            maxlen=settings.vad_pre_roll_ms // settings.audio_frame_size_ms
        )
        self._utterance_frames: list[bytes] = []
        self._speech_ms = 0
        self._silence_ms = 0
        self._speech_start_ms = 0
        self._active = False

    def accept(self, frame: rtc.AudioFrame) -> Utterance | None:
        """한 오디오 프레임을 받고 발화 종료 시 결과 반환."""

        self._validate_frame(frame)
        pcm = frame.data.cast("B").tobytes()
        is_speech = self._detector.is_speech(pcm, frame.sample_rate)
        return self._accept_pcm(pcm, is_speech)

    def flush(self) -> Utterance | None:
        """트랙 종료 시 진행 중인 유효 발화 반환."""

        if not self._active:
            self._reset()
            return None
        return self._finish()

    def _accept_pcm(self, pcm: bytes, is_speech: bool) -> Utterance | None:
        frame_ms = self._settings.audio_frame_size_ms

        if not self._active:
            self._pre_roll.append((pcm, is_speech))
            self._speech_start_ms = self._speech_start_ms + frame_ms if is_speech else 0
            if self._speech_start_ms < self._settings.vad_speech_start_ms:
                return None

            buffered = list(self._pre_roll)
            self._utterance_frames = [buffered_pcm for buffered_pcm, _ in buffered]
            self._speech_ms = sum(frame_ms for _, speech in buffered if speech)
            self._silence_ms = 0
            self._active = True
            self._pre_roll.clear()
        else:
            self._utterance_frames.append(pcm)
            if is_speech:
                self._speech_ms += frame_ms
                self._silence_ms = 0
            else:
                self._silence_ms += frame_ms

        duration_ms = len(self._utterance_frames) * frame_ms
        if (
            self._silence_ms >= self._settings.vad_silence_end_ms
            or duration_ms >= self._settings.vad_max_utterance_ms
        ):
            return self._finish()
        return None

    def _finish(self) -> Utterance | None:
        duration_ms = len(self._utterance_frames) * self._settings.audio_frame_size_ms
        result = None
        if self._speech_ms >= self._settings.vad_min_speech_ms:
            result = Utterance(
                pcm=b"".join(self._utterance_frames),
                sample_rate=self._settings.audio_sample_rate,
                num_channels=self._settings.audio_channels,
                duration_ms=duration_ms,
                speech_ms=self._speech_ms,
            )
        self._reset()
        return result

    def _reset(self) -> None:
        self._pre_roll.clear()
        self._utterance_frames = []
        self._speech_ms = 0
        self._silence_ms = 0
        self._speech_start_ms = 0
        self._active = False

    def _validate_frame(self, frame: rtc.AudioFrame) -> None:
        expected_samples = (
            self._settings.audio_sample_rate
            * self._settings.audio_frame_size_ms
            // 1_000
        )
        if frame.sample_rate != self._settings.audio_sample_rate:
            raise ValueError("audio frame sample rate does not match STT settings")
        if frame.num_channels != self._settings.audio_channels:
            raise ValueError("audio frame channel count does not match STT settings")
        if frame.samples_per_channel != expected_samples:
            raise ValueError("audio frame duration does not match STT settings")
