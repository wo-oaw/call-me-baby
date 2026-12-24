from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(INTEREST_DIR))

from hybrid_interest_extractor import HybridInterestExtractor  # noqa: E402


class FakeSemanticRetriever:
    def __init__(self, similarity: float = 0.9, margin: float = 0.1) -> None:
        self.similarity = similarity
        self.margin = margin

    def search_batch(self, texts: list[str], top_k: int = 3) -> list[dict]:
        return [
            {
                "text": text,
                "top1Top2Margin": self.margin,
                "candidates": [
                    {
                        "interestKey": "DINOSAURS",
                        "rank": 1,
                        "similarity": self.similarity,
                    }
                ],
            }
            for text in texts
        ]


class HybridInterestExtractorTest(unittest.TestCase):
    @staticmethod
    def _by_key(result: dict) -> dict[str, dict]:
        return {
            candidate["interestKey"]: candidate
            for candidate in result["candidates"]
        }

    def test_e5_only_candidate_is_decided_after_merge(self) -> None:
        extractor = HybridInterestExtractor(FakeSemanticRetriever())
        result = extractor.extract("아주 옛날에 살던 거대한 생물을 좋아해.")
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertIn("SEMANTIC", dinosaur["matchTypes"])
        self.assertEqual("POSITIVE", dinosaur["preference"])
        self.assertTrue(dinosaur["eligibleForPending"])
        semantic_evidence = dinosaur["semanticEvidence"][0]
        self.assertEqual(0.9, semantic_evidence["top1Similarity"])
        self.assertIsNone(semantic_evidence["top2Similarity"])
        self.assertEqual(0.1, semantic_evidence["top1Top2Margin"])
        self.assertEqual("AFTER_CANDIDATE_MERGE", result["hybridPolicy"]["decisionStage"])

    def test_e5_unknown_repetition_becomes_pending(self) -> None:
        extractor = HybridInterestExtractor(FakeSemanticRetriever())
        result = extractor.extract_session(
            ["아주 옛날에 살던 큰 생물을 봤어.", "그 거대한 생물은 정말 컸어."]
        )
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertEqual("UNKNOWN", dinosaur["preference"])
        self.assertEqual("REPEATED_MENTION", dinosaur["eligibleReason"])
        self.assertTrue(dinosaur["eligibleForPending"])

    def test_e5_negative_candidate_is_not_pending(self) -> None:
        extractor = HybridInterestExtractor(FakeSemanticRetriever())
        result = extractor.extract("아주 옛날의 거대한 생물은 싫어.")
        dinosaur = self._by_key(result)["DINOSAURS"]

        self.assertEqual("NEGATIVE", dinosaur["preference"])
        self.assertFalse(dinosaur["eligibleForPending"])

    def test_below_threshold_semantic_candidate_is_removed(self) -> None:
        extractor = HybridInterestExtractor(FakeSemanticRetriever(0.59))
        result = extractor.extract("아주 옛날에 살던 거대한 생물을 봤어.")

        self.assertNotIn("DINOSAURS", self._by_key(result))

    def test_low_margin_e5_only_candidate_is_removed(self) -> None:
        extractor = HybridInterestExtractor(
            FakeSemanticRetriever(similarity=0.65, margin=0.001)
        )
        result = extractor.extract("아주 옛날에 살던 거대한 생물을 봤어.")

        self.assertNotIn("DINOSAURS", self._by_key(result))


if __name__ == "__main__":
    unittest.main()
