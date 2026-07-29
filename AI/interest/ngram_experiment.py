from __future__ import annotations

import argparse
import json
import re
import statistics
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

from interest_extractor import (
    CONTENT_TAG_PREFIXES,
    DEFAULT_CATALOG_PATH,
    KiwiInterestExtractor,
    _count_sequence,
    normalize_surface,
)


DEFAULT_RULES_PATH = Path(__file__).with_name("context_ngram_rules_v1.json")
DEFAULT_TEST_PATH = Path(__file__).with_name("samples") / "single_char_ngram_test_v1.json"


@dataclass(frozen=True)
class EojeolNgram:
    text: str
    signature: tuple[str, ...]
    tagged_forms: tuple[tuple[str, str], ...]


@dataclass(frozen=True)
class ContextRule:
    alias: str
    interest_key: str
    context_terms: tuple[str, ...]
    context_signatures: tuple[tuple[str, ...], ...]


def _is_content_tag(tag: str) -> bool:
    return tag.startswith(CONTENT_TAG_PREFIXES)


def generate_eojeol_ngrams(
    text: str,
    morphemes: Sequence[dict[str, Any]],
    window_sizes: Sequence[int] = (2, 3),
) -> tuple[EojeolNgram, ...]:
    # 공백 기준 어절 위치 추출
    eojeols = list(re.finditer(r"\S+", text))
    ngrams: list[EojeolNgram] = []

    for size in window_sizes:
        for index in range(len(eojeols) - size + 1):
            start = eojeols[index].start()
            end = eojeols[index + size - 1].end()
            window_morphemes = [
                morpheme
                for morpheme in morphemes
                if start <= morpheme["start"] < end and _is_content_tag(morpheme["tag"])
            ]
            tagged_forms = tuple(
                (normalize_surface(morpheme["form"]), morpheme["tag"])
                for morpheme in window_morphemes
                if normalize_surface(morpheme["form"])
            )
            ngrams.append(
                EojeolNgram(
                    text=text[start:end],
                    signature=tuple(form for form, _ in tagged_forms),
                    tagged_forms=tagged_forms,
                )
            )

    return tuple(ngrams)


class EojeolNgramInterestExtractor(KiwiInterestExtractor):
    def __init__(
        self,
        catalog_path: Path | str = DEFAULT_CATALOG_PATH,
        rules_path: Path | str = DEFAULT_RULES_PATH,
    ) -> None:
        super().__init__(catalog_path)
        self.window_sizes, self.allowed_focus_tags, self.context_rules = self._load_rules(
            rules_path
        )

    def _load_rules(
        self, rules_path: Path | str
    ) -> tuple[tuple[int, ...], frozenset[str], tuple[ContextRule, ...]]:
        with Path(rules_path).open(encoding="utf-8") as file:
            raw = json.load(file)

        window_sizes = tuple(raw.get("windowSizes", []))
        if window_sizes != (2, 3):
            raise ValueError("windowSizes must be [2, 3]")

        allowed_tags = frozenset(raw.get("allowedFocusTags", []))
        if not allowed_tags:
            raise ValueError("allowedFocusTags must not be empty")

        rules: list[ContextRule] = []
        for raw_rule in raw.get("rules", []):
            alias = raw_rule["alias"]
            interest_key = raw_rule["interestKey"]
            context_terms = tuple(raw_rule["contextTerms"])
            if len(alias) != 1:
                raise ValueError(f"context alias must be one character: {alias}")
            if interest_key not in self.interests:
                raise ValueError(f"unknown interest key: {interest_key}")

            signatures = tuple(
                tuple(
                    normalize_surface(token.form)
                    for token in self.kiwi.tokenize(term)
                    if _is_content_tag(token.tag) and normalize_surface(token.form)
                )
                for term in context_terms
            )
            rules.append(
                ContextRule(
                    alias=normalize_surface(alias),
                    interest_key=interest_key,
                    context_terms=context_terms,
                    context_signatures=signatures,
                )
            )

        return window_sizes, allowed_tags, tuple(rules)

    def extract(self, text: str) -> dict[str, Any]:
        result = super().extract(text)
        ngrams = generate_eojeol_ngrams(text, result["morphemes"], self.window_sizes)
        candidates = {candidate["interestKey"]: candidate for candidate in result["candidates"]}

        for rule in self.context_rules:
            matched_ngrams: list[str] = []
            matched_terms: set[str] = set()

            for ngram in ngrams:
                has_focus = any(
                    form == rule.alias and tag in self.allowed_focus_tags
                    for form, tag in ngram.tagged_forms
                )
                if not has_focus:
                    continue

                for term, signature in zip(rule.context_terms, rule.context_signatures):
                    if _count_sequence(ngram.signature, signature):
                        matched_terms.add(term)
                        matched_ngrams.append(ngram.text)

            if not matched_terms:
                continue

            interest = self.interests[rule.interest_key]
            evidence = {
                "alias": rule.alias,
                "methods": ["CONTEXT_NGRAM"],
                "occurrenceCount": 1,
                "contextTerms": sorted(matched_terms),
                "ngrams": list(dict.fromkeys(matched_ngrams)),
            }

            candidate = candidates.get(rule.interest_key)
            if candidate is None:
                candidate = {
                    "interestKey": interest.key,
                    "interestName": interest.name,
                    "categoryCode": interest.category_code,
                    "categoryName": interest.category_name,
                    "matchedAliases": [],
                    "totalOccurrences": 0,
                }
                candidates[rule.interest_key] = candidate

            if not any(
                match["alias"] == rule.alias
                and "CONTEXT_NGRAM" in match["methods"]
                for match in candidate["matchedAliases"]
            ):
                candidate["matchedAliases"].append(evidence)
                candidate["totalOccurrences"] += 1

        result["candidates"] = sorted(
            candidates.values(),
            key=lambda candidate: (
                -candidate["totalOccurrences"],
                -len(candidate["matchedAliases"]),
                candidate["interestName"],
            ),
        )
        return result


def load_test_samples(path: Path | str = DEFAULT_TEST_PATH) -> list[dict[str, Any]]:
    with Path(path).open(encoding="utf-8") as file:
        raw = json.load(file)
    samples = raw.get("samples")
    if not isinstance(samples, list) or len(samples) != 20:
        raise ValueError("test set must contain exactly 20 samples")
    return samples


def evaluate(extractor: KiwiInterestExtractor, samples: Sequence[dict[str, Any]]) -> dict[str, Any]:
    true_positive = 0
    false_positive = 0
    false_negative = 0
    exact_matches = 0
    cases: list[dict[str, Any]] = []

    for sample in samples:
        result = extractor.extract(sample["text"])
        candidate_keys = {candidate["interestKey"] for candidate in result["candidates"]}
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

    precision = true_positive / (true_positive + false_positive) if true_positive + false_positive else 0.0
    recall = true_positive / (true_positive + false_negative) if true_positive + false_negative else 0.0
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
    parser = argparse.ArgumentParser(description="Compare baseline and context N-gram matching.")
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
