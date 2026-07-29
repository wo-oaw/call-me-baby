from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from poc.hybrid_holdout_experiment import load_holdout  # noqa: E402


class HybridHoldoutExperimentTest(unittest.TestCase):
    def test_loads_frozen_twenty_session_holdout(self) -> None:
        samples = load_holdout()

        self.assertEqual(20, len(samples))
        self.assertTrue(any(len(sample["childUtterances"]) > 1 for sample in samples))
        self.assertTrue(any(not sample["expectedPendingKeys"] for sample in samples))


if __name__ == "__main__":
    unittest.main()
