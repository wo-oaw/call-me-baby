from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Any, Sequence

from e5_interest_retriever import E5InterestRetriever
from hybrid_interest_extractor import HybridInterestExtractor
from mvp_interest_extractor import MvpInterestExtractor


DEFAULT_TEST_PATH = Path(__file__).with_name("samples") / "e5_semantic_test_v1.json"
PASSAGE_VARIANTS = ("NAME_DESCRIPTION", "NAME_DESCRIPTION_ALIASES")


def load_samples(
    path: Path | str = DEFAULT_TEST_PATH,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    with Path(path).open(encoding="utf-8") as file:
        raw = json.load(file)
    dev = raw.get("dev")
    test = raw.get("test")
    if not isinstance(dev, list) or len(dev) != 20:
        raise ValueError("dev set must contain exactly 20 samples")
    if not isinstance(test, list) or len(test) != 20:
        raise ValueError("test set must contain exactly 20 samples")
    return dev, test


def classification_metrics(
    expected_sets: Sequence[set[str]],
    predicted_sets: Sequence[set[str]],
) -> dict[str, Any]:
    if len(expected_sets) != len(predicted_sets) or not expected_sets:
        raise ValueError("expected and predicted sets must have the same non-zero length")

    true_positive = sum(
        len(expected & predicted)
        for expected, predicted in zip(expected_sets, predicted_sets)
    )
    false_positive = sum(
        len(predicted - expected)
        for expected, predicted in zip(expected_sets, predicted_sets)
    )
    false_negative = sum(
        len(expected - predicted)
        for expected, predicted in zip(expected_sets, predicted_sets)
    )
    exact = sum(
        expected == predicted
        for expected, predicted in zip(expected_sets, predicted_sets)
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
        "sampleCount": len(expected_sets),
        "exactMatchCount": exact,
        "exactMatchAccuracy": exact / len(expected_sets),
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "truePositive": true_positive,
        "falsePositive": false_positive,
        "falseNegative": false_negative,
    }


def retrieval_metrics(
    samples: Sequence[dict[str, Any]],
    results: Sequence[dict[str, Any]],
) -> dict[str, float]:
    reciprocal_ranks: list[float] = []
    expected_count = 0
    hit_at_1 = 0
    hit_at_3 = 0

    for sample, result in zip(samples, results):
        ranks = {
            candidate["interestKey"]: candidate["rank"]
            for candidate in result["candidates"]
        }
        for interest_key in sample["expectedInterestKeys"]:
            expected_count += 1
            rank = ranks.get(interest_key)
            reciprocal_ranks.append(1.0 / rank if rank is not None else 0.0)
            hit_at_1 += rank == 1
            hit_at_3 += rank is not None and rank <= 3

    return {
        "expectedInterestCount": expected_count,
        "recallAt1": hit_at_1 / expected_count if expected_count else 0.0,
        "recallAt3": hit_at_3 / expected_count if expected_count else 0.0,
        "meanReciprocalRank": (
            statistics.mean(reciprocal_ranks) if reciprocal_ranks else 0.0
        ),
    }


def predictions_at_threshold(
    results: Sequence[dict[str, Any]],
    threshold: float,
    top_k: int = 3,
) -> list[set[str]]:
    return [
        {
            candidate["interestKey"]
            for candidate in result["candidates"][:top_k]
            if candidate["similarity"] >= threshold
        }
        for result in results
    ]


def calibrate_threshold(
    samples: Sequence[dict[str, Any]],
    results: Sequence[dict[str, Any]],
    top_k: int = 3,
) -> dict[str, Any]:
    expected_sets = [set(sample["expectedInterestKeys"]) for sample in samples]
    thresholds = {
        float(candidate["similarity"])
        for result in results
        for candidate in result["candidates"][:top_k]
    }
    thresholds.add(1.000001)

    best: dict[str, Any] | None = None
    for threshold in sorted(thresholds):
        predicted_sets = predictions_at_threshold(results, threshold, top_k)
        metrics = classification_metrics(expected_sets, predicted_sets)
        candidate = {"threshold": threshold, "metrics": metrics}
        score = (
            metrics["f1"],
            metrics["precision"],
            metrics["exactMatchAccuracy"],
            threshold,
        )
        if best is None or score > best["selectionScore"]:
            best = {**candidate, "selectionScore": score}

    assert best is not None
    best.pop("selectionScore")
    return best


def top1_margin_predictions(
    results: Sequence[dict[str, Any]],
    min_similarity: float,
    min_margin: float,
) -> list[set[str]]:
    predictions: list[set[str]] = []
    for result in results:
        top1 = result["candidates"][0]
        top2 = result["candidates"][1]
        margin = top1["similarity"] - top2["similarity"]
        predictions.append(
            {top1["interestKey"]}
            if top1["similarity"] >= min_similarity and margin >= min_margin
            else set()
        )
    return predictions


def calibrate_conservative_policy(
    samples: Sequence[dict[str, Any]],
    results: Sequence[dict[str, Any]],
    kiwi_sets: Sequence[set[str]],
) -> dict[str, Any]:
    expected_sets = [set(sample["expectedInterestKeys"]) for sample in samples]
    similarities = {float(result["candidates"][0]["similarity"]) for result in results}
    margins = {
        float(
            result["candidates"][0]["similarity"]
            - result["candidates"][1]["similarity"]
        )
        for result in results
    }
    similarities.add(1.000001)
    margins.add(max(margins) + 0.000001)

    best: dict[str, Any] | None = None
    for min_similarity in sorted(similarities):
        for min_margin in sorted(margins):
            e5_sets = top1_margin_predictions(results, min_similarity, min_margin)
            hybrid_sets = [kiwi | e5 for kiwi, e5 in zip(kiwi_sets, e5_sets)]
            metrics = classification_metrics(expected_sets, hybrid_sets)
            precision = metrics["precision"]
            recall = metrics["recall"]
            f_half = (
                1.25 * precision * recall / (0.25 * precision + recall)
                if precision + recall
                else 0.0
            )
            score = (
                f_half,
                precision,
                metrics["f1"],
                recall,
                min_margin,
                min_similarity,
            )
            if best is None or score > best["selectionScore"]:
                best = {
                    "minSimilarity": min_similarity,
                    "minTop1Top2Margin": min_margin,
                    "selectionMetric": "F0.5",
                    "f0.5": f_half,
                    "metrics": metrics,
                    "selectionScore": score,
                }

    assert best is not None
    best.pop("selectionScore")
    return best


def kiwi_predictions(
    extractor: MvpInterestExtractor,
    samples: Sequence[dict[str, Any]],
) -> list[set[str]]:
    return [
        {
            candidate["interestKey"]
            for candidate in extractor.extract(sample["text"])["candidates"]
        }
        for sample in samples
    ]


def evaluate_split(
    samples: Sequence[dict[str, Any]],
    results: Sequence[dict[str, Any]],
    threshold: float,
    kiwi_sets: Sequence[set[str]],
) -> dict[str, Any]:
    expected_sets = [set(sample["expectedInterestKeys"]) for sample in samples]
    e5_sets = predictions_at_threshold(results, threshold)
    hybrid_sets = [
        kiwi | e5 for kiwi, e5 in zip(kiwi_sets, e5_sets)
    ]
    cases = [
        {
            "id": sample["id"],
            "caseType": sample["caseType"],
            "expected": sorted(expected),
            "kiwi": sorted(kiwi),
            "e5": sorted(e5),
            "hybrid": sorted(hybrid),
            "e5Top3": [
                {
                    "interestKey": candidate["interestKey"],
                    "similarity": candidate["similarity"],
                }
                for candidate in result["candidates"][:3]
            ],
        }
        for sample, result, expected, kiwi, e5, hybrid in zip(
            samples, results, expected_sets, kiwi_sets, e5_sets, hybrid_sets
        )
    ]
    return {
        "retrieval": retrieval_metrics(samples, results),
        "kiwi": classification_metrics(expected_sets, kiwi_sets),
        "e5": classification_metrics(expected_sets, e5_sets),
        "hybridUnion": classification_metrics(expected_sets, hybrid_sets),
        "cases": cases,
    }


def measure_latency(
    retriever: E5InterestRetriever,
    samples: Sequence[dict[str, Any]],
    repeat: int,
) -> dict[str, float]:
    texts = [sample["text"] for sample in samples]
    retriever.search_batch(texts, top_k=3)

    single_measurements: list[float] = []
    for _ in range(repeat):
        for text in texts:
            start = time.perf_counter()
            retriever.search(text, top_k=3)
            single_measurements.append((time.perf_counter() - start) * 1000)

    batch_measurements: list[float] = []
    for _ in range(repeat):
        start = time.perf_counter()
        retriever.search_batch(texts, top_k=3)
        batch_measurements.append((time.perf_counter() - start) * 1000)

    single_measurements.sort()
    batch_measurements.sort()
    single_p95 = max(0, int(len(single_measurements) * 0.95) - 1)
    return {
        "singleMeanMs": statistics.mean(single_measurements),
        "singleP95Ms": single_measurements[single_p95],
        "singleMaxMs": max(single_measurements),
        "batchSize": len(texts),
        "batchMeanMs": statistics.mean(batch_measurements),
        "batchPerUtteranceMeanMs": statistics.mean(batch_measurements) / len(texts),
    }


def compare_decision_stage_latency(
    kiwi: MvpInterestExtractor,
    retriever: E5InterestRetriever,
    hybrid: HybridInterestExtractor,
    samples: Sequence[dict[str, Any]],
    repeat: int,
) -> dict[str, float]:
    texts = [sample["text"] for sample in samples]
    separate: list[float] = []
    final_hybrid: list[float] = []

    for text in texts:
        kiwi.extract(text)
        retriever.search(text, top_k=3)
        hybrid.extract(text)

    for _ in range(repeat):
        for text in texts:
            start = time.perf_counter()
            kiwi.extract(text)
            retriever.search(text, top_k=3)
            separate.append((time.perf_counter() - start) * 1000)

            start = time.perf_counter()
            hybrid.extract(text)
            final_hybrid.append((time.perf_counter() - start) * 1000)

    separate_mean = statistics.mean(separate)
    hybrid_mean = statistics.mean(final_hybrid)
    return {
        "kiwiDecisionThenE5MeanMs": separate_mean,
        "decisionAfterHybridMergeMeanMs": hybrid_mean,
        "finalHybridOverheadMs": hybrid_mean - separate_mean,
    }


def run_experiment(repeat: int = 5, device: str = "cpu") -> dict[str, Any]:
    dev_samples, test_samples = load_samples()
    kiwi = MvpInterestExtractor()
    dev_kiwi = kiwi_predictions(kiwi, dev_samples)
    test_kiwi = kiwi_predictions(kiwi, test_samples)

    start = time.perf_counter()
    first_retriever = E5InterestRetriever(
        passage_variant=PASSAGE_VARIANTS[0],
        device=device,
    )
    model_load_ms = (time.perf_counter() - start) * 1000
    retrievers = {
        PASSAGE_VARIANTS[0]: first_retriever,
        PASSAGE_VARIANTS[1]: E5InterestRetriever(
            passage_variant=PASSAGE_VARIANTS[1],
            device=device,
            encoder=first_retriever.encoder,
        ),
    }

    dev_variants: dict[str, Any] = {}
    passage_warm_up_ms: dict[str, float] = {}
    dev_results_by_variant: dict[str, list[dict[str, Any]]] = {}
    for variant, retriever in retrievers.items():
        start = time.perf_counter()
        metadata = retriever.warm_up()
        passage_warm_up_ms[variant] = (time.perf_counter() - start) * 1000
        results = retriever.search_batch(
            [sample["text"] for sample in dev_samples],
            top_k=len(retriever.passages),
        )
        dev_results_by_variant[variant] = results
        calibration = calibrate_threshold(dev_samples, results)
        dev_variants[variant] = {
            "metadata": metadata,
            "calibration": calibration,
            "evaluation": evaluate_split(
                dev_samples,
                results,
                calibration["threshold"],
                dev_kiwi,
            ),
        }

    selected_variant = max(
        PASSAGE_VARIANTS,
        key=lambda variant: (
            dev_variants[variant]["calibration"]["metrics"]["f1"],
            dev_variants[variant]["evaluation"]["retrieval"]["recallAt3"],
            dev_variants[variant]["calibration"]["metrics"]["precision"],
            variant == "NAME_DESCRIPTION",
        ),
    )
    selected_threshold = dev_variants[selected_variant]["calibration"]["threshold"]
    selected_retriever = retrievers[selected_variant]
    conservative_policy = calibrate_conservative_policy(
        dev_samples,
        dev_results_by_variant[selected_variant],
        dev_kiwi,
    )
    hybrid = HybridInterestExtractor(semantic_retriever=selected_retriever)
    test_results = selected_retriever.search_batch(
        [sample["text"] for sample in test_samples],
        top_k=len(selected_retriever.passages),
    )

    return {
        "testSet": "poc/samples/e5_semantic_test_v1.json",
        "selectionPolicy": (
            "Select passage variant on dev F1, Recall@3, precision; "
            "apply its threshold unchanged to test."
        ),
        "device": device,
        "repeat": repeat,
        "timing": {
            "modelLoadMs": model_load_ms,
            "passageWarmUpMs": passage_warm_up_ms,
            "selectedVariantQuery": measure_latency(
                selected_retriever, test_samples, repeat
            ),
            "decisionStageComparison": compare_decision_stage_latency(
                kiwi,
                selected_retriever,
                hybrid,
                test_samples,
                repeat,
            ),
        },
        "dev": {
            "variants": dev_variants,
            "selectedPassageVariant": selected_variant,
            "selectedThreshold": selected_threshold,
            "conservativePolicy": conservative_policy,
        },
        "test": {
            "passageVariant": selected_variant,
            "threshold": selected_threshold,
            "evaluation": evaluate_split(
                test_samples,
                test_results,
                selected_threshold,
                test_kiwi,
            ),
            "conservativePolicyEvaluation": classification_metrics(
                [set(sample["expectedInterestKeys"]) for sample in test_samples],
                [
                    kiwi_set | e5_set
                    for kiwi_set, e5_set in zip(
                        test_kiwi,
                        top1_margin_predictions(
                            test_results,
                            conservative_policy["minSimilarity"],
                            conservative_policy["minTop1Top2Margin"],
                        ),
                    )
                ],
            ),
        },
    }


def summarize(report: dict[str, Any]) -> dict[str, Any]:
    dev_summary: dict[str, Any] = {}
    for variant, data in report["dev"]["variants"].items():
        dev_summary[variant] = {
            "calibration": data["calibration"],
            "retrieval": data["evaluation"]["retrieval"],
            "kiwi": data["evaluation"]["kiwi"],
            "e5": data["evaluation"]["e5"],
            "hybridUnion": data["evaluation"]["hybridUnion"],
        }
    test_evaluation = report["test"]["evaluation"]
    return {
        "testSet": report["testSet"],
        "selectionPolicy": report["selectionPolicy"],
        "device": report["device"],
        "repeat": report["repeat"],
        "timing": report["timing"],
        "dev": {
            "variants": dev_summary,
            "selectedPassageVariant": report["dev"]["selectedPassageVariant"],
            "selectedThreshold": report["dev"]["selectedThreshold"],
            "conservativePolicy": report["dev"]["conservativePolicy"],
        },
        "test": {
            "passageVariant": report["test"]["passageVariant"],
            "threshold": report["test"]["threshold"],
            "retrieval": test_evaluation["retrieval"],
            "kiwi": test_evaluation["kiwi"],
            "e5": test_evaluation["e5"],
            "hybridUnion": test_evaluation["hybridUnion"],
            "conservativeHybrid": report["test"]["conservativePolicyEvaluation"],
            "failedCases": [
                case
                for case in test_evaluation["cases"]
                if set(case["expected"]) != set(case["e5"])
            ],
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Compare Kiwi, multilingual E5, and their candidate union."
    )
    parser.add_argument("--repeat", type=int, default=5)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--summary", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.repeat < 1:
        parser.error("--repeat must be at least 1")

    report = run_experiment(args.repeat, args.device)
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
