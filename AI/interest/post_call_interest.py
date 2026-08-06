"""통화 중 누적된 세션을 부모 확인용 관심사 후보로 종합"""

from __future__ import annotations

from collections import Counter
from collections.abc import Mapping
from copy import deepcopy
from typing import Any


POLICY_VERSION = "post-call-interest-v3"
SCORE_VERSION = "post-call-interest-score-v2"

SEMANTIC_MIN_SIMILARITY = 0.60
SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY = 0.80
MAX_CANDIDATES = 3

SAME_AS_ACTIVE = "SAME_AS_ACTIVE"
RELATED_TO_ACTIVE = "RELATED_TO_ACTIVE"

CONTINUE = "CONTINUE"
SKIP = "SKIP"
NONE = "NONE"


class PostCallInterestAnalyzer:
    """후보 선정 규칙과 설명 가능한 점수를 한 곳에서 계산"""

    def analyze(self, state: Mapping[str, Any]) -> dict[str, Any]:
        call_room_id = self._positive_int(state.get("callRoomId"), "callRoomId")
        child_id = self._positive_int(state.get("childId"), "childId")
        topics = self._mapping(state.get("topics", {}), "topics")
        processed_events = self._mapping(
            state.get("processedEvents", {}),
            "processedEvents",
        )
        prompts = self._mapping(state.get("prompts", {}), "prompts")

        candidates: list[dict[str, Any]] = []
        excluded_topics: list[dict[str, Any]] = []

        for topic_key in sorted(topics):
            raw_topic = self._mapping(topics[topic_key], "topic")
            topic = self._summarize_topic(
                str(topic_key),
                raw_topic,
                processed_events,
                prompts,
            )
            exclusion_reason = self._exclusion_reason(topic)
            if exclusion_reason is not None:
                excluded_topics.append(
                    self._excluded_topic(topic, exclusion_reason)
                )
                continue

            topic["eligibleReasons"] = self._eligible_reasons(topic)
            topic["scoreBreakdown"] = self._score_breakdown(topic)
            topic["score"] = self._score(topic)
            topic["scoreVersion"] = SCORE_VERSION
            candidates.append(topic)

        candidates.sort(
            key=lambda item: (
                -item["score"],
                item["catalogInterestName"],
                item["topicKey"],
            )
        )
        overflow = candidates[MAX_CANDIDATES:]
        candidates = candidates[:MAX_CANDIDATES]
        excluded_topics.extend(
            self._excluded_topic(topic, "RANK_LIMIT")
            for topic in overflow
        )
        for rank, candidate in enumerate(candidates, start=1):
            candidate["rank"] = rank

        exclusion_counts = Counter(
            item["reason"] for item in excluded_topics
        )
        return {
            "schemaVersion": "1.0",
            "policyVersion": POLICY_VERSION,
            "scoreVersion": SCORE_VERSION,
            "callRoomId": call_room_id,
            "childId": child_id,
            "evaluatedTopicCount": len(topics),
            "candidateCount": len(candidates),
            "excludedTopicCount": len(excluded_topics),
            "exclusionReasonCounts": dict(sorted(exclusion_counts.items())),
            "candidates": candidates,
            "excludedTopics": excluded_topics,
        }

    @staticmethod
    def _excluded_topic(
        topic: Mapping[str, Any],
        reason: str,
    ) -> dict[str, Any]:
        return {
            "topicKey": topic["topicKey"],
            "catalogInterestName": topic["catalogInterestName"],
            "reason": reason,
            "utteranceCount": topic["utteranceCount"],
            "matchTypes": topic["matchTypes"],
            "directMatch": topic["directMatch"],
            "maxSemanticSimilarity": topic["maxSemanticSimilarity"],
            "semanticSimilarityBand": topic["semanticSimilarityBand"],
            "preferenceCounts": topic["preferenceCounts"],
            "realtimeDecisionCounts": topic["realtimeDecisionCounts"],
            "evidence": topic["evidence"],
        }

    def _summarize_topic(
        self,
        topic_key: str,
        topic: Mapping[str, Any],
        processed_events: Mapping[str, Any],
        prompts: Mapping[str, Any],
    ) -> dict[str, Any]:
        utterance_preferences = self._mapping(
            topic.get("utterancePreferences", {}),
            "utterancePreferences",
        )
        preference_counts = Counter(
            str(value) for value in utterance_preferences.values()
        )
        decision_counts = Counter({CONTINUE: 0, SKIP: 0, NONE: 0})
        for prompt_id in topic.get("promptIds", []):
            raw_prompt = prompts.get(str(prompt_id))
            if not isinstance(raw_prompt, Mapping):
                continue
            decision = str(raw_prompt.get("decision", NONE))
            if decision in {CONTINUE, SKIP, NONE}:
                decision_counts[decision] += 1

        evidence = self._evidence(
            topic_key,
            topic.get("evidenceEventIds", []),
            processed_events,
        )
        category_code = next(
            (item["categoryCode"] for item in evidence if item["categoryCode"]),
            None,
        )
        category_name = next(
            (item["categoryName"] for item in evidence if item["categoryName"]),
            None,
        )
        matched_aliases = sorted(
            {
                alias
                for item in evidence
                for alias in item["matchedAliases"]
                if isinstance(alias, str) and alias.strip()
            }
        )
        match_types = sorted(
            str(value) for value in topic.get("matchTypes", [])
        )
        max_similarity = self._optional_score(
            topic.get("maxSemanticSimilarity")
        )

        return {
            "topicKey": topic_key,
            "topicName": self._text(topic.get("topicName"), "topicName"),
            "catalogInterestName": self._text(
                topic.get("catalogInterestName"),
                "catalogInterestName",
            ),
            "categoryCode": category_code,
            "categoryName": category_name,
            "relationToActive": str(topic.get("relationToActive", "UNRESOLVED")),
            "relatedActiveInterest": deepcopy(
                topic.get("relatedActiveInterest")
            ),
            "utteranceCount": len(utterance_preferences),
            "preferenceCounts": {
                value: preference_counts.get(value, 0)
                for value in ("POSITIVE", "NEGATIVE", "UNKNOWN", "CONFLICT")
            },
            "realtimeDecisionCounts": {
                value: decision_counts.get(value, 0)
                for value in (CONTINUE, SKIP, NONE)
            },
            "matchTypes": match_types,
            "directMatch": bool(
                {"DIRECT", "CONTEXT_REQUIRED"} & set(match_types)
            ),
            "matchedAliases": matched_aliases,
            "maxSemanticSimilarity": max_similarity,
            "semanticSimilarityBand": self._semantic_similarity_band(
                max_similarity
            ),
            "evidenceEventIds": [item["eventId"] for item in evidence],
            "evidenceUtteranceIndexes": sorted(
                int(index) for index in utterance_preferences
            ),
            "evidence": evidence,
        }

    def _evidence(
        self,
        topic_key: str,
        event_ids: Any,
        processed_events: Mapping[str, Any],
    ) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for event_id in event_ids if isinstance(event_ids, list) else []:
            analysis = processed_events.get(str(event_id))
            if not isinstance(analysis, Mapping):
                continue
            raw_topic = next(
                (
                    item
                    for item in analysis.get("topics", [])
                    if isinstance(item, Mapping)
                    and item.get("topicKey") == topic_key
                ),
                None,
            )
            if raw_topic is None:
                continue
            raw_evidence = raw_topic.get("evidence", {})
            if not isinstance(raw_evidence, Mapping):
                raw_evidence = {}
            utterance_index = analysis.get("utteranceIndex")
            if not isinstance(utterance_index, int):
                continue
            items.append(
                {
                    "eventId": str(event_id),
                    "utteranceIndex": utterance_index,
                    "text": str(raw_evidence.get("text", "")),
                    "preference": str(raw_topic.get("preference", "UNKNOWN")),
                    "matchTypes": sorted(
                        str(value) for value in raw_topic.get("matchTypes", [])
                    ),
                    "matchedAliases": list(
                        raw_evidence.get("matchedAliases", [])
                    ),
                    "semanticSimilarity": self._optional_score(
                        raw_evidence.get("semanticSimilarity")
                    ),
                    "categoryCode": raw_topic.get("categoryCode"),
                    "categoryName": raw_topic.get("categoryName"),
                }
            )
        return sorted(
            items,
            key=lambda item: (item["utteranceIndex"], item["eventId"]),
        )

    @staticmethod
    def _exclusion_reason(topic: Mapping[str, Any]) -> str | None:
        preference = topic["preferenceCounts"]
        if topic["relationToActive"] == SAME_AS_ACTIVE:
            return "SAME_AS_ACTIVE"
        if preference["CONFLICT"] > 0 or (
            preference["POSITIVE"] > 0 and preference["NEGATIVE"] > 0
        ):
            return "PREFERENCE_CONFLICT"
        if preference["NEGATIVE"] > 0 and preference["POSITIVE"] == 0:
            return "EXPLICIT_NEGATIVE_ONLY"

        has_positive = preference["POSITIVE"] > 0
        has_repetition = topic["utteranceCount"] >= 2
        has_parent_continue = topic["realtimeDecisionCounts"][CONTINUE] > 0
        if not (has_positive or has_repetition or has_parent_continue):
            return "INSUFFICIENT_INTEREST_SIGNAL"

        if topic["directMatch"]:
            return None
        similarity = topic.get("maxSemanticSimilarity")
        if not isinstance(similarity, (int, float)):
            return "INSUFFICIENT_TOPIC_EVIDENCE"
        if (
            similarity >= SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY
            and has_parent_continue
        ):
            return None
        if (
            similarity >= SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY
            and has_positive
        ):
            return None
        if (
            similarity >= SEMANTIC_MIN_SIMILARITY
            and has_repetition
        ):
            return None
        if similarity >= SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY:
            return "STRONG_SEMANTIC_POSITIVE_REQUIRED"
        if similarity >= SEMANTIC_MIN_SIMILARITY:
            return "SEMANTIC_REPETITION_REQUIRED"
        return "LOW_SEMANTIC_CONFIDENCE"

    @staticmethod
    def _eligible_reasons(topic: Mapping[str, Any]) -> list[str]:
        reasons: list[str] = []
        if topic["directMatch"]:
            reasons.append("DIRECT_MATCH")
        similarity = topic.get("maxSemanticSimilarity")
        if isinstance(similarity, (int, float)):
            if similarity >= SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY:
                reasons.append("HIGH_SEMANTIC_SIMILARITY")
            elif (
                similarity >= SEMANTIC_MIN_SIMILARITY
                and topic["utteranceCount"] >= 2
            ):
                reasons.append("REPEATED_SEMANTIC_MATCH")
        if topic["realtimeDecisionCounts"][CONTINUE] > 0:
            reasons.append("PARENT_CONTINUE")
        if topic["preferenceCounts"]["POSITIVE"] > 0:
            reasons.append("EXPLICIT_POSITIVE")
        if topic["utteranceCount"] >= 2:
            reasons.append("REPEATED_UTTERANCES")
        if topic["relationToActive"] == RELATED_TO_ACTIVE:
            reasons.append("RELATED_TO_ACTIVE")
        return reasons

    @staticmethod
    def _score_breakdown(topic: Mapping[str, Any]) -> dict[str, float]:
        """관심사 점수 구성 계산"""
        breakdown = {
            "parentContinue": 0.0,
            "explicitPositive": 0.0,
            "repetition": 0.0,
            "relatedToActive": 0.0,
            "semanticSimilarity": 0.0,
            "parentSkip": 0.0,
        }
        if topic["realtimeDecisionCounts"][CONTINUE] > 0:
            breakdown["parentContinue"] = 0.05
        if topic["preferenceCounts"]["POSITIVE"] > 0:
            breakdown["explicitPositive"] = 0.10
        if topic["utteranceCount"] >= 2:
            breakdown["repetition"] = 0.25 + min(
                0.10,
                (topic["utteranceCount"] - 2) * 0.05,
            )
        if topic["relationToActive"] == RELATED_TO_ACTIVE:
            breakdown["relatedToActive"] = 0.05
        similarity = topic.get("maxSemanticSimilarity")
        if isinstance(similarity, (int, float)):
            breakdown["semanticSimilarity"] = round(
                max(0.0, min(1.0, float(similarity))) * 0.05,
                4,
            )
        return breakdown

    @classmethod
    def _score(cls, topic: Mapping[str, Any]) -> float:
        """관심사 최종 점수 계산"""
        score = sum(cls._score_breakdown(topic).values())
        return round(max(0.0, min(1.0, score)), 4)

    @staticmethod
    def _semantic_similarity_band(value: float | None) -> str:
        """의미 유사도 구간 분류"""
        if value is None:
            return "NONE"
        if value >= SINGLE_MENTION_SEMANTIC_MIN_SIMILARITY:
            return "HIGH"
        if value >= SEMANTIC_MIN_SIMILARITY:
            return "MEDIUM"
        return "LOW"

    @staticmethod
    def _mapping(value: Any, field_name: str) -> Mapping[str, Any]:
        if not isinstance(value, Mapping):
            raise ValueError(f"{field_name} must be an object")
        return value

    @staticmethod
    def _positive_int(value: Any, field_name: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or value < 1:
            raise ValueError(f"{field_name} must be positive")
        return value

    @staticmethod
    def _text(value: Any, field_name: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field_name} must be non-empty")
        return value.strip()

    @staticmethod
    def _optional_score(value: Any) -> float | None:
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            return None
        return float(value)
