"""관심사 PoC 결과를 실시간 대화 토픽 후보로 변환"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from typing import Any

from hybrid_interest_extractor import HybridInterestExtractor
from interest_extractor import Interest, normalize_surface
from speech_quality import assess_topic_speech


SAME_AS_ACTIVE = "SAME_AS_ACTIVE"
RELATED_TO_ACTIVE = "RELATED_TO_ACTIVE"
NEW_UNRELATED = "NEW_UNRELATED"
UNRESOLVED = "UNRESOLVED"

RelationScorer = Callable[[str, Sequence[str]], Mapping[str, float]]


class TopicPipeline:
    """한 발화의 토픽과 기존 관심사 관계, 노출 가능 여부를 계산"""

    def __init__(
        self,
        extractor: HybridInterestExtractor | None = None,
        relation_scorer: RelationScorer | None = None,
        related_similarity_threshold: float | None = None,
    ) -> None:
        self.extractor = extractor or HybridInterestExtractor()
        self.interests: Mapping[str, Interest] = self.extractor.interests
        self._interest_key_by_name = {
            normalize_surface(interest.name): interest.key
            for interest in self.interests.values()
        }
        self.relation_scorer = relation_scorer or self._score_catalog_relations
        hybrid_config = getattr(self.extractor, "hybrid_config", {})
        if not isinstance(hybrid_config, Mapping):
            hybrid_config = {}
        threshold = (
            related_similarity_threshold
            if related_similarity_threshold is not None
            else hybrid_config.get(
                "relatedSimilarityThreshold",
                getattr(self.extractor, "semantic_threshold", None),
            )
        )
        if not isinstance(threshold, (int, float)) or not 0 <= threshold <= 1:
            raise ValueError(
                "related_similarity_threshold must be between 0 and 1"
            )
        self.related_similarity_threshold = float(threshold)
        self.threshold_status = hybrid_config.get(
            "status",
            "MVP_ROUGH_THRESHOLD",
        )
        self.semantic_min_similarity = float(
            hybrid_config.get(
                "minSimilarity",
                getattr(self.extractor, "semantic_threshold", 0.60),
            )
        )
        self.single_mention_semantic_min_similarity = float(
            hybrid_config.get("singleMentionSemanticMinSimilarity", 0.80)
        )
        self.semantic_min_margin = float(
            hybrid_config.get("minTop1Top2Margin", 0.01)
        )

    def _score_catalog_relations(
        self,
        query_interest_key: str,
        target_interest_keys: Sequence[str],
    ) -> Mapping[str, float]:
        retriever = getattr(self.extractor, "semantic_retriever", None)
        if retriever is None or not hasattr(
            retriever, "score_interest_relations"
        ):
            return {}
        return retriever.score_interest_relations(
            query_interest_key,
            target_interest_keys,
        )

    def _normalize_active_interests(
        self,
        active_interests: Sequence[Mapping[str, Any]],
    ) -> list[dict[str, Any]]:
        if isinstance(active_interests, (str, bytes)):
            raise ValueError("active_interests must be a sequence of objects")

        normalized: list[dict[str, Any]] = []
        for index, active in enumerate(active_interests):
            if not isinstance(active, Mapping):
                raise ValueError(f"active_interests[{index}] must be an object")

            interest_id = active.get("interestId")
            name = active.get("name")
            if not isinstance(interest_id, int) or interest_id < 1:
                raise ValueError(
                    f"active_interests[{index}].interestId must be positive"
                )
            if not isinstance(name, str) or not name.strip():
                raise ValueError(
                    f"active_interests[{index}].name must be non-empty"
                )

            provided_key = active.get("interestKey")
            if provided_key is not None and (
                not isinstance(provided_key, str)
                or provided_key not in self.interests
            ):
                raise ValueError(
                    f"active_interests[{index}].interestKey is unknown"
                )
            resolved_key = provided_key or self._interest_key_by_name.get(
                normalize_surface(name)
            )
            normalized.append(
                {
                    "interestId": interest_id,
                    "interestKey": resolved_key,
                    "name": name.strip(),
                    "category": active.get("category"),
                }
            )
        return normalized

    @staticmethod
    def validate_event(event: Mapping[str, Any]) -> None:
        if not isinstance(event, Mapping):
            raise ValueError("event must be an object")
        for field in ("eventId", "text"):
            value = event.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"event.{field} must be non-empty")
        for field in ("callRoomId", "childId"):
            value = event.get(field)
            if not isinstance(value, int) or value < 1:
                raise ValueError(f"event.{field} must be positive")
        utterance_index = event.get("utteranceIndex")
        if not isinstance(utterance_index, int) or utterance_index < 0:
            raise ValueError("event.utteranceIndex must be zero or greater")
        if event.get("speaker") != "CHILD":
            raise ValueError("only CHILD speech can be analyzed")
        if event.get("isFinal") is not True:
            raise ValueError("only final STT can be analyzed")

    @staticmethod
    def _topic_name(candidate: Mapping[str, Any]) -> str:
        aliases = [
            match
            for match in candidate.get("matchedAliases", [])
            if isinstance(match.get("alias"), str) and match["alias"].strip()
        ]
        if not aliases:
            catalog_name = str(candidate["interestName"]).strip()
            for separator in ("·", ",", "/"):
                primary, found, _ = catalog_name.partition(separator)
                if found and primary.strip():
                    return primary.strip()
            return catalog_name
        best = max(
            aliases,
            key=lambda match: (
                len(normalize_surface(match["alias"])),
                int(match.get("occurrenceCount", 0)),
                match["alias"],
            ),
        )
        return best["alias"]

    @staticmethod
    def _semantic_similarity(candidate: Mapping[str, Any]) -> float | None:
        scores = [
            evidence.get("similarity")
            for evidence in candidate.get("semanticEvidence", [])
            if isinstance(evidence.get("similarity"), (int, float))
        ]
        return float(max(scores)) if scores else None

    @staticmethod
    def _semantic_ranking(candidate: Mapping[str, Any]) -> dict[str, float | None]:
        evidence_items = [
            evidence
            for evidence in candidate.get("semanticEvidence", [])
            if isinstance(evidence.get("similarity"), (int, float))
        ]
        if not evidence_items:
            return {
                "top1Similarity": None,
                "top2Similarity": None,
                "top1Top2Margin": None,
            }
        best = max(evidence_items, key=lambda evidence: evidence["similarity"])
        return {
            field: (
                float(best[field])
                if isinstance(best.get(field), (int, float))
                else None
            )
            for field in (
                "top1Similarity",
                "top2Similarity",
                "top1Top2Margin",
            )
        }

    def _same_active_interest(
        self,
        candidate: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
    ) -> Mapping[str, Any] | None:
        candidate_key = candidate["interestKey"]
        candidate_names = {
            normalize_surface(candidate["interestName"]),
            *(
                normalize_surface(match["alias"])
                for match in candidate.get("matchedAliases", [])
                if isinstance(match.get("alias"), str)
            ),
        }
        return next(
            (
                active
                for active in active_interests
                if active.get("interestKey") == candidate_key
                or normalize_surface(active["name"]) in candidate_names
            ),
            None,
        )

    def _relation_to_active(
        self,
        candidate: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
    ) -> tuple[str, dict[str, Any] | None]:
        if not active_interests:
            return NEW_UNRELATED, None

        # 같은 항목은 SAME, E5 기준을 넘는 다른 항목은 RELATED로 구분
        same = self._same_active_interest(candidate, active_interests)
        if same is not None:
            return SAME_AS_ACTIVE, {
                "interestId": same["interestId"],
                "interestKey": same.get("interestKey"),
                "name": same["name"],
                "similarity": 1.0,
            }

        resolved_by_key = {
            active["interestKey"]: active
            for active in active_interests
            if active.get("interestKey") is not None
        }
        if not resolved_by_key:
            return UNRESOLVED, None

        scores = self.relation_scorer(
            candidate["interestKey"],
            tuple(resolved_by_key),
        )
        valid_scores = {
            key: float(score)
            for key, score in scores.items()
            if key in resolved_by_key and isinstance(score, (int, float))
        }
        if not valid_scores:
            return UNRESOLVED, None

        related_key, similarity = max(
            valid_scores.items(),
            key=lambda item: (item[1], item[0]),
        )
        if similarity < self.related_similarity_threshold:
            return NEW_UNRELATED, None

        related = resolved_by_key[related_key]
        return RELATED_TO_ACTIVE, {
            "interestId": related["interestId"],
            "interestKey": related_key,
            "name": related["name"],
            "similarity": similarity,
        }

    def _realtime_eligibility(
        self,
        candidate: Mapping[str, Any],
        relation: str,
        compact_length: int,
    ) -> tuple[bool, str]:
        if candidate.get("eligibleReason") == "PREFERENCE_CONFLICT":
            return False, "PREFERENCE_CONFLICT"
        if candidate.get("preference") == "NEGATIVE":
            return False, "EXPLICIT_NEGATIVE"
        match_types = set(candidate.get("matchTypes", []))
        if not match_types:
            return False, "NO_SUPPORTED_MATCH"
        if match_types & {"DIRECT", "CONTEXT_REQUIRED"}:
            return True, "DIRECT_MATCH"
        if compact_length < 4:
            return False, "SHORT_SEMANTIC_ONLY"
        similarity = self._semantic_similarity(candidate)
        if similarity is None or similarity < self.semantic_min_similarity:
            return False, "LOW_SEMANTIC_SIMILARITY"
        margin = self._semantic_ranking(candidate)["top1Top2Margin"]
        if margin is None or margin < self.semantic_min_margin:
            return False, "LOW_SEMANTIC_MARGIN"
        if similarity < self.single_mention_semantic_min_similarity:
            return False, "SEMANTIC_DIAGNOSTIC_ONLY"
        if relation == UNRESOLVED:
            return True, "HIGH_SEMANTIC_SIMILARITY_WITHOUT_PERSONALIZATION"
        return True, "HIGH_SEMANTIC_SIMILARITY"

    def _to_topic(
        self,
        text: str,
        candidate: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
        compact_length: int,
    ) -> dict[str, Any]:
        relation, related_active = self._relation_to_active(
            candidate,
            active_interests,
        )
        eligible, eligibility_reason = self._realtime_eligibility(
            candidate,
            relation,
            compact_length,
        )
        topic_name = self._topic_name(candidate)
        semantic_similarity = self._semantic_similarity(candidate)
        semantic_ranking = self._semantic_ranking(candidate)

        return {
            "topicKey": candidate["interestKey"],
            "topicName": topic_name,
            "catalogInterestKey": candidate["interestKey"],
            "catalogInterestName": candidate["interestName"],
            "categoryCode": candidate["categoryCode"],
            "categoryName": candidate["categoryName"],
            "relationToActive": relation,
            "relatedActiveInterest": related_active,
            "personalizationBoost": relation == RELATED_TO_ACTIVE,
            "matchTypes": list(candidate.get("matchTypes", [])),
            "preference": candidate.get("preference", "UNKNOWN"),
            "realtimePromptEligible": eligible,
            "realtimeEligibilityReason": eligibility_reason,
            "promptText": (
                f"{topic_name} 이야기를 더 이어가 볼까요?"
                if eligible
                else None
            ),
            "evidence": {
                "text": text,
                "semanticSimilarity": semantic_similarity,
                **semantic_ranking,
                "matchedAliases": [
                    match["alias"]
                    for match in candidate.get("matchedAliases", [])
                ],
                "preferenceEvidence": list(
                    candidate.get("preferenceEvidence", [])
                ),
            },
        }

    def analyze_event(
        self,
        event: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
    ) -> dict[str, Any]:
        """확정된 아이 STT 한 건을 세션 상태 없이 분석"""
        self.validate_event(event)
        normalized_active = self._normalize_active_interests(active_interests)
        text = event["text"].strip()
        speech_quality = assess_topic_speech(text)
        extraction = (
            self.extractor.extract(text)
            if speech_quality.accepted
            else {"text": text, "candidates": [], "hybridPolicy": {}}
        )
        hybrid_policy = extraction.get("hybridPolicy", {})
        if not isinstance(hybrid_policy, Mapping):
            hybrid_policy = {}
        hybrid_config = getattr(self.extractor, "hybrid_config", {})
        if not isinstance(hybrid_config, Mapping):
            hybrid_config = {}
        topics = [
            self._to_topic(
                text,
                candidate,
                normalized_active,
                speech_quality.compact_length,
            )
            for candidate in extraction["candidates"]
        ]
        relation_priority = {
            RELATED_TO_ACTIVE: 0,
            SAME_AS_ACTIVE: 1,
            NEW_UNRELATED: 2,
            UNRESOLVED: 3,
        }
        # 긍정 신호와 기존 관심사 관계가 강한 후보를 먼저 제안
        topics.sort(
            key=lambda topic: (
                not topic["realtimePromptEligible"],
                self._match_priority(topic),
                topic["preference"] != "POSITIVE",
                relation_priority[topic["relationToActive"]],
                -(
                    topic["evidence"]["semanticSimilarity"]
                    if topic["evidence"]["semanticSimilarity"] is not None
                    else -1.0
                ),
                topic["topicName"],
            )
        )

        return {
            "schemaVersion": "1.0",
            "inputPolicy": "CHILD_FINAL_STT_ONLY",
            "eventId": event["eventId"],
            "callRoomId": event["callRoomId"],
            "childId": event["childId"],
            "utteranceIndex": event["utteranceIndex"],
            "speechQuality": speech_quality.as_dict(),
            "analysisPolicy": {
                "purpose": "REALTIME_TOPIC_CANDIDATE",
                "semanticCandidatePolicy": hybrid_policy.get(
                    "semanticCandidatePolicy",
                    hybrid_config.get("semanticCandidatePolicy"),
                ),
                "semanticMinSimilarity": hybrid_policy.get(
                    "semanticThreshold",
                    hybrid_config.get("minSimilarity"),
                ),
                "singleMentionSemanticMinSimilarity": (
                    self.single_mention_semantic_min_similarity
                ),
                "semanticMinTop1Top2Margin": hybrid_policy.get(
                    "semanticMinMargin",
                    hybrid_config.get("minTop1Top2Margin"),
                ),
                "configVersion": hybrid_config.get("version"),
                "relatedSimilarityThreshold": self.related_similarity_threshold,
                "thresholdStatus": self.threshold_status,
                "persistentInterestDecision": "PARENT_CONFIRMATION_REQUIRED",
            },
            "topics": topics,
        }

    @staticmethod
    def _match_priority(topic: Mapping[str, Any]) -> int:
        match_types = set(topic.get("matchTypes", []))
        if "DIRECT" in match_types:
            return 0
        if "CONTEXT_REQUIRED" in match_types:
            return 1
        if "SEMANTIC" in match_types:
            return 2
        return 3
