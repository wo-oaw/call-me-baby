"""AI Hub 아동 자유대화 라벨과 관심사 카탈로그의 직접 매칭 범위를 익명 집계한다.

원문 발화, 파일명, 녹음자 ID는 출력하지 않는다. 서비스 대상 연령의 집계값만
JSON으로 출력해 카탈로그 별칭을 검토하는 용도로 사용한다.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable


DEFAULT_AGES = frozenset(range(3, 8))
TOKEN_PATTERN = re.compile(r"[가-힣A-Za-z0-9]{2,}")
STOPWORDS = frozenset(
    {
        "그거",
        "그게",
        "그냥",
        "나는",
        "내가",
        "너무",
        "다시",
        "엄마",
        "아빠",
        "오늘",
        "우리",
        "이거",
        "저거",
        "정말",
        "제가",
        "지금",
        "하고",
        "하는",
        "했어",
        "했어요",
    }
)


def normalize_surface(text: str) -> str:
    normalized = unicodedata.normalize("NFKC", text).casefold()
    return re.sub(r"[\W_]+", "", normalized, flags=re.UNICODE)


def load_catalog(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8") as file:
        raw = json.load(file)
    return list(raw["interests"])


def iter_labels(dataset_root: Path) -> Iterable[dict[str, Any]]:
    for path in dataset_root.rglob("*.json"):
        try:
            with path.open(encoding="utf-8") as file:
                raw = json.load(file)
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            continue
        if isinstance(raw, dict):
            yield raw


def _text(raw: Any) -> str:
    return raw.strip() if isinstance(raw, str) else ""


def _age(raw: Any) -> int | None:
    if isinstance(raw, int):
        return raw
    if isinstance(raw, str) and raw.isdigit():
        return int(raw)
    return None


def build_alias_index(
    interests: list[dict[str, Any]],
) -> tuple[dict[str, set[str]], dict[str, str]]:
    keys_by_alias: dict[str, set[str]] = defaultdict(set)
    display_by_alias: dict[str, str] = {}
    for interest in interests:
        for alias in (interest["name"], *interest.get("aliases", [])):
            normalized = normalize_surface(alias)
            if not normalized:
                continue
            keys_by_alias[normalized].add(interest["key"])
            display_by_alias.setdefault(normalized, alias)
    return dict(keys_by_alias), display_by_alias


def analyze(
    dataset_root: Path,
    catalog_path: Path,
    ages: frozenset[int] = DEFAULT_AGES,
    top: int = 50,
    candidate_terms: tuple[str, ...] = (),
) -> dict[str, Any]:
    interests = load_catalog(catalog_path)
    keys_by_alias, display_by_alias = build_alias_index(interests)
    age_counts: Counter[int] = Counter()
    theme_counts: Counter[str] = Counter()
    interest_counts: Counter[str] = Counter()
    unmatched_tokens: Counter[str] = Counter()
    candidate_counts: Counter[str] = Counter()
    selected_count = 0
    matched_count = 0

    for label in iter_labels(dataset_root):
        recorder = label.get("녹음자정보")
        speech = label.get("발화정보")
        conversation = label.get("대화정보")
        if not isinstance(recorder, dict) or not isinstance(speech, dict):
            continue
        age = _age(recorder.get("age"))
        if age is None:
            continue
        age_counts[age] += 1
        if age not in ages:
            continue

        text = _text(speech.get("stt"))
        if not text:
            continue
        selected_count += 1
        if isinstance(conversation, dict):
            theme = _text(conversation.get("convrsThema"))
            if theme:
                theme_counts[theme] += 1

        compact = normalize_surface(text)
        for term in candidate_terms:
            if normalize_surface(term) in compact:
                candidate_counts[term] += 1
        matched_keys: set[str] = set()
        for alias, interest_keys in keys_by_alias.items():
            if alias in compact:
                matched_keys.update(interest_keys)
        if matched_keys:
            matched_count += 1
            interest_counts.update(matched_keys)
            continue

        for token in TOKEN_PATTERN.findall(text):
            normalized = normalize_surface(token)
            if normalized and normalized not in STOPWORDS:
                unmatched_tokens[normalized] += 1

    ambiguous_aliases = [
        {
            "alias": display_by_alias[alias],
            "interestKeys": sorted(keys),
        }
        for alias, keys in sorted(keys_by_alias.items())
        if len(keys) > 1
    ]
    coverage = matched_count / selected_count if selected_count else 0.0
    return {
        "privacy": {
            "containsRawUtterances": False,
            "containsRecorderIds": False,
            "containsFileNames": False,
        },
        "filters": {"ages": sorted(ages)},
        "counts": {
            "allLabelsByAge": dict(sorted(age_counts.items())),
            "selectedUtterances": selected_count,
            "normalizedAliasMatchedUtterances": matched_count,
            "normalizedAliasCoverage": round(coverage, 4),
        },
        "topThemes": [
            {"theme": theme, "count": count}
            for theme, count in theme_counts.most_common(top)
        ],
        "interestMatchCounts": [
            {"interestKey": key, "count": count}
            for key, count in interest_counts.most_common()
        ],
        "topUnmatchedTokens": [
            {"token": token, "count": count}
            for token, count in unmatched_tokens.most_common(top)
        ],
        "candidateTermCounts": [
            {"term": term, "count": candidate_counts[term]}
            for term in candidate_terms
        ],
        "ambiguousAliases": ambiguous_aliases,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset_root", type=Path)
    parser.add_argument(
        "--catalog",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "interest_catalog_v1.json",
    )
    parser.add_argument("--ages", default="3,4,5,6,7")
    parser.add_argument("--top", type=int, default=50)
    parser.add_argument(
        "--candidate",
        action="append",
        default=[],
        help="선택 연령에서 등장 횟수를 확인할 별칭 후보(반복 지정 가능)",
    )
    parser.add_argument("--output", type=Path)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    ages = frozenset(int(value.strip()) for value in args.ages.split(","))
    result = analyze(
        args.dataset_root,
        args.catalog,
        ages=ages,
        top=args.top,
        candidate_terms=tuple(dict.fromkeys(args.candidate)),
    )
    serialized = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(serialized, encoding="utf-8")
    else:
        print(serialized, end="")


if __name__ == "__main__":
    main()
