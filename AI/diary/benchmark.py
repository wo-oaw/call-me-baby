"""그림일기 성능 측정"""

from __future__ import annotations

import argparse
import json
import math
import os
import statistics
from pathlib import Path
from typing import Any

from .models import DiaryGenerationRequest
from .provider import OpenAICompatibleConfig, OpenAICompatibleProvider
from .service import DiaryGenerationService


def percentile(values: list[int], percentile_value: float) -> int:
    """백분위 지연 계산"""
    if not values:
        return 0
    ordered = sorted(values)
    index = max(0, math.ceil(percentile_value * len(ordered)) - 1)
    return ordered[index]


def run_benchmark(
    cases: list[dict[str, Any]],
    repeats: int,
    warmup: int,
) -> dict[str, Any]:
    """고정 케이스 반복 측정"""
    provider = OpenAICompatibleProvider(OpenAICompatibleConfig.from_env())
    service = DiaryGenerationService(provider)
    results: list[dict[str, Any]] = []

    for _ in range(warmup):
        service.generate(DiaryGenerationRequest.model_validate(cases[0]["request"]))

    for repeat in range(repeats):
        for case in cases:
            request = DiaryGenerationRequest.model_validate(case["request"])
            result = service.generate(request)
            selected_names = [topic.topic_name for topic in request.selected_topics]
            selected_topic_hit = not selected_names or any(
                name in result.body for name in selected_names
            )
            results.append(
                {
                    "name": case["name"],
                    "repeat": repeat + 1,
                    "body": result.body,
                    "characterCount": result.character_count,
                    "withinGrid": result.character_count <= result.grid_capacity,
                    "selectedTopicHit": selected_topic_hit,
                    "fallbackUsed": result.fallback_used,
                    "injectionSignalsDetected": result.injection_signals_detected,
                    "groundingFilteredClauseCount": result.grounding_filtered_clause_count,
                    "latencyMs": result.latency_ms,
                }
            )

    latencies = [item["latencyMs"] for item in results]
    total = len(results)
    summary = {
        "model": provider.model_name,
        "modelRevision": provider.model_revision,
        "device": os.getenv("DIARY_BENCHMARK_DEVICE", "unspecified"),
        "warmupRequestsExcluded": warmup,
        "sampleCount": total,
        "latencyMs": {
            "mean": round(statistics.fmean(latencies), 1) if latencies else 0,
            "p50": percentile(latencies, 0.50),
            "p95": percentile(latencies, 0.95),
            "max": max(latencies, default=0),
        },
        "gridPassRate": sum(item["withinGrid"] for item in results) / total,
        "selectedTopicHitRate": sum(item["selectedTopicHit"] for item in results) / total,
        "fallbackRate": sum(item["fallbackUsed"] for item in results) / total,
        "injectionSignalCount": sum(item["injectionSignalsDetected"] for item in results),
        "groundingFilteredClauseCount": sum(
            item["groundingFilteredClauseCount"] for item in results
        ),
        "results": results,
    }
    return summary


def main() -> None:
    """벤치마크 실행"""
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--cases",
        type=Path,
        default=Path(__file__).with_name("benchmark_cases.json"),
    )
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--warmup", type=int, default=1)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.repeats < 1:
        parser.error("--repeats must be at least 1")
    if args.warmup < 0:
        parser.error("--warmup must not be negative")

    cases = json.loads(args.cases.read_text(encoding="utf-8"))
    report = run_benchmark(cases, args.repeats, args.warmup)
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output:
        args.output.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)


if __name__ == "__main__":
    main()
