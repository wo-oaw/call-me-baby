"""그림일기 품질 평가셋으로 후보 결과를 생성한다."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from AI.diary.models import DiaryGenerationRequest
from AI.diary.provider import OpenAICompatibleConfig, OpenAICompatibleProvider
from AI.diary.service import DiaryGenerationService


def generate(cases_path: Path, candidate: str, output_path: Path) -> None:
    """현재 환경변수의 모델로 모든 평가 케이스를 생성한다."""
    dataset = json.loads(cases_path.read_text(encoding="utf-8"))
    if dataset.get("datasetVersion") != "diary-quality-v2":
        raise ValueError("unsupported datasetVersion")

    provider = OpenAICompatibleProvider(OpenAICompatibleConfig.from_env())
    service = DiaryGenerationService(provider)
    results: list[dict[str, Any]] = []
    for case in dataset["cases"]:
        request = DiaryGenerationRequest.model_validate(case["request"])
        result = service.generate(request)
        results.append(
            {
                "caseId": case["caseId"],
                "body": result.body,
                "fallbackUsed": result.fallback_used,
                "latencyMs": result.latency_ms,
                "modelName": result.model_name,
                "modelRevision": result.model_revision,
                "promptVersion": result.prompt_version,
                "characterCount": result.character_count,
                "injectionSignalsDetected": result.injection_signals_detected,
                "groundingFilteredClauseCount": result.grounding_filtered_clause_count,
            }
        )

    output = {
        "candidate": candidate,
        "datasetVersion": dataset["datasetVersion"],
        "dataOrigin": dataset["dataOrigin"],
        "results": results,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(output, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    """CLI 진입점."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--cases", type=Path, required=True)
    parser.add_argument("--candidate", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    generate(args.cases, args.candidate, args.output)


if __name__ == "__main__":
    main()
