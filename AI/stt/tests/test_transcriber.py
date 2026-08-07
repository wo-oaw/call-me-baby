from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from AI.stt.config import SttApiSettings
from AI.stt.transcriber import FasterWhisperTranscriber


class FasterWhisperModelValidationTest(unittest.TestCase):
    def settings(self, model_path: Path) -> SttApiSettings:
        return SttApiSettings(
            model_path=model_path,
            internal_api_key="a" * 32,
            backend="faster-whisper",
            device="cuda",
            compute_type="float16",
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


if __name__ == "__main__":
    unittest.main()
