from __future__ import annotations

import sys
import unittest
from pathlib import Path

import numpy as np


INTEREST_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(INTEREST_DIR))

from e5_interest_retriever import E5InterestRetriever, build_interest_passage  # noqa: E402
from interest_extractor import load_catalog  # noqa: E402


class FakeEncoder:
    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def encode(self, texts: list[str], **_: object) -> np.ndarray:
        self.calls.append(texts)
        embeddings: list[list[float]] = []
        for text in texts:
            if "공룡" in text or "화석" in text:
                embeddings.append([1.0, 0.0, 0.0])
            elif "음악" in text or "악기" in text:
                embeddings.append([0.0, 1.0, 0.0])
            else:
                embeddings.append([0.0, 0.0, 1.0])
        return np.asarray(embeddings, dtype=np.float32)


class E5InterestRetrieverTest(unittest.TestCase):
    def setUp(self) -> None:
        self.encoder = FakeEncoder()
        self.retriever = E5InterestRetriever(encoder=self.encoder)

    def test_builds_prefixed_passage_with_aliases(self) -> None:
        _, interests = load_catalog()
        passage = build_interest_passage(interests["DINOSAURS"])

        self.assertTrue(passage.text.startswith("passage: "))
        self.assertIn("공룡의 종류", passage.text)
        self.assertIn("관련 표현:", passage.text)

    def test_passage_embeddings_are_cached_in_memory(self) -> None:
        self.retriever.search("공룡 뼈가 있었어")
        self.retriever.search("악기 소리가 들렸어")

        passage_calls = [call for call in self.encoder.calls if len(call) == 51]
        query_calls = [call for call in self.encoder.calls if len(call) == 1]
        self.assertEqual(1, len(passage_calls))
        self.assertEqual(2, len(query_calls))

    def test_returns_ranked_semantic_candidates(self) -> None:
        result = self.retriever.search("공룡 뼈가 있었어", top_k=3)

        self.assertEqual(3, len(result["candidates"]))
        self.assertEqual("DINOSAURS", result["candidates"][0]["interestKey"])
        self.assertEqual("E5_SEMANTIC", result["candidates"][0]["method"])

    def test_scores_relations_from_cached_catalog_embeddings(self) -> None:
        scores = self.retriever.score_interest_relations(
            "DINOSAURS",
            ["DINOSAURS", "MUSIC_INSTRUMENTS"],
        )

        self.assertAlmostEqual(1.0, scores["DINOSAURS"])
        self.assertAlmostEqual(0.0, scores["MUSIC_INSTRUMENTS"])
        passage_calls = [call for call in self.encoder.calls if len(call) == 51]
        self.assertEqual(1, len(passage_calls))

    def test_validates_empty_text_and_top_k(self) -> None:
        with self.assertRaises(ValueError):
            self.retriever.search("")
        with self.assertRaises(ValueError):
            self.retriever.search("공룡", top_k=52)


if __name__ == "__main__":
    unittest.main()
