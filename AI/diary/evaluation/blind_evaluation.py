"""그림일기 후보 결과의 블라인드 평가 준비와 점수 집계."""

from __future__ import annotations

import argparse
import json
import random
from collections import defaultdict
from pathlib import Path
from statistics import mean
from typing import Any


EVALUATION_VERSION = "blind-v1"
DIMENSIONS = (
    "factuality",
    "narrative_flow",
    "child_voice",
    "emotion_expression",
    "picture_diary_fit",
)


def load_json(path: Path) -> dict[str, Any]:
    """UTF-8 JSON 파일을 읽는다."""
    with path.open("r", encoding="utf-8") as file:
        value = json.load(file)
    if not isinstance(value, dict):
        raise ValueError(f"JSON object is required: {path}")
    return value


def write_json(path: Path, value: dict[str, Any]) -> None:
    """UTF-8 JSON 파일을 저장한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as file:
        json.dump(value, file, ensure_ascii=False, indent=2)
        file.write("\n")


def load_cases(path: Path) -> dict[str, Any]:
    """평가셋의 기본 구조와 개인정보 보호 표기를 확인한다."""
    dataset = load_json(path)
    if dataset.get("datasetVersion") != "diary-quality-v2":
        raise ValueError("unsupported datasetVersion")
    if dataset.get("dataOrigin") not in {"synthetic", "deidentified-production"}:
        raise ValueError("dataOrigin must be synthetic or deidentified-production")
    cases = dataset.get("cases")
    if not isinstance(cases, list) or not cases:
        raise ValueError("cases must be a non-empty list")

    case_ids: set[str] = set()
    for case in cases:
        if not isinstance(case, dict):
            raise ValueError("each case must be an object")
        case_id = case.get("caseId")
        if not isinstance(case_id, str) or not case_id or case_id in case_ids:
            raise ValueError("caseId must be unique and non-empty")
        case_ids.add(case_id)
        request = case.get("request")
        gold = case.get("gold")
        if not isinstance(request, dict) or not isinstance(gold, dict):
            raise ValueError(f"request and gold are required: {case_id}")
        if not request.get("transcript"):
            raise ValueError(f"transcript is required: {case_id}")
        for field in ("coreEvent", "requiredFacts", "forbiddenFacts"):
            if field not in gold:
                raise ValueError(f"gold.{field} is required: {case_id}")
    return dataset


def load_candidate(path: Path, candidate_name: str, case_ids: set[str]) -> dict[str, str]:
    """후보 결과 파일에서 caseId와 body만 추출한다."""
    payload = load_json(path)
    results = payload.get("results")
    if not isinstance(results, list):
        raise ValueError(f"results must be a list: {path}")

    output: dict[str, str] = {}
    for result in results:
        if not isinstance(result, dict):
            raise ValueError(f"invalid result in {path}")
        case_id = result.get("caseId")
        body = result.get("body")
        if case_id not in case_ids:
            raise ValueError(f"unknown caseId in {candidate_name}: {case_id}")
        if not isinstance(body, str) or not body.strip():
            raise ValueError(f"body is required in {candidate_name}: {case_id}")
        if case_id in output:
            raise ValueError(f"duplicate caseId in {candidate_name}: {case_id}")
        output[case_id] = body.strip()

    missing = case_ids - output.keys()
    if missing:
        raise ValueError(f"candidate {candidate_name} is missing cases: {sorted(missing)}")
    return output


def parse_candidate(value: str) -> tuple[str, Path]:
    """name=path 형식의 후보 인자를 파싱한다."""
    name, separator, path = value.partition("=")
    if not separator or not name or not path:
        raise ValueError("candidate must use name=path format")
    return name, Path(path)


def prepare(args: argparse.Namespace) -> None:
    """후보명을 숨긴 평가용 배치를 생성한다."""
    dataset = load_cases(Path(args.cases))
    cases = dataset["cases"]
    case_ids = {case["caseId"] for case in cases}
    candidates: dict[str, dict[str, str]] = {}
    for raw_candidate in args.candidate:
        name, path = parse_candidate(raw_candidate)
        if name in candidates:
            raise ValueError(f"duplicate candidate name: {name}")
        candidates[name] = load_candidate(path, name, case_ids)
    if len(candidates) < 2:
        raise ValueError("at least two candidates are required for blind evaluation")

    rng = random.Random(args.seed)
    labels = [chr(ord("A") + index) for index in range(len(candidates))]
    candidate_names = list(candidates)
    items: list[dict[str, Any]] = []
    key_items: list[dict[str, Any]] = []

    for case in cases:
        case_id = case["caseId"]
        order = candidate_names[:]
        rng.shuffle(order)
        item_candidates = []
        key_mapping = {}
        for label, candidate_name in zip(labels, order):
            item_candidates.append({"label": label, "body": candidates[candidate_name][case_id]})
            key_mapping[label] = candidate_name
        request = case["request"]
        items.append(
            {
                "caseId": case_id,
                "category": case.get("category"),
                "input": {
                    "childAge": request.get("childAge"),
                    "transcript": request.get("transcript"),
                    "selectedTopics": request.get("selectedTopics", []),
                    "parentMemo": request.get("parentMemo"),
                },
                "candidates": item_candidates,
            }
        )
        key_items.append({"caseId": case_id, "labels": key_mapping})

    write_json(
        Path(args.output),
        {
            "evaluationVersion": EVALUATION_VERSION,
            "datasetVersion": dataset["datasetVersion"],
            "dataOrigin": dataset["dataOrigin"],
            "instructions": [
                "입력과 후보 본문을 읽고 각 후보를 독립적으로 평가하세요.",
                "sourceData 밖의 사실을 만들었는지 factuality를 먼저 확인하세요.",
                "모든 점수는 1점(매우 낮음)부터 5점(매우 높음)까지 정수로 기록하세요.",
                "후보의 실제 모델명이나 프롬프트 버전은 공개하지 않습니다.",
            ],
            "dimensions": list(DIMENSIONS),
            "items": items,
        },
    )
    write_json(
        Path(args.key_output),
        {
            "evaluationVersion": EVALUATION_VERSION,
            "datasetVersion": dataset["datasetVersion"],
            "items": key_items,
        },
    )


def score_value(value: Any, field: str) -> int:
    """점수 범위를 확인한다."""
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 5:
        raise ValueError(f"{field} must be an integer from 1 to 5")
    return value


def summarize(args: argparse.Namespace) -> None:
    """블라인드 점수를 실제 후보명별로 집계한다."""
    batch = load_json(Path(args.batch))
    scores = load_json(Path(args.scores))
    key = load_json(Path(args.key))
    if batch.get("evaluationVersion") != EVALUATION_VERSION:
        raise ValueError("unsupported blind batch version")
    if scores.get("evaluationVersion") != EVALUATION_VERSION:
        raise ValueError("unsupported scores version")

    mapping = {
        item["caseId"]: item["labels"]
        for item in key.get("items", [])
        if isinstance(item, dict) and isinstance(item.get("labels"), dict)
    }
    valid_cases = {item["caseId"] for item in batch.get("items", [])}
    grouped: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    rating_count = 0
    for rating in scores.get("ratings", []):
        case_id = rating.get("caseId")
        label = rating.get("candidateLabel")
        if case_id not in valid_cases or label not in mapping.get(case_id, {}):
            raise ValueError(f"unknown rating target: {case_id}/{label}")
        candidate_name = mapping[case_id][label]
        dimensions = rating.get("scores")
        if not isinstance(dimensions, dict):
            raise ValueError(f"scores are required: {case_id}/{label}")
        for dimension in DIMENSIONS:
            grouped[candidate_name][dimension].append(
                score_value(dimensions.get(dimension), f"{case_id}/{label}/{dimension}")
            )
        rating_count += 1

    if rating_count == 0:
        raise ValueError("at least one rating is required")

    candidates = {}
    for candidate_name, dimension_scores in grouped.items():
        means = {
            dimension: round(mean(values), 3)
            for dimension, values in dimension_scores.items()
        }
        candidates[candidate_name] = {
            "ratedCaseCount": len(next(iter(dimension_scores.values()))),
            "dimensionMeans": means,
            "overallMean": round(mean(means.values()), 3),
        }

    write_json(
        Path(args.output),
        {
            "evaluationVersion": EVALUATION_VERSION,
            "datasetVersion": batch.get("datasetVersion"),
            "ratingCount": rating_count,
            "candidates": candidates,
            "limitations": [
                "점수는 사람 평가자의 주관적 판단이며 자동 품질 보증이 아닙니다.",
                "실제 사용자 데이터가 아닌 합성 평가셋이면 운영 품질 결론으로 사용하지 않습니다.",
            ],
        },
    )


def compare(args: argparse.Namespace) -> None:
    """평가자가 A/B 후보를 한 케이스씩 직접 비교한다."""
    batch = load_json(Path(args.batch))
    if batch.get("evaluationVersion") != EVALUATION_VERSION:
        raise ValueError("unsupported blind batch version")

    output_path = Path(args.output)
    ratings: list[dict[str, Any]] = []
    if args.resume and output_path.exists():
        existing = load_json(output_path)
        if existing.get("evaluationVersion") != EVALUATION_VERSION:
            raise ValueError("unsupported comparison review version")
        ratings = existing.get("ratings", [])

    reviewed = {
        rating.get("caseId")
        for rating in ratings
        if isinstance(rating, dict) and isinstance(rating.get("caseId"), str)
    }

    for index, item in enumerate(batch.get("items", []), start=1):
        case_id = item["caseId"]
        if case_id in reviewed:
            continue

        print(f"\n[{index}/{len(batch['items'])}] {case_id} ({item.get('category') or 'uncategorized'})")
        print("입력 전사:")
        for utterance in item.get("input", {}).get("transcript", []):
            print(f"  {utterance.get('speaker')}: {utterance.get('text')}")
        print("\n후보 A/B:")
        for candidate in item.get("candidates", []):
            print(f"\n--- {candidate.get('label')} ---\n{candidate.get('body')}")

        labels = [candidate["label"] for candidate in item.get("candidates", [])]
        allowed = set(labels) | {"T", "S"}
        while True:
            choice = input(
                f"\n더 좋은 후보를 선택하세요 ({'/'.join(labels)}, T=동점, S=건너뛰기): "
            ).strip().upper()
            if choice in allowed:
                break
            print("A 또는 B, T, S 중 하나를 입력하세요.")

        if choice == "S":
            continue

        notes = input("메모(선택, Enter=없음): ").strip()
        ratings.append(
            {
                "caseId": case_id,
                "winner": "TIE" if choice == "T" else choice,
                "notes": notes,
            }
        )
        reviewed.add(case_id)
        write_json(
            output_path,
            {
                "evaluationVersion": EVALUATION_VERSION,
                "datasetVersion": batch.get("datasetVersion"),
                "dataOrigin": batch.get("dataOrigin"),
                "ratings": ratings,
            },
        )


def summarize_compare(args: argparse.Namespace) -> None:
    """A/B 직접 선택 결과를 후보별 승률로 집계한다."""
    batch = load_json(Path(args.batch))
    reviews = load_json(Path(args.reviews))
    key = load_json(Path(args.key))
    if batch.get("evaluationVersion") != EVALUATION_VERSION:
        raise ValueError("unsupported blind batch version")
    if reviews.get("evaluationVersion") != EVALUATION_VERSION:
        raise ValueError("unsupported comparison review version")

    mapping = {
        item["caseId"]: item["labels"]
        for item in key.get("items", [])
        if isinstance(item, dict) and isinstance(item.get("labels"), dict)
    }
    stats: dict[str, dict[str, int]] = defaultdict(
        lambda: {"wins": 0, "losses": 0, "ties": 0}
    )
    rated_count = 0
    for rating in reviews.get("ratings", []):
        case_id = rating.get("caseId")
        winner = rating.get("winner")
        labels = mapping.get(case_id)
        if not isinstance(labels, dict):
            raise ValueError(f"unknown comparison case: {case_id}")
        candidate_names = list(labels.values())
        if winner == "TIE":
            for candidate_name in candidate_names:
                stats[candidate_name]["ties"] += 1
        elif winner in labels:
            winner_name = labels[winner]
            for candidate_name in candidate_names:
                if candidate_name == winner_name:
                    stats[candidate_name]["wins"] += 1
                else:
                    stats[candidate_name]["losses"] += 1
        else:
            raise ValueError(f"unknown comparison winner: {case_id}/{winner}")
        rated_count += 1

    if rated_count == 0:
        raise ValueError("at least one comparison is required")

    candidates = {}
    for candidate_name, values in stats.items():
        decisive = values["wins"] + values["losses"]
        candidates[candidate_name] = {
            **values,
            "ratedCaseCount": rated_count,
            "winRate": round(values["wins"] / decisive, 3) if decisive else 0.0,
            "preferenceShare": round(
                (values["wins"] + values["ties"] * 0.5) / rated_count, 3
            ),
        }

    write_json(
        Path(args.output),
        {
            "evaluationVersion": EVALUATION_VERSION,
            "datasetVersion": batch.get("datasetVersion"),
            "ratedCount": rated_count,
            "candidates": candidates,
            "limitations": [
                "사람이 직접 선택한 단일 평가자의 비교 결과입니다.",
                "실제 사용자 데이터가 아닌 합성 평가셋이면 운영 품질 결론으로 사용하지 않습니다.",
            ],
        },
    )


def build_parser() -> argparse.ArgumentParser:
    """CLI 파서를 구성한다."""
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    prepare_parser = subparsers.add_parser("prepare")
    prepare_parser.add_argument("--cases", required=True)
    prepare_parser.add_argument("--candidate", action="append", required=True)
    prepare_parser.add_argument("--output", required=True)
    prepare_parser.add_argument("--key-output", required=True)
    prepare_parser.add_argument("--seed", type=int, default=277)
    prepare_parser.set_defaults(handler=prepare)

    summary_parser = subparsers.add_parser("summarize")
    summary_parser.add_argument("--batch", required=True)
    summary_parser.add_argument("--scores", required=True)
    summary_parser.add_argument("--key", required=True)
    summary_parser.add_argument("--output", required=True)
    summary_parser.set_defaults(handler=summarize)

    compare_parser = subparsers.add_parser("compare")
    compare_parser.add_argument("--batch", required=True)
    compare_parser.add_argument("--output", required=True)
    compare_parser.add_argument("--resume", action="store_true")
    compare_parser.set_defaults(handler=compare)

    compare_summary_parser = subparsers.add_parser("compare-summary")
    compare_summary_parser.add_argument("--batch", required=True)
    compare_summary_parser.add_argument("--reviews", required=True)
    compare_summary_parser.add_argument("--key", required=True)
    compare_summary_parser.add_argument("--output", required=True)
    compare_summary_parser.set_defaults(handler=summarize_compare)
    return parser


def main() -> None:
    """CLI 진입점."""
    args = build_parser().parse_args()
    args.handler(args)


if __name__ == "__main__":
    main()
