from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import numpy as np

from AI.stt.config import SttApiSettings
from AI.stt.transcriber import FasterWhisperTranscriber


class FasterWhisperModelValidationTest(unittest.TestCase):
    def settings(
        self,
        model_path: Path,
        *,
        device: str = "cuda",
    ) -> SttApiSettings:
        return SttApiSettings(
            model_path=model_path,
            internal_api_key="a" * 32,
            backend="faster-whisper",
            device=device,
            compute_type="float16",
            beam_size=2,
            max_new_tokens=64,
        )

    def test_rejects_unconverted_transformers_directory_before_import(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            model_path = Path(directory)
            (model_path / "config.json").write_text("{}", encoding="utf-8")
            transcriber = FasterWhisperTranscriber(self.settings(model_path))

            with self.assertRaisesRegex(RuntimeError, "CTranslate2"):
                transcriber.load()

    def test_accepts_required_ctranslate2_artifacts(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            model_path = Path(directory)
            for file_name in ("model.bin", "config.json", "tokenizer.json"):
                (model_path / file_name).write_bytes(b"test")

            FasterWhisperTranscriber._validate_ctranslate2_model(model_path)

    def test_resolves_explicit_cuda_index_and_preserves_auto(self) -> None:
        indexed = FasterWhisperTranscriber(
            self.settings(Path("model"), device="cuda:2")
        )
        automatic = FasterWhisperTranscriber(
            self.settings(Path("model"), device="auto")
        )

        self.assertEqual(("cuda", 2), indexed._resolve_device())
        self.assertEqual(("auto", 0), automatic._resolve_device())

    def test_uses_deterministic_unfiltered_decode_for_quality_metrics(self) -> None:
        class Segment:
            def __init__(
                self,
                text: str,
                start: float,
                end: float,
                no_speech_prob: float,
                avg_logprob: float,
                compression_ratio: float,
            ) -> None:
                self.text = text
                self.start = start
                self.end = end
                self.no_speech_prob = no_speech_prob
                self.avg_logprob = avg_logprob
                self.compression_ratio = compression_ratio

        class Model:
            def __init__(self) -> None:
                self.options: dict[str, object] = {}

            def transcribe(self, _samples: object, **options: object):
                self.options = options
                return iter(
                    [
                        Segment("오늘은", 0.0, 1.0, 0.1, -0.2, 1.0),
                        Segment("맑아요", 1.0, 3.0, 0.4, -0.5, 1.6),
                    ]
                ), object()

        model = Model()
        transcriber = FasterWhisperTranscriber(self.settings(Path("model")))
        transcriber._model = model
        transcriber._numpy = np
        transcriber._device = "cuda:0:float16"

        result = transcriber._transcribe_waveform(
            np.zeros(16_000 * 3, dtype=np.float32),
            16_000,
        )

        self.assertEqual("오늘은 맑아요", result.text)
        self.assertAlmostEqual(0.3, result.no_speech_probability)
        self.assertAlmostEqual(-0.4, result.average_log_probability)
        self.assertAlmostEqual(1.4, result.compression_ratio)
        self.assertEqual(2, model.options["beam_size"])
        self.assertEqual(0.0, model.options["temperature"])
        self.assertIsNone(model.options["no_speech_threshold"])
        self.assertIsNone(model.options["log_prob_threshold"])
        self.assertIsNone(model.options["compression_ratio_threshold"])
        self.assertFalse(model.options["condition_on_previous_text"])
        self.assertFalse(model.options["vad_filter"])
        self.assertEqual(64, model.options["max_new_tokens"])


if __name__ == "__main__":
    unittest.main()
