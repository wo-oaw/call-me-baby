from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from interest_extractor import KiwiInterestExtractor  # noqa: E402
from poc.ngram_experiment import (  # noqa: E402
    evaluate,
    load_test_samples,
)
from ngram_interest_extractor import (  # noqa: E402
    EojeolNgramInterestExtractor,
    generate_eojeol_ngrams,
)


class NgramExperimentTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.baseline = KiwiInterestExtractor()
        cls.ngram = EojeolNgramInterestExtractor()
        cls.samples = load_test_samples()

    def test_generates_two_and_three_eojeol_ngrams(self) -> None:
        result = self.baseline.extract("눈이 펑펑 내려서 눈사람을 만들었어.")
        ngrams = generate_eojeol_ngrams(result["text"], result["morphemes"])

        self.assertEqual(7, len(ngrams))
        self.assertIn("눈이 펑펑", {ngram.text for ngram in ngrams})
        self.assertIn("눈이 펑펑 내려서", {ngram.text for ngram in ngrams})

    def test_uses_context_to_separate_snow_and_eye(self) -> None:
        weather = self.ngram.extract("눈이 펑펑 내려서 눈사람을 만들었어.")
        body = self.ngram.extract("눈이 너무 간지러워서 자꾸 비볐어.")

        weather_keys = {candidate["interestKey"] for candidate in weather["candidates"]}
        body_keys = {candidate["interestKey"] for candidate in body["candidates"]}
        self.assertIn("WEATHER_SEASONS", weather_keys)
        self.assertNotIn("BODY_GROWTH", weather_keys)
        self.assertIn("BODY_GROWTH", body_keys)
        self.assertNotIn("WEATHER_SEASONS", body_keys)

    def test_does_not_match_substring_decoys(self) -> None:
        cases = {
            "강아지랑 공원에서 산책했어.": "EARTH_NATURE",
            "특별한 생일 선물을 받았어.": "SPACE_ASTRONOMY",
            "책상 위에 연필을 올려놨어.": "BOOK_PICTURE_BOOK",
        }

        for text, forbidden_key in cases.items():
            with self.subTest(text=text):
                result = self.ngram.extract(text)
                keys = {candidate["interestKey"] for candidate in result["candidates"]}
                self.assertNotIn(forbidden_key, keys)

    def test_ngram_comparison_uses_fixed_twenty_samples(self) -> None:
        self.assertEqual(20, len(self.samples))

        baseline_result = evaluate(self.baseline, self.samples)
        ngram_result = evaluate(self.ngram, self.samples)
        self.assertGreater(
            ngram_result["exactMatchAccuracy"],
            baseline_result["exactMatchAccuracy"],
        )


if __name__ == "__main__":
    unittest.main()
