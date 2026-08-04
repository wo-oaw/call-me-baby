from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Any, Sequence

from .e5_experiment import (
    classification_metrics,
    retrieval_metrics,
    top1_margin_predictions,
)
from e5_interest_retriever import E5InterestRetriever
from hybrid_interest_extractor import HybridInterestExtractor, load_hybrid_config


DEFAULT_HOLDOUT_PATH = (
    Path(__file__).with_name("samples") / "hybrid_session_holdout_v1.json"
)


def load_holdout(
    path: Path | str = DEFAULT_HOLDOUT_PATH,
) -> list[dict[str, Any]]:
    with Path(path).open(encoding="utf-8") as file:
        raw = json.load(file)
    samples = raw.get("samples")
    if not isinstance(samples, list) or len(samples) != 20:
        raise ValueError("holdout must contain exactly 20 samples")
    if raw.get("frozenBeforePolicyEvaluation") is not True:
        raise ValueError("holdout must be frozen before policy evaluation")
    return samples


def evaluate_sessions(
    extractor: HybridInterestExtractor,
    samples: Sequence[dict[str, Any]],
) -> dict[str, Any]:
    expected_topics: list[set[str]] = []
    predicted_topics: list[set[str]] = []
    expected_pending: list[set[str]] = []
    predicted_pending: list[set[str]] = []
    cases: list[dict[str, Any]] = []
    latency: list[float] = []
    utterance_count = 0

    for sample in samples:
        start = time.perf_counter()
        result = extractor.extract_session(sample["childUtterances"])
        latency.append((time.perf_counter() - start) * 1000)
        utterance_count += len(sample["childUtterances"])

        expected_topic_set = set(sample["expectedInterestKeys"])
        predicted_topic_set = {
            candidate["interestKey"] for candidate in result["candidates"]
        }
        expected_pending_set = set(sample["expectedPendingKeys"])
        predicted_pending_set = {
            candidate["interestKey"]
            for candidate in result["candidates"]
            if candidate["eligibleForPending"]
        }
        expected_topics.append(expected_topic_set)
        predicted_topics.append(predicted_topic_set)
        expected_pending.append(expected_pending_set)
        predicted_pending.append(predicted_pending_set)
        cases.append(
            {
                "id": sample["id"],
                "expectedTopics": sorted(expected_topic_set),
                "predictedTopics": sorted(predicted_topic_set),
                "expectedPending": sorted(expected_pending_set),
                "predictedPending": sorted(predicted_pending_set),
                "pendingExact": expected_pending_set == predicted_pending_set,
            }
        )

    latency.sort()
    p95_index = max(0, int(len(latency) * 0.95) - 1)
    return {
        "topicMetrics": classification_metrics(expected_topics, predicted_topics),
        "pendingMetrics": classification_metrics(expected_pending, predicted_pending),
        "latency": {
            "sessionMeanMs": statistics.mean(latency),
            "sessionP95Ms": latency[p95_index],
            "perUtteranceMeanMs": sum(latency) / utterance_count,
        },
        "cases": cases,
    }


def run_experiment(device: str = "cpu") -> dict[str, Any]:
    samples = load_holdout()
    config = load_hybrid_config()
    retriever = E5InterestRetriever(
        passage_variant=config["passageVariant"],
        device=device,
    )
    retriever.warm_up()
    legacy = HybridInterestExtractor(
        semantic_retriever=retriever,
        semantic_candidate_policy="TOP3_THRESHOLD",
    )
    conservative = HybridInterestExtractor(semantic_retriever=retriever)

    legacy_result = evaluate_sessions(legacy, samples)
    conservative_result = evaluate_sessions(conservative, samples)
    window_results = retriever.search_batch(
        [" ".join(sample["childUtterances"]) for sample in samples],
        top_k=len(retriever.passages),
    )
    window_predictions = top1_margin_predictions(
        window_results,
        float(config["minSimilarity"]),
        float(config["minTop1Top2Margin"]),
    )
    expected_topics = [set(sample["expectedInterestKeys"]) for sample in samples]
    conservative_topics = [
        set(case["predictedTopics"])
        for case in conservative_result["cases"]
    ]
    context_hybrid = [
        current | window
        for current, window in zip(conservative_topics, window_predictions)
    ]

    return {
        "holdout": "poc/samples/hybrid_session_holdout_v1.json",
        "holdoutUsedForCalibration": False,
        "device": device,
        "legacyTop3Threshold": legacy_result,
        "kiwiFrequencyE5Conservative": conservative_result,
        "windowedE5": {
            "retrieval": retrieval_metrics(samples, window_results),
            "top1ScoreMargin": classification_metrics(
                expected_topics, window_predictions
            ),
            "conservativeHybridUnionWindow": classification_metrics(
                expected_topics, context_hybrid
            ),
        },
    }


def summarize(report: dict[str, Any]) -> dict[str, Any]:
    return {
        "holdout": report["holdout"],
        "holdoutUsedForCalibration": report["holdoutUsedForCalibration"],
        "device": report["device"],
        "legacyTop3Threshold": {
            key: value
            for key, value in report["legacyTop3Threshold"].items()
            if key != "cases"
        },
        "kiwiFrequencyE5Conservative": {
            key: value
            for key, value in report["kiwiFrequencyE5Conservative"].items()
            if key != "cases"
        },
        "windowedE5": report["windowedE5"],
        "conservativeFailedPendingCases": [
            case
            for case in report["kiwiFrequencyE5Conservative"]["cases"]
            if not case["pendingExact"]
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluate legacy and conservative hybrid policies on frozen sessions."
    )
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--summary", action="store_true")
    args = parser.parse_args()

    report = run_experiment(args.device)
    print(
        json.dumps(
            summarize(report) if args.summary else report,
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
