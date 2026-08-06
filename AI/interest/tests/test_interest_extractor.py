from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(INTEREST_DIR))

from interest_extractor import (  # noqa: E402
    DEFAULT_CATALOG_PATH,
    KiwiInterestExtractor,
    codepoint_length,
    load_catalog,
)


class CatalogTest(unittest.TestCase):
    def test_catalog_is_valid_for_mvp(self) -> None:
        categories, interests = load_catalog(DEFAULT_CATALOG_PATH)

        self.assertEqual(10, len(categories))
        self.assertEqual(51, len(interests))
        self.assertTrue(all(interest.realtime_name for interest in interests.values()))
        self.assertTrue(
            all(
                not any(
                    separator in interest.realtime_name
                    for separator in ("·", ",", "/")
                )
                for interest in interests.values()
            )
        )
        self.assertTrue(
            all(
                codepoint_length(alias) >= 2
                for interest in interests.values()
                for alias in interest.aliases
            )
        )


class KiwiInterestExtractorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.extractor = KiwiInterestExtractor()

    def candidate_keys(self, text: str) -> set[str]:
        result = self.extractor.extract(text)
        return {candidate["interestKey"] for candidate in result["candidates"]}

    def test_matches_brand_alias(self) -> None:
        self.assertIn(
            "BLOCK_CONSTRUCTION",
            self.candidate_keys("나는 레고로 우주선을 만드는 게 제일 좋아."),
        )

    def test_does_not_match_alias_inside_another_word(self) -> None:
        keys = self.candidate_keys("어제 로블록스에서 친구랑 게임했어.")

        self.assertIn("DIGITAL_GAMES", keys)
        self.assertNotIn("BLOCK_CONSTRUCTION", keys)

    def test_returns_all_candidates_for_shared_alias(self) -> None:
        keys = self.candidate_keys("나는 커서 의사가 되고 싶어.")

        self.assertIn("HEALTH_SAFETY", keys)
        self.assertIn("JOBS_COMMUNITY", keys)

    def test_does_not_restore_removed_single_character_alias(self) -> None:
        keys = self.candidate_keys("오늘은 눈이 많이 와.")

        self.assertNotIn("BODY_GROWTH", keys)
        self.assertNotIn("WEATHER_SEASONS", keys)

    def test_keeps_negative_topic_as_lexical_candidate(self) -> None:
        self.assertIn("BALL_SPORTS", self.candidate_keys("나는 축구가 싫어."))

    def test_result_contains_parent_facing_category_name(self) -> None:
        result = self.extractor.extract("티라노사우루스가 제일 좋아.")
        dinosaur = next(
            candidate
            for candidate in result["candidates"]
            if candidate["interestKey"] == "DINOSAURS"
        )

        self.assertEqual("공룡", dinosaur["interestName"])
        self.assertEqual("생명·자연·과학", dinosaur["categoryName"])

    def test_catalog_keeps_storage_name_and_realtime_name_separate(self) -> None:
        _, interests = load_catalog(DEFAULT_CATALOG_PATH)

        self.assertEqual("건강·안전", interests["HEALTH_SAFETY"].name)
        self.assertEqual("건강", interests["HEALTH_SAFETY"].realtime_name)

    def test_sample_expectations_are_detected(self) -> None:
        sample_path = (
            INTEREST_DIR / "poc" / "samples" / "sample_utterances.json"
        )
        with sample_path.open(encoding="utf-8") as file:
            samples = json.load(file)

        failures: list[str] = []
        for sample in samples:
            actual = self.candidate_keys(sample["text"])
            expected = set(sample["expectedInterestKeys"])
            missing = expected - actual
            if missing:
                failures.append(f"{sample['id']}: missing {sorted(missing)}")

        self.assertEqual([], failures)


if __name__ == "__main__":
    unittest.main()
