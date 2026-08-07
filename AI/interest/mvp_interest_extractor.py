from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

from interest_extractor import (
    DEFAULT_CATALOG_PATH,
    _count_sequence,
    _is_content_tag,
    _token_signature,
    normalize_surface,
)
from ngram_interest_extractor import (
    DEFAULT_RULES_PATH,
    EojeolNgramInterestExtractor,
)


DEFAULT_PREFERENCE_RULES_PATH = Path(__file__).with_name("preference_rules_v1.json")
CLAUSE_ENDINGS = frozenset({"고", "지만", "는데", "으나"})


@dataclass(frozen=True)
class PreferencePattern:
    polarity: str
    expression: str
    signature: tuple[str, ...]


def _morpheme_signature(morphemes: Sequence[dict[str, Any]]) -> tuple[str, ...]:
    return tuple(
        normalize_surface(morpheme["form"])
        for morpheme in morphemes
        if _is_content_tag(morpheme["tag"])
        and normalize_surface(morpheme["form"])
    )


class MvpInterestExtractor(EojeolNgramInterestExtractor):
    """Extract child interest candidates and decide whether to propose PENDING."""

    def __init__(
        self,
        catalog_path: Path | str = DEFAULT_CATALOG_PATH,
        context_rules_path: Path | str = DEFAULT_RULES_PATH,
        preference_rules_path: Path | str = DEFAULT_PREFERENCE_RULES_PATH,
    ) -> None:
        super().__init__(catalog_path, context_rules_path)
        self.preference_patterns, self.unknown_repeat_threshold = (
            self._load_preference_rules(preference_rules_path)
        )
        self.alias_signatures = {
            normalize_surface(pattern.alias): pattern.morpheme_signature
            for pattern in self.alias_patterns
        }

    def _load_preference_rules(
        self, rules_path: Path | str
    ) -> tuple[tuple[PreferencePattern, ...], int]:
        with Path(rules_path).open(encoding="utf-8") as file:
            raw = json.load(file)

        patterns: list[PreferencePattern] = []
        for field, polarity in (
            ("positiveExpressions", "POSITIVE"),
            ("negativeExpressions", "NEGATIVE"),
        ):
            expressions = raw.get(field)
            if not isinstance(expressions, list) or not expressions:
                raise ValueError(f"{field} must be a non-empty list")
            for expression in expressions:
                signature = _token_signature(self.kiwi.tokenize(expression))
                if not signature:
                    raise ValueError(f"empty preference expression: {expression}")
                patterns.append(
                    PreferencePattern(polarity, expression, signature)
                )

        threshold = raw.get("pendingPolicy", {}).get(
            "unknownDistinctUtteranceCount"
        )
        if not isinstance(threshold, int) or threshold < 2:
            raise ValueError("unknownDistinctUtteranceCount must be at least 2")
        return tuple(patterns), threshold

    @staticmethod
    def _split_clauses(
        morphemes: Sequence[dict[str, Any]],
    ) -> tuple[tuple[dict[str, Any], ...], ...]:
        clauses: list[tuple[dict[str, Any], ...]] = []
        current: list[dict[str, Any]] = []

        for index, morpheme in enumerate(morphemes):
            current.append(morpheme)
            is_punctuation = morpheme["tag"].startswith("SF") or morpheme[
                "tag"
            ].startswith("SP")
            is_connective = (
                morpheme["tag"].startswith("EC")
                and morpheme["form"] in CLAUSE_ENDINGS
            )
            next_content = next(
                (
                    following
                    for following in morphemes[index + 1 :]
                    if _is_content_tag(following["tag"])
                ),
                None,
            )
            is_want_expression = (
                morpheme["form"] == "고"
                and next_content is not None
                and normalize_surface(next_content["form"]) == "싶"
                and next_content["tag"].startswith("V")
            )
            if is_punctuation or (is_connective and not is_want_expression):
                clauses.append(tuple(current))
                current = []

        if current:
            clauses.append(tuple(current))
        return tuple(clause for clause in clauses if clause)

    def _candidate_in_clause(
        self,
        candidate: dict[str, Any],
        clause: Sequence[dict[str, Any]],
    ) -> bool:
        clause_signature = _morpheme_signature(clause)
        for match in candidate["matchedAliases"]:
            if "MORPHEME" in match["methods"]:
                alias_signature = self.alias_signatures.get(
                    normalize_surface(match["alias"]), ()
                )
                if _count_sequence(clause_signature, alias_signature):
                    return True

            if "CONTEXT_NGRAM" in match["methods"]:
                focus = normalize_surface(match["alias"])
                has_focus = any(
                    normalize_surface(morpheme["form"]) == focus
                    and morpheme["tag"] in self.allowed_focus_tags
                    for morpheme in clause
                )
                context_signatures = (
                    _token_signature(self.kiwi.tokenize(term))
                    for term in match.get("contextTerms", [])
                )
                if has_focus and any(
                    _count_sequence(clause_signature, signature)
                    for signature in context_signatures
                ):
                    return True
        return False

    def _preference_for_candidate(
        self,
        candidate: dict[str, Any],
        clauses: Sequence[Sequence[dict[str, Any]]],
    ) -> tuple[str, list[dict[str, str]]]:
        evidence: list[dict[str, str]] = []
        polarities: set[str] = set()

        for clause in clauses:
            if not self._candidate_in_clause(candidate, clause):
                continue
            signature = _morpheme_signature(clause)
            matches = [
                pattern
                for pattern in self.preference_patterns
                if _count_sequence(signature, pattern.signature)
            ]
            negative = [p for p in matches if p.polarity == "NEGATIVE"]
            selected = negative or [p for p in matches if p.polarity == "POSITIVE"]
            if selected:
                polarities.add(selected[0].polarity)
                for pattern in selected:
                    item = {
                        "polarity": pattern.polarity,
                        "expression": pattern.expression,
                    }
                    if item not in evidence:
                        evidence.append(item)

        if polarities == {"POSITIVE"}:
            return "POSITIVE", evidence
        if polarities == {"NEGATIVE"}:
            return "NEGATIVE", evidence
        return "UNKNOWN", evidence

    def extract(self, text: str) -> dict[str, Any]:
        result = super().extract(text)
        clauses = self._split_clauses(result["morphemes"])

        for candidate in result["candidates"]:
            methods = {
                method
                for match in candidate["matchedAliases"]
                for method in match["methods"]
            }
            match_types: list[str] = []
            if "MORPHEME" in methods:
                match_types.append("STRONG_DIRECT")
            if "CONTEXT_NGRAM" in methods:
                match_types.append("CONTEXT_REQUIRED")

            preference, evidence = self._preference_for_candidate(candidate, clauses)
            candidate["matchTypes"] = match_types
            candidate["preference"] = preference
            candidate["preferenceEvidence"] = evidence
            candidate["eligibleForPending"] = preference == "POSITIVE"
            candidate["eligibleReason"] = (
                "EXPLICIT_POSITIVE" if preference == "POSITIVE" else None
            )
        return result

    def extract_session(self, child_utterances: Sequence[str]) -> dict[str, Any]:
        if isinstance(child_utterances, (str, bytes)):
            raise ValueError("child_utterances must be a sequence of strings")

        utterance_results: list[dict[str, Any]] = []
        skipped: list[dict[str, Any]] = []
        failures: list[dict[str, Any]] = []
        aggregate: dict[str, dict[str, Any]] = {}

        for utterance_index, text in enumerate(child_utterances):
            if not isinstance(text, str) or not text.strip():
                skipped.append(
                    {"utteranceIndex": utterance_index, "reason": "EMPTY_STT"}
                )
                continue

            try:
                result = self.extract(text)
            except Exception as error:  # 한 발화 실패를 통화 전체 실패와 분리
                failures.append(
                    {
                        "utteranceIndex": utterance_index,
                        "reason": "ANALYSIS_FAILED",
                        "message": str(error),
                    }
                )
                continue

            utterance_results.append(
                {
                    "utteranceIndex": utterance_index,
                    "text": text,
                    "candidates": result["candidates"],
                }
            )
            for candidate in result["candidates"]:
                state = aggregate.setdefault(
                    candidate["interestKey"],
                    {
                        "interestKey": candidate["interestKey"],
                        "interestName": candidate["interestName"],
                        "categoryCode": candidate["categoryCode"],
                        "categoryName": candidate["categoryName"],
                        "matchTypes": set(),
                        "utteranceIndexes": set(),
                        "polarities": set(),
                        "evidence": [],
                    },
                )
                state["matchTypes"].update(candidate["matchTypes"])
                state["utteranceIndexes"].add(utterance_index)
                state["polarities"].update(
                    evidence["polarity"]
                    for evidence in candidate["preferenceEvidence"]
                )
                state["evidence"].append(
                    {
                        "utteranceIndex": utterance_index,
                        "text": text,
                        "preference": candidate["preference"],
                        "preferenceEvidence": candidate["preferenceEvidence"],
                    }
                )

        candidates: list[dict[str, Any]] = []
        for state in aggregate.values():
            polarities = state.pop("polarities")
            utterance_indexes = state.pop("utteranceIndexes")
            distinct_count = len(utterance_indexes)

            if polarities == {"POSITIVE"}:
                preference, eligible, reason = (
                    "POSITIVE",
                    True,
                    "EXPLICIT_POSITIVE",
                )
            elif polarities == {"NEGATIVE"}:
                preference, eligible, reason = (
                    "NEGATIVE",
                    False,
                    "EXPLICIT_NEGATIVE",
                )
            elif polarities == {"POSITIVE", "NEGATIVE"}:
                preference, eligible, reason = (
                    "UNKNOWN",
                    False,
                    "PREFERENCE_CONFLICT",
                )
            elif distinct_count >= self.unknown_repeat_threshold:
                preference, eligible, reason = (
                    "UNKNOWN",
                    True,
                    "REPEATED_MENTION",
                )
            else:
                preference, eligible, reason = (
                    "UNKNOWN",
                    False,
                    "INSUFFICIENT_EVIDENCE",
                )

            state["matchTypes"] = sorted(state["matchTypes"])
            state["distinctUtteranceCount"] = distinct_count
            state["preference"] = preference
            state["eligibleForPending"] = eligible
            state["eligibleReason"] = reason
            candidates.append(state)

        candidates.sort(
            key=lambda candidate: (
                not candidate["eligibleForPending"],
                -candidate["distinctUtteranceCount"],
                candidate["interestName"],
            )
        )
        return {
            "inputPolicy": "CHILD_FINAL_STT_ONLY",
            "utteranceCount": len(child_utterances),
            "analyzedUtteranceCount": len(utterance_results),
            "skipped": skipped,
            "failures": failures,
            "utterances": utterance_results,
            "candidates": candidates,
        }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract MVP interest candidates from finalized child STT."
    )
    parser.add_argument(
        "--text", action="append", required=True, help="Child STT text. Can be repeated."
    )
    args = parser.parse_args()
    result = MvpInterestExtractor().extract_session(args.text)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
