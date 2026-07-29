from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Any, Sequence

from interest_extractor import KiwiInterestExtractor
from mvp_interest_extractor import MvpInterestExtractor
from .ngram_experiment import evaluate, load_test_samples, measure_latency


DEFAULT_MVP_TEST_PATH = Path(__file__).with_name("samples") / "mvp_interest_test_v1.json"


def load_mvp_samples(
    path: Path | str = DEFAULT_MVP_TEST_PATH,
) -> list[dict[str, Any]]:
    with Path(path).open(encoding="utf-8") as file:
        raw = json.load(file)
    samples = raw.get("samples")
    if not isinstance(samples, list) or len(samples) != 24:
        raise ValueError("MVP test set must contain exactly 24 samples")
    return samples


def evaluate_pending(
    extractor: MvpInterestExtractor,
    samples: Sequence[dict[str, Any]],
) -> dict[str, Any]:
    true_positive = 0
    false_positive = 0
    false_negative = 0
    session_exact = 0
    expected_candidate_count = 0
    found_candidate_count = 0
    preference_correct = 0
    match_type_correct = 0
    match_type_count = 0
    cases: list[dict[str, Any]] = []

    for sample in samples:
        result = extractor.extract_session(sample["utterances"])
        by_key = {
            candidate["interestKey"]: candidate
            for candidate in result["candidates"]
        }
        expected_pending = {
            expected["interestKey"]
            for expected in sample["expectedCandidates"]
            if expected["eligibleForPending"]
        }
        predicted_pending = {
            key
            for key, candidate in by_key.items()
            if candidate["eligibleForPending"]
        }

        true_positive += len(expected_pending & predicted_pending)
        false_positive += len(predicted_pending - expected_pending)
        false_negative += len(expected_pending - predicted_pending)
        session_exact += expected_pending == predicted_pending

        candidate_results: list[dict[str, Any]] = []
        for expected in sample["expectedCandidates"]:
            expected_candidate_count += 1
            actual = by_key.get(expected["interestKey"])
            if actual is not None:
                found_candidate_count += 1
                preference_correct += actual["preference"] == expected["preference"]
                if "matchType" in expected:
                    match_type_count += 1
                    match_type_correct += expected["matchType"] in actual["matchTypes"]
            candidate_results.append(
                {
                    "interestKey": expected["interestKey"],
                    "expectedPreference": expected["preference"],
                    "predictedPreference": (
                        actual["preference"] if actual is not None else None
                    ),
                    "found": actual is not None,
                }
            )

        cases.append(
            {
                "id": sample["id"],
                "expectedPending": sorted(expected_pending),
                "predictedPending": sorted(predicted_pending),
                "pendingExact": expected_pending == predicted_pending,
                "candidates": candidate_results,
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
        "pendingSessionExactCount": session_exact,
        "pendingSessionExactAccuracy": session_exact / len(samples),
        "pendingPrecision": precision,
        "pendingRecall": recall,
        "pendingF1": f1,
        "candidateDetectionRecall": found_candidate_count / expected_candidate_count,
        "preferenceAccuracy": preference_correct / expected_candidate_count,
        "contextMatchTypeAccuracy": (
            match_type_correct / match_type_count if match_type_count else None
        ),
        "truePositive": true_positive,
        "falsePositive": false_positive,
        "falseNegative": false_negative,
        "cases": cases,
    }


def measure_session_latency(
    extractor: MvpInterestExtractor,
    samples: Sequence[dict[str, Any]],
    repeat: int,
) -> dict[str, float]:
    for sample in samples:
        extractor.extract_session([sample["text"]])

    measurements: list[float] = []
    for _ in range(repeat):
        for sample in samples:
            start = time.perf_counter()
            extractor.extract_session([sample["text"]])
            measurements.append((time.perf_counter() - start) * 1000)

    measurements.sort()
    p95_index = max(0, int(len(measurements) * 0.95) - 1)
    return {
        "meanMs": statistics.mean(measurements),
        "p95Ms": measurements[p95_index],
        "maxMs": max(measurements),
    }


def run_experiment(repeat: int = 50) -> dict[str, Any]:
    focus_samples = load_test_samples()
    mvp_samples = load_mvp_samples()
    baseline = KiwiInterestExtractor()
    final_mvp = MvpInterestExtractor()

    return {
        "comparisonTestSet": "poc/samples/single_char_ngram_test_v1.json",
        "mvpDecisionTestSet": "poc/samples/mvp_interest_test_v1.json",
        "repeat": repeat,
        "baselineBeforeNgram": {
            "focusCandidateMetrics": evaluate(baseline, focus_samples),
            "singleUtteranceLatency": measure_latency(
                baseline, focus_samples, repeat
            ),
            "preferenceAndPending": "NOT_SUPPORTED",
        },
        "finalKiwiMvp": {
            "focusCandidateMetrics": evaluate(final_mvp, focus_samples),
            "singleUtteranceSessionLatency": measure_session_latency(
                final_mvp, focus_samples, repeat
            ),
            "preferenceAndPendingMetrics": evaluate_pending(
                final_mvp, mvp_samples
            ),
        },
    }


def summarize(report: dict[str, Any]) -> dict[str, Any]:
    baseline = report["baselineBeforeNgram"]
    final_mvp = report["finalKiwiMvp"]
    return {
        "comparisonTestSet": report["comparisonTestSet"],
        "mvpDecisionTestSet": report["mvpDecisionTestSet"],
        "repeat": report["repeat"],
        "baselineBeforeNgram": {
            "focusCandidateMetrics": {
                key: value
                for key, value in baseline["focusCandidateMetrics"].items()
                if key != "cases"
            },
            "singleUtteranceLatency": baseline["singleUtteranceLatency"],
            "preferenceAndPending": baseline["preferenceAndPending"],
        },
        "finalKiwiMvp": {
            "focusCandidateMetrics": {
                key: value
                for key, value in final_mvp["focusCandidateMetrics"].items()
                if key != "cases"
            },
            "singleUtteranceSessionLatency": final_mvp[
                "singleUtteranceSessionLatency"
            ],
            "preferenceAndPendingMetrics": {
                key: value
                for key, value in final_mvp[
                    "preferenceAndPendingMetrics"
                ].items()
                if key != "cases"
            },
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compare pre-N-gram baseline and final MVP interest extraction."
    )
    parser.add_argument("--repeat", type=int, default=50)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--summary", action="store_true")
    args = parser.parse_args()
    if args.repeat < 1:
        parser.error("--repeat must be at least 1")

    report = run_experiment(args.repeat)
    serialized = json.dumps(
        summarize(report) if args.summary else report,
        ensure_ascii=False,
        indent=2,
    )
    if args.output:
        args.output.write_text(serialized + "\n", encoding="utf-8")
    print(serialized)


if __name__ == "__main__":
    main()
