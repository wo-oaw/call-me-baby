from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from poc.e5_experiment import (  # noqa: E402
    calibrate_threshold,
    classification_metrics,
    load_samples,
    predictions_at_threshold,
)


class E5ExperimentTest(unittest.TestCase):
    def test_uses_fixed_dev_and_test_splits(self) -> None:
        dev, test = load_samples()

        self.assertEqual(20, len(dev))
        self.assertEqual(20, len(test))
        self.assertTrue(any(not sample["expectedInterestKeys"] for sample in dev))
        self.assertTrue(any(not sample["expectedInterestKeys"] for sample in test))

    def test_calibrates_threshold_from_given_results(self) -> None:
        samples = [
            {"expectedInterestKeys": ["A"]},
            {"expectedInterestKeys": []},
        ]
        results = [
            {"candidates": [
                {"interestKey": "A", "similarity": 0.8},
                {"interestKey": "B", "similarity": 0.4},
            ]},
            {"candidates": [
                {"interestKey": "B", "similarity": 0.6},
                {"interestKey": "A", "similarity": 0.3},
            ]},
        ]

        calibration = calibrate_threshold(samples, results, top_k=2)
        predicted = predictions_at_threshold(
            results, calibration["threshold"], top_k=2
        )

        self.assertEqual([{"A"}, set()], predicted)
        self.assertEqual(1.0, calibration["metrics"]["f1"])

    def test_classification_metrics_penalize_extra_candidates(self) -> None:
        metrics = classification_metrics(
            [{"A"}, set()],
            [{"A", "B"}, {"C"}],
        )

        self.assertEqual(1, metrics["truePositive"])
        self.assertEqual(2, metrics["falsePositive"])
        self.assertLess(metrics["precision"], 1.0)


if __name__ == "__main__":
    unittest.main()
