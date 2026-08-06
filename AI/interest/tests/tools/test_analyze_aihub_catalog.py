from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR / "tools"))

from analyze_aihub_catalog import analyze  # noqa: E402


class AnalyzeAiHubCatalogTest(unittest.TestCase):
    def test_outputs_only_aggregates_for_selected_ages(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            catalog = root / "catalog.json"
            catalog.write_text(
                json.dumps(
                    {
                        "interests": [
                            {
                                "key": "DINOSAURS",
                                "name": "공룡",
                                "aliases": ["티라노사우루스"],
                            }
                        ]
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            self._write_label(root / "age7.json", 7, "티라노사우루스가 좋아", "공룡 이야기")
            self._write_label(root / "age8.json", 8, "로봇이 좋아", "로봇 이야기")

            result = analyze(
                root,
                catalog,
                top=10,
                candidate_terms=("티라노사우루스", "로봇"),
            )

            self.assertEqual(1, result["counts"]["selectedUtterances"])
            self.assertEqual(1, result["counts"]["normalizedAliasMatchedUtterances"])
            self.assertEqual(1.0, result["counts"]["normalizedAliasCoverage"])
            self.assertNotIn("티라노사우루스가 좋아", json.dumps(result, ensure_ascii=False))
            self.assertTrue(result["privacy"]["containsRawUtterances"] is False)
            self.assertEqual(
                [
                    {"term": "티라노사우루스", "count": 1},
                    {"term": "로봇", "count": 0},
                ],
                result["candidateTermCounts"],
            )

    @staticmethod
    def _write_label(path: Path, age: int, text: str, theme: str) -> None:
        path.write_text(
            json.dumps(
                {
                    "발화정보": {"stt": text, "fileNm": "private.wav"},
                    "대화정보": {"convrsThema": theme},
                    "녹음자정보": {"age": age, "recorderId": "private-id"},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )


if __name__ == "__main__":
    unittest.main()
