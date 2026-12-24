"""문맥 n-gram 추출기의 고정 샘플 성능과 지연 비교."""

from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Any, Sequence

from interest_extractor import KiwiInterestExtractor
from ngram_interest_extractor import EojeolNgramInterestExtractor


DEFAULT_TEST_PATH = Path(__file__).with_name("samples") / "single_char_ngram_test_v1.json"


def load_test_samples(path: Path | str = DEFAULT_TEST_PATH) -> list[dict[str, Any]]:
    with Path(path).open(encoding="utf-8") as file:
        raw = json.load(file)
    samples = raw.get("samples")
    if not isinstance(samples, list) or len(samples) != 20:
        raise ValueError("test set must contain exactly 20 samples")
    return samples


def evaluate(
    extractor: KiwiInterestExtractor,
    samples: Sequence[dict[str, Any]],
) -> dict[str, Any]:
    true_positive = 0
    false_positive = 0
    false_negative = 0
    exact_matches = 0
    cases: list[dict[str, Any]] = []

    for sample in samples:
        result = extractor.extract(sample["text"])
        candidate_keys = {
            candidate["interestKey"] for candidate in result["candidates"]
        }
        focus_keys = set(sample["focusInterestKeys"])
        expected = set(sample["expectedFocusInterestKeys"])
        predicted = candidate_keys & focus_keys

        true_positive += len(predicted & expected)
        false_positive += len(predicted - expected)
        false_negative += len(expected - predicted)
        exact_matches += predicted == expected
        cases.append(
            {
                "id": sample["id"],
                "focusAlias": sample["focusAlias"],
                "expected": sorted(expected),
                "predicted": sorted(predicted),
                "exactMatch": predicted == expected,
            }
        )

    precision = (
        true_positive / (true_positive + false_positive)
        if true_positive + false_positive
        else 0.0
    )
    recall = (
        true_positive / (true_positive + false_negative)
        if true_positive + false_negative
        else 0.0
    )
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    return {
        "sampleCount": len(samples),
        "exactMatchCount": exact_matches,
        "exactMatchAccuracy": exact_matches / len(samples),
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "truePositive": true_positive,
        "falsePositive": false_positive,
        "falseNegative": false_negative,
        "cases": cases,
    }


def measure_latency(
    extractor: KiwiInterestExtractor,
    samples: Sequence[dict[str, Any]],
    repeat: int,
) -> dict[str, float]:
    for sample in samples:
        extractor.extract(sample["text"])

    measurements: list[float] = []
    for _ in range(repeat):
        for sample in samples:
            start = time.perf_counter()
            extractor.extract(sample["text"])
            measurements.append((time.perf_counter() - start) * 1000)

    measurements.sort()
    p95_index = max(0, int(len(measurements) * 0.95) - 1)
    return {
        "meanMs": statistics.mean(measurements),
        "p95Ms": measurements[p95_index],
        "maxMs": max(measurements),
    }


def run_experiment(repeat: int = 50) -> dict[str, Any]:
    samples = load_test_samples()
    baseline = KiwiInterestExtractor()
    ngram = EojeolNgramInterestExtractor()

    return {
        "testSet": str(DEFAULT_TEST_PATH),
        "repeat": repeat,
        "baseline": {
            "metrics": evaluate(baseline, samples),
            "latency": measure_latency(baseline, samples, repeat),
        },
        "contextNgram": {
            "metrics": evaluate(ngram, samples),
            "latency": measure_latency(ngram, samples, repeat),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compare baseline and context N-gram matching."
    )
    parser.add_argument("--repeat", type=int, default=50)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.repeat < 1:
        parser.error("--repeat must be at least 1")

    report = run_experiment(args.repeat)
    serialized = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(serialized + "\n", encoding="utf-8")
    print(serialized)


if __name__ == "__main__":
    main()
