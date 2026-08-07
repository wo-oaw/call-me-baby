"""Kiwi 어휘 후보와 E5 의미 후보 기반 토픽 후보 생성."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Sequence

from e5_interest_retriever import E5InterestRetriever
from interest_extractor import _count_sequence
from mvp_interest_extractor import MvpInterestExtractor, _morpheme_signature


DEFAULT_CONFIG_PATH = Path(__file__).with_name("e5_hybrid_config_v1.json")


def load_hybrid_config(path: Path | str = DEFAULT_CONFIG_PATH) -> dict[str, Any]:
    with Path(path).open(encoding="utf-8") as file:
        config = json.load(file)
    if config.get("topK") != 3:
        raise ValueError("topK must be 3 for the MVP")
    threshold = config.get("minSimilarity")
    if not isinstance(threshold, (int, float)) or not 0 <= threshold <= 1:
        raise ValueError("minSimilarity must be between 0 and 1")
    return config


class HybridInterestExtractor(MvpInterestExtractor):
    """Kiwi·E5 후보 병합과 선호·부정 규칙 적용."""

    def __init__(
        self,
        semantic_retriever: E5InterestRetriever | None = None,
        config_path: Path | str = DEFAULT_CONFIG_PATH,
        device: str = "cpu",
        semantic_candidate_policy: str | None = None,
    ) -> None:
        super().__init__()
        self.hybrid_config = load_hybrid_config(config_path)
        self.semantic_retriever = semantic_retriever or E5InterestRetriever(
            passage_variant=self.hybrid_config["passageVariant"],
            device=device,
        )
        self.semantic_threshold = float(self.hybrid_config["minSimilarity"])
        self.semantic_top_k = int(self.hybrid_config["topK"])
        self.semantic_candidate_policy = (
            semantic_candidate_policy
            or self.hybrid_config["semanticCandidatePolicy"]
        )
        if self.semantic_candidate_policy not in {
            "TOP3_THRESHOLD",
            "TOP1_THRESHOLD",
            "TOP1_SCORE_AND_MARGIN",
        }:
            raise ValueError("unsupported semantic candidate policy")
        self.semantic_min_margin = float(
            self.hybrid_config["minTop1Top2Margin"]
        )

    def _clause_preference(
        self,
        clause: Sequence[dict[str, Any]],
    ) -> tuple[str, list[dict[str, str]]]:
        signature = _morpheme_signature(clause)
        matches = [
            pattern
            for pattern in self.preference_patterns
            if _count_sequence(signature, pattern.signature)
        ]
        negative = [pattern for pattern in matches if pattern.polarity == "NEGATIVE"]
        selected = negative or [
            pattern for pattern in matches if pattern.polarity == "POSITIVE"
        ]
        if not selected:
            return "UNKNOWN", []
        return selected[0].polarity, [
            {"polarity": pattern.polarity, "expression": pattern.expression}
            for pattern in selected
        ]

    @staticmethod
    def _clause_text(text: str, clause: Sequence[dict[str, Any]]) -> str:
        start = clause[0]["start"]
        end = clause[-1]["start"] + clause[-1]["length"]
        return text[start:end].strip()

    def extract(self, text: str) -> dict[str, Any]:
        """한 발화의 어휘·의미 후보와 선호 근거 추출."""
        result = super().extract(text)
        clauses = self._split_clauses(result["morphemes"])
        clause_texts = [self._clause_text(text, clause) for clause in clauses]
        semantic_results = self.semantic_retriever.search_batch(
            clause_texts,
            top_k=self.semantic_top_k,
        )
        candidates = {
            candidate["interestKey"]: candidate
            for candidate in result["candidates"]
        }

        for clause_index, (clause, semantic_result) in enumerate(
            zip(clauses, semantic_results)
        ):
            preference, preference_evidence = self._clause_preference(clause)
            top1_similarity = (
                semantic_result["candidates"][0]["similarity"]
                if semantic_result["candidates"]
                else None
            )
            top2_similarity = (
                semantic_result["candidates"][1]["similarity"]
                if len(semantic_result["candidates"]) > 1
                else None
            )
            margin = semantic_result.get("top1Top2Margin")
            if margin is None:
                margin = (
                    semantic_result["candidates"][0]["similarity"]
                    - semantic_result["candidates"][1]["similarity"]
                    if len(semantic_result["candidates"]) > 1
                    else 1.0
                )
            for semantic in semantic_result["candidates"]:
                if semantic["similarity"] < self.semantic_threshold:
                    continue

                interest = self.interests[semantic["interestKey"]]
                candidate = candidates.get(interest.key)
                if candidate is None:
                    # 의미 기반 후보 순위 확인
                    is_top1_match = semantic["rank"] == 1
                    is_conservative_match = (
                        is_top1_match
                        and margin >= self.semantic_min_margin
                    )
                    if (
                        self.semantic_candidate_policy == "TOP1_THRESHOLD"
                        and not is_top1_match
                    ):
                        continue
                    if (
                        self.semantic_candidate_policy
                        == "TOP1_SCORE_AND_MARGIN"
                        and not is_conservative_match
                    ):
                        continue
                    candidate = {
                        "interestKey": interest.key,
                        "interestName": interest.name,
                        "categoryCode": interest.category_code,
                        "categoryName": interest.category_name,
                        "matchedAliases": [],
                        "totalOccurrences": 0,
                        "matchTypes": [],
                        "preference": "UNKNOWN",
                        "preferenceEvidence": [],
                        "eligibleForPending": False,
                        "eligibleReason": None,
                    }
                    candidates[interest.key] = candidate

                if "SEMANTIC" not in candidate["matchTypes"]:
                    candidate["matchTypes"].append("SEMANTIC")
                candidate.setdefault("semanticEvidence", []).append(
                    {
                        "clauseIndex": clause_index,
                        "clauseText": clause_texts[clause_index],
                        "rank": semantic["rank"],
                        "similarity": semantic["similarity"],
                        "top1Similarity": top1_similarity,
                        "top2Similarity": top2_similarity,
                        "top1Top2Margin": margin,
                    }
                )
                for evidence in preference_evidence:
                    if evidence not in candidate["preferenceEvidence"]:
                        candidate["preferenceEvidence"].append(evidence)

        for candidate in candidates.values():
            polarities = {
                evidence["polarity"]
                for evidence in candidate["preferenceEvidence"]
            }
            if polarities == {"POSITIVE"}:
                candidate["preference"] = "POSITIVE"
                candidate["eligibleForPending"] = True
                candidate["eligibleReason"] = "EXPLICIT_POSITIVE"
            elif polarities == {"NEGATIVE"}:
                candidate["preference"] = "NEGATIVE"
                candidate["eligibleForPending"] = False
                candidate["eligibleReason"] = "EXPLICIT_NEGATIVE"
            elif polarities == {"POSITIVE", "NEGATIVE"}:
                candidate["preference"] = "UNKNOWN"
                candidate["eligibleForPending"] = False
                candidate["eligibleReason"] = "PREFERENCE_CONFLICT"

        result["hybridPolicy"] = {
            "candidateMerge": "KIWI_UNION_E5_BY_CLAUSE",
            "decisionStage": "AFTER_CANDIDATE_MERGE",
            "semanticCandidatePolicy": self.semantic_candidate_policy,
            "semanticThreshold": self.semantic_threshold,
            "semanticMinMargin": self.semantic_min_margin,
            "thresholdStatus": self.hybrid_config["status"],
        }
        result["candidates"] = sorted(
            candidates.values(),
            key=lambda candidate: (
                not candidate["eligibleForPending"],
                self._match_priority(candidate),
                -max(
                    (
                        evidence["similarity"]
                        for evidence in candidate.get("semanticEvidence", [])
                    ),
                    default=-1.0,
                ),
                -candidate["totalOccurrences"],
                candidate["interestName"],
            ),
        )
        return result

    @staticmethod
    def _match_priority(candidate: dict[str, Any]) -> int:
        match_types = set(candidate.get("matchTypes", []))
        if "STRONG_DIRECT" in match_types:
            return 0
        if "CONTEXT_REQUIRED" in match_types:
            return 1
        if "SEMANTIC" in match_types:
            return 2
        return 3


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract hybrid Kiwi and E5 interest candidates."
    )
    parser.add_argument("--text", action="append", required=True)
    parser.add_argument("--device", default="cpu")
    args = parser.parse_args()

    extractor = HybridInterestExtractor(device=args.device)
    result = extractor.extract_session(args.text)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
