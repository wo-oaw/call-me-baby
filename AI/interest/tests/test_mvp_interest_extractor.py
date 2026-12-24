from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(INTEREST_DIR))

from mvp_interest_extractor import MvpInterestExtractor  # noqa: E402
from poc.mvp_experiment import evaluate_pending, load_mvp_samples  # noqa: E402


class MvpInterestExtractorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.extractor = MvpInterestExtractor()

    @staticmethod
    def _by_key(result: dict) -> dict[str, dict]:
        return {
            candidate["interestKey"]: candidate
            for candidate in result["candidates"]
        }

    def test_fixed_mvp_samples(self) -> None:
        sample_path = (
            INTEREST_DIR / "poc" / "samples" / "mvp_interest_test_v1.json"
        )
        with sample_path.open(encoding="utf-8") as file:
            samples = json.load(file)["samples"]

        self.assertEqual(24, len(samples))
        for sample in samples:
            with self.subTest(sample=sample["id"]):
                result = self.extractor.extract_session(sample["utterances"])
                by_key = self._by_key(result)
                for expected in sample["expectedCandidates"]:
                    actual = by_key[expected["interestKey"]]
                    self.assertEqual(expected["preference"], actual["preference"])
                    self.assertEqual(
                        expected["eligibleForPending"],
                        actual["eligibleForPending"],
                    )
                    if "matchType" in expected:
                        self.assertIn(expected["matchType"], actual["matchTypes"])
                self.assertEqual(
                    sample.get("expectedSkippedCount", 0), len(result["skipped"])
                )

    def test_same_utterance_is_counted_once(self) -> None:
        result = self.extractor.extract_session(["공룡 공룡을 봤어."])
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertEqual(1, dinosaur["distinctUtteranceCount"])
        self.assertFalse(dinosaur["eligibleForPending"])

    def test_preference_is_associated_by_clause(self) -> None:
        result = self.extractor.extract_session(
            ["축구는 싫고 공룡은 좋아해."]
        )
        candidates = self._by_key(result)

        self.assertEqual("NEGATIVE", candidates["BALL_SPORTS"]["preference"])
        self.assertEqual("POSITIVE", candidates["DINOSAURS"]["preference"])

    def test_positive_negative_conflict_is_not_pending(self) -> None:
        result = self.extractor.extract_session(
            ["공룡 좋아해.", "오늘은 공룡 싫어."]
        )
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertEqual("UNKNOWN", dinosaur["preference"])
        self.assertEqual("PREFERENCE_CONFLICT", dinosaur["eligibleReason"])
        self.assertFalse(dinosaur["eligibleForPending"])

    def test_same_utterance_conflict_is_not_pending(self) -> None:
        result = self.extractor.extract_session(
            ["공룡은 좋아하지만 공룡은 싫어."]
        )
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertEqual("UNKNOWN", dinosaur["preference"])
        self.assertEqual("PREFERENCE_CONFLICT", dinosaur["eligibleReason"])
        self.assertFalse(dinosaur["eligibleForPending"])

    def test_parent_speech_is_not_an_input_field(self) -> None:
        result = self.extractor.extract_session(["레고 좋아해."])
        self.assertEqual("CHILD_FINAL_STT_ONLY", result["inputPolicy"])

    def test_pending_evaluation_uses_fixed_samples(self) -> None:
        samples = load_mvp_samples()
        metrics = evaluate_pending(self.extractor, samples)

        self.assertEqual(24, metrics["sampleCount"])
        self.assertEqual(1.0, metrics["candidateDetectionRecall"])


if __name__ == "__main__":
    unittest.main()
