from __future__ import annotations

import unittest
from types import SimpleNamespace

from AI.stt.transcriber import _weighted_segment_metric


class SegmentMetricAggregationTest(unittest.TestCase):
    def test_uses_segment_duration_as_weight(self) -> None:
        segments = [
            SimpleNamespace(start=0.0, end=1.0, no_speech_prob=0.1),
            SimpleNamespace(start=1.0, end=4.0, no_speech_prob=0.5),
        ]

        self.assertAlmostEqual(
            0.4,
            _weighted_segment_metric(segments, "no_speech_prob"),
        )

    def test_returns_none_when_backend_does_not_supply_metric(self) -> None:
        self.assertIsNone(
            _weighted_segment_metric([SimpleNamespace()], "avg_logprob")
        )


if __name__ == "__main__":
    unittest.main()
