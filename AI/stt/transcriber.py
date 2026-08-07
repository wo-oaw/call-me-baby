"""병합 Whisper 모델의 오디오 전처리와 추론을 담당한다."""

from __future__ import annotations

import io
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from .config import SttApiSettings


class InvalidAudioError(ValueError):
    """지원하지 않거나 제한을 벗어난 오디오 입력."""


@dataclass(frozen=True)
class TranscriptionResult:
    text: str
    duration_seconds: float
    inference_seconds: float
    model: str
    device: str
    no_speech_probability: float | None = None
    average_log_probability: float | None = None
    compression_ratio: float | None = None


def _weighted_segment_metric(
    segments: list[object],
    attribute: str,
) -> float | None:
    """faster-whisper 구간 진단값을 발화 단위 가중 평균으로 합친다."""
    weighted_sum = 0.0
    total_weight = 0.0
    for segment in segments:
        value = getattr(segment, attribute, None)
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            continue
        start = getattr(segment, "start", None)
        end = getattr(segment, "end", None)
        weight = (
            max(float(end) - float(start), 0.0)
            if isinstance(start, (int, float))
            and not isinstance(start, bool)
            and isinstance(end, (int, float))
            and not isinstance(end, bool)
            else 0.0
        )
        if weight == 0.0:
            weight = 1.0
        weighted_sum += float(value) * weight
        total_weight += weight
    return weighted_sum / total_weight if total_weight else None


class Transcriber(Protocol):
    @property
    def model_name(self) -> str: ...

    @property
    def device_name(self) -> str: ...

    def health_check(self) -> bool: ...

    def load(self) -> None: ...

    def transcribe_encoded(self, audio_bytes: bytes) -> TranscriptionResult: ...


class WhisperTranscriber:
    """로컬 병합 모델을 한 번 로드하고 동기식 추론을 수행한다."""

    target_sample_rate = 16_000

    def __init__(self, settings: SttApiSettings) -> None:
        self._settings = settings
        self._processor = None
        self._model = None
        self._torch = None
        self._numpy = None
        self._device = "unloaded"
        self._model_name = self._read_model_name(settings.model_path)

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def device_name(self) -> str:
        return self._device

    def load(self) -> None:
        """서버 시작 시 모델과 프로세서를 메모리에 적재한다."""
        if self._model is not None:
            return
        if not self._settings.model_path.is_dir():
            raise RuntimeError(
                f"STT model directory does not exist: {self._settings.model_path}"
            )

        import numpy as np
        import torch
        from transformers import (
            WhisperForConditionalGeneration,
            WhisperProcessor,
        )

        device = self._resolve_device(torch)
        dtype = torch.float16 if device.startswith("cuda") else torch.float32
        processor = WhisperProcessor.from_pretrained(
            self._settings.model_path,
            local_files_only=self._settings.local_files_only,
        )
        model = WhisperForConditionalGeneration.from_pretrained(
            self._settings.model_path,
            dtype=dtype,
            low_cpu_mem_usage=True,
            local_files_only=self._settings.local_files_only,
        )
        model.to(device).eval()

        self._numpy = np
        self._torch = torch
        self._processor = processor
        self._model = model
        self._device = device

    def health_check(self) -> bool:
        return self._model is not None and self._processor is not None

    def transcribe_encoded(self, audio_bytes: bytes) -> TranscriptionResult:
        """SoundFile이 해석할 수 있는 오디오 바이트를 추론한다."""
        if not self.health_check():
            raise RuntimeError("STT model is not loaded")

        import soundfile as sf

        try:
            waveform, sample_rate = sf.read(
                io.BytesIO(audio_bytes),
                dtype="float32",
                always_2d=True,
            )
        except (RuntimeError, TypeError, ValueError) as exception:
            raise InvalidAudioError("audio file cannot be decoded") from exception

        if waveform.shape[1] > 1:
            waveform = waveform.mean(axis=1)
        else:
            waveform = waveform[:, 0]
        return self._transcribe_waveform(waveform, int(sample_rate))

    def _transcribe_waveform(
        self,
        waveform: object,
        sample_rate: int,
    ) -> TranscriptionResult:
        np = self._numpy
        torch = self._torch
        processor = self._processor
        model = self._model
        if np is None or torch is None or processor is None or model is None:
            raise RuntimeError("STT model is not loaded")
        if sample_rate <= 0:
            raise InvalidAudioError("audio sample rate must be positive")

        samples = np.asarray(waveform, dtype=np.float32).reshape(-1)
        if samples.size == 0 or not np.isfinite(samples).all():
            raise InvalidAudioError("audio must contain finite samples")

        duration_seconds = samples.size / sample_rate
        self._validate_duration(duration_seconds)
        if sample_rate != self.target_sample_rate:
            samples = self._linear_resample(
                samples,
                sample_rate,
                self.target_sample_rate,
            )

        inputs = processor(
            samples,
            sampling_rate=self.target_sample_rate,
            return_tensors="pt",
            return_attention_mask=True,
        )
        input_dtype = torch.float16 if self._device.startswith("cuda") else torch.float32
        input_features = inputs.input_features.to(
            device=self._device,
            dtype=input_dtype,
        )
        attention_mask = getattr(inputs, "attention_mask", None)
        if attention_mask is not None:
            attention_mask = attention_mask.to(self._device)

        if self._device.startswith("cuda"):
            torch.cuda.synchronize(self._device)
        started = time.perf_counter()
        with torch.inference_mode():
            predicted_ids = model.generate(
                input_features,
                attention_mask=attention_mask,
                language="ko",
                task="transcribe",
                max_new_tokens=self._settings.max_new_tokens,
            )
        if self._device.startswith("cuda"):
            torch.cuda.synchronize(self._device)
        inference_seconds = time.perf_counter() - started

        text = processor.batch_decode(
            predicted_ids,
            skip_special_tokens=True,
        )[0].strip()
        return TranscriptionResult(
            text=text,
            duration_seconds=duration_seconds,
            inference_seconds=inference_seconds,
            model=self.model_name,
            device=self.device_name,
        )

    def _validate_duration(self, duration_seconds: float) -> None:
        if duration_seconds < self._settings.min_audio_seconds:
            raise InvalidAudioError(
                "audio is shorter than the configured minimum duration"
            )
        if duration_seconds > self._settings.max_audio_seconds:
            raise InvalidAudioError(
                "audio exceeds the configured maximum duration"
            )

    def _linear_resample(
        self,
        waveform: object,
        source_rate: int,
        target_rate: int,
    ) -> object:
        np = self._numpy
        if np is None:
            raise RuntimeError("STT model is not loaded")
        target_length = max(1, round(len(waveform) * target_rate / source_rate))
        source_positions = np.linspace(0.0, 1.0, num=len(waveform), endpoint=False)
        target_positions = np.linspace(0.0, 1.0, num=target_length, endpoint=False)
        return np.interp(target_positions, source_positions, waveform).astype(np.float32)

    def _resolve_device(self, torch: object) -> str:
        requested = self._settings.device.lower()
        if requested == "auto":
            return "cuda:0" if torch.cuda.is_available() else "cpu"
        if requested.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError("CUDA was requested but is not available")
        return self._settings.device

    @staticmethod
    def _read_model_name(model_path: Path) -> str:
        manifest_path = model_path / "merged_manifest.json"
        if manifest_path.is_file():
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                release = manifest.get("release")
                if isinstance(release, str) and release.strip():
                    return release.strip()
            except (OSError, ValueError, TypeError):
                pass
        return model_path.name


class FasterWhisperTranscriber:
    """CPU/GPU transcriber backed by faster-whisper and CTranslate2."""

    target_sample_rate = 16_000

    def __init__(self, settings: SttApiSettings) -> None:
        self._settings = settings
        self._model = None
        self._numpy = None
        self._device = "unloaded"
        self._model_name = self._read_model_name(settings.model_path)

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def device_name(self) -> str:
        return self._device

    def load(self) -> None:
        if self._model is not None:
            return
        if not self._settings.model_path.is_dir():
            raise RuntimeError(
                f"STT model directory does not exist: {self._settings.model_path}"
            )
        self._validate_ctranslate2_model(self._settings.model_path)

        import numpy as np
        from faster_whisper import WhisperModel

        device, device_index = self._resolve_device()
        compute_type = self._settings.compute_type
        self._model = WhisperModel(
            str(self._settings.model_path),
            device=device,
            device_index=device_index,
            compute_type=compute_type,
            cpu_threads=self._settings.cpu_threads,
            num_workers=1,
            local_files_only=self._settings.local_files_only,
        )
        self._numpy = np
        device_label = f"cuda:{device_index}" if device == "cuda" else device
        self._device = f"{device_label}:{compute_type}"

    def health_check(self) -> bool:
        return self._model is not None

    def transcribe_encoded(self, audio_bytes: bytes) -> TranscriptionResult:
        if not self.health_check():
            raise RuntimeError("STT model is not loaded")

        import soundfile as sf

        try:
            waveform, sample_rate = sf.read(
                io.BytesIO(audio_bytes),
                dtype="float32",
                always_2d=True,
            )
        except (RuntimeError, TypeError, ValueError) as exception:
            raise InvalidAudioError("audio file cannot be decoded") from exception

        if waveform.shape[1] > 1:
            waveform = waveform.mean(axis=1)
        else:
            waveform = waveform[:, 0]
        return self._transcribe_waveform(waveform, int(sample_rate))

    def _transcribe_waveform(
        self,
        waveform: object,
        sample_rate: int,
    ) -> TranscriptionResult:
        np = self._numpy
        model = self._model
        if np is None or model is None:
            raise RuntimeError("STT model is not loaded")
        if sample_rate <= 0:
            raise InvalidAudioError("audio sample rate must be positive")

        samples = np.asarray(waveform, dtype=np.float32).reshape(-1)
        if samples.size == 0 or not np.isfinite(samples).all():
            raise InvalidAudioError("audio must contain finite samples")
        duration_seconds = samples.size / sample_rate
        self._validate_duration(duration_seconds)
        if sample_rate != self.target_sample_rate:
            samples = self._linear_resample(
                samples,
                sample_rate,
                self.target_sample_rate,
            )

        started = time.perf_counter()
        # Keep decoding deterministic and preserve raw segment diagnostics.
        # Realtime audio is already segmented by WebRTC VAD; application-level
        # quality thresholds are decided after QA instead of silently dropping
        # a segment inside faster-whisper.
        segments, _ = model.transcribe(
            samples,
            language="ko",
            task="transcribe",
            beam_size=self._settings.beam_size,
            temperature=0.0,
            compression_ratio_threshold=None,
            log_prob_threshold=None,
            no_speech_threshold=None,
            condition_on_previous_text=False,
            vad_filter=False,
            without_timestamps=True,
            max_new_tokens=self._settings.max_new_tokens,
        )
        segment_list = list(segments)
        text = " ".join(
            segment.text.strip() for segment in segment_list
        ).strip()
        inference_seconds = time.perf_counter() - started
        return TranscriptionResult(
            text=text,
            duration_seconds=duration_seconds,
            inference_seconds=inference_seconds,
            model=self.model_name,
            device=self.device_name,
            no_speech_probability=_weighted_segment_metric(
                segment_list,
                "no_speech_prob",
            ),
            average_log_probability=_weighted_segment_metric(
                segment_list,
                "avg_logprob",
            ),
            compression_ratio=_weighted_segment_metric(
                segment_list,
                "compression_ratio",
            ),
        )

    def _validate_duration(self, duration_seconds: float) -> None:
        if duration_seconds < self._settings.min_audio_seconds:
            raise InvalidAudioError(
                "audio is shorter than the configured minimum duration"
            )
        if duration_seconds > self._settings.max_audio_seconds:
            raise InvalidAudioError(
                "audio exceeds the configured maximum duration"
            )

    def _linear_resample(
        self,
        waveform: object,
        source_rate: int,
        target_rate: int,
    ) -> object:
        np = self._numpy
        if np is None:
            raise RuntimeError("STT model is not loaded")
        target_length = max(1, round(len(waveform) * target_rate / source_rate))
        source_positions = np.linspace(0.0, 1.0, num=len(waveform), endpoint=False)
        target_positions = np.linspace(0.0, 1.0, num=target_length, endpoint=False)
        return np.interp(target_positions, source_positions, waveform).astype(np.float32)

    def _resolve_device(self) -> tuple[str, int]:
        requested = self._settings.device.lower()
        if requested == "auto":
            return "auto", 0
        if requested == "cpu":
            return "cpu", 0
        if requested == "cuda":
            return "cuda", 0
        if requested.startswith("cuda:"):
            raw_index = requested.partition(":")[2]
            try:
                device_index = int(raw_index)
            except ValueError as exception:
                raise RuntimeError(
                    "faster-whisper CUDA device must use cuda or cuda:N"
                ) from exception
            if device_index < 0:
                raise RuntimeError(
                    "faster-whisper CUDA device index must not be negative"
                )
            return "cuda", device_index
        raise RuntimeError("faster-whisper device must be cpu, cuda, or auto")

    @staticmethod
    def _validate_ctranslate2_model(model_path: Path) -> None:
        """Fail early when an unconverted Transformers directory is mounted."""
        required_files = ("model.bin", "config.json", "tokenizer.json")
        missing = [
            name for name in required_files if not (model_path / name).is_file()
        ]
        if missing:
            missing_text = ", ".join(missing)
            raise RuntimeError(
                "faster-whisper requires a CTranslate2 model directory; "
                f"missing {missing_text} in {model_path}. "
                "Convert the merged Transformers model before starting the API."
            )

    @staticmethod
    def _read_model_name(model_path: Path) -> str:
        manifest_path = model_path / "merged_manifest.json"
        if manifest_path.is_file():
            try:
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                release = manifest.get("release")
                if isinstance(release, str) and release.strip():
                    return release.strip()
            except (OSError, ValueError, TypeError):
                pass
        return model_path.name


def create_transcriber(settings: SttApiSettings) -> Transcriber:
    if settings.backend == "faster-whisper":
        return FasterWhisperTranscriber(settings)
    return WhisperTranscriber(settings)
