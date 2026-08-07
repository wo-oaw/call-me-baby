from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from interest_extractor import load_catalog  # noqa: E402
from topic_pipeline import (  # noqa: E402
    NEW_UNRELATED,
    RELATED_TO_ACTIVE,
    SAME_AS_ACTIVE,
    UNRESOLVED,
    TopicPipeline,
)


class FakeExtractor:
    def __init__(self, candidates: list[dict]) -> None:
        _, self.interests = load_catalog()
        self.semantic_threshold = 0.60
        self.hybrid_config = {
            "version": "1.1.1",
            "semanticCandidatePolicy": "TOP1_SCORE_AND_MARGIN",
            "minSimilarity": 0.60,
            "singleMentionSemanticMinSimilarity": 0.80,
            "relatedSimilarityThreshold": 0.84,
            "minTop1Top2Margin": 0.01,
            "status": "LOG_CALIBRATION",
        }
        self.candidates = candidates

    def extract(self, text: str) -> dict:
        return {"text": text, "candidates": self.candidates}


class FakeRelationScorer:
    def __init__(self, scores: dict[tuple[str, str], float]) -> None:
        self.scores = scores

    def __call__(self, query_key: str, target_keys: tuple[str, ...]) -> dict[str, float]:
        return {
            target_key: self.scores.get((query_key, target_key), 0.0)
            for target_key in target_keys
        }


def candidate(
    interest_key: str,
    *,
    alias: str | None = None,
    preference: str = "UNKNOWN",
    eligible_reason: str | None = None,
    semantic_similarity: float | None = 0.9,
    semantic_margin: float = 0.02,
) -> dict:
    _, interests = load_catalog()
    interest = interests[interest_key]
    matched_aliases = (
        [
            {
                "alias": alias,
                "methods": ["MORPHEME"],
                "occurrenceCount": 1,
            }
        ]
        if alias is not None
        else []
    )
    semantic_evidence = (
        [
            {
                "clauseIndex": 0,
                "clauseText": interest.name,
                "rank": 1,
                "similarity": semantic_similarity,
                "top1Similarity": semantic_similarity,
                "top2Similarity": semantic_similarity - semantic_margin,
                "top1Top2Margin": semantic_margin,
            }
        ]
        if semantic_similarity is not None
        else []
    )
    return {
        "interestKey": interest.key,
        "interestName": interest.name,
        "categoryCode": interest.category_code,
        "categoryName": interest.category_name,
        "matchedAliases": matched_aliases,
        "totalOccurrences": len(matched_aliases),
        "matchTypes": ["STRONG_DIRECT"] if matched_aliases else ["SEMANTIC"],
        "preference": preference,
        "preferenceEvidence": [],
        "eligibleForPending": preference == "POSITIVE",
        "eligibleReason": eligible_reason,
        "semanticEvidence": semantic_evidence,
    }


def event(text: str = "공룡 이야기를 했어") -> dict:
    return {
        "schemaVersion": "1.0",
        "eventId": "evt-001",
        "callRoomId": 101,
        "childId": 7,
        "utteranceIndex": 3,
        "speaker": "CHILD",
        "isFinal": True,
        "text": text,
    }


class TopicPipelineTest(unittest.TestCase):
    @staticmethod
    def active(
        interest_id: int,
        name: str,
        interest_key: str | None = None,
    ) -> dict:
        value = {"interestId": interest_id, "name": name}
        if interest_key is not None:
            value["interestKey"] = interest_key
        return value

    def pipeline(
        self,
        candidates: list[dict],
        scores: dict[tuple[str, str], float] | None = None,
    ) -> TopicPipeline:
        return TopicPipeline(
            extractor=FakeExtractor(candidates),
            relation_scorer=FakeRelationScorer(scores or {}),
            related_similarity_threshold=0.84,
        )

    def test_repeated_noise_is_filtered_before_extraction(self) -> None:
        pipeline = self.pipeline([candidate("DINOSAURS", alias="공룡")])

        result = pipeline.analyze_event(event("아" * 200), [])

        self.assertEqual([], result["topics"])
        self.assertFalse(result["speechQuality"]["accepted"])
        self.assertEqual(
            "REPEATED_SINGLE_CHARACTER",
            result["speechQuality"]["reason"],
        )

    def test_meaningful_speech_with_repetition_is_preserved(self) -> None:
        pipeline = self.pipeline([candidate("DINOSAURS", alias="공룡")])

        result = pipeline.analyze_event(event("아아 공룡 그렸어"), [])

        self.assertTrue(result["speechQuality"]["accepted"])
        self.assertEqual(1, len(result["topics"]))

    def test_same_catalog_interest_is_not_a_new_relation(self) -> None:
        pipeline = self.pipeline([candidate("DINOSAURS", alias="공룡")])

        result = pipeline.analyze_event(
            event(),
            [self.active(12, "공룡", "DINOSAURS")],
        )
        topic = result["topics"][0]

        self.assertEqual(SAME_AS_ACTIVE, topic["relationToActive"])
        self.assertFalse(topic["personalizationBoost"])
        self.assertTrue(topic["realtimePromptEligible"])

    def test_related_catalog_interest_gets_personalization_boost(self) -> None:
        pipeline = self.pipeline(
            [candidate("DINOSAURS", alias="티라노사우루스")],
            {("DINOSAURS", "WILD_ANIMALS"): 0.9},
        )

        result = pipeline.analyze_event(
            event("티라노사우루스가 제일 좋아"),
            [self.active(11, "야생동물", "WILD_ANIMALS")],
        )
        topic = result["topics"][0]

        self.assertEqual(RELATED_TO_ACTIVE, topic["relationToActive"])
        self.assertTrue(topic["personalizationBoost"])
        self.assertEqual("야생동물", topic["relatedActiveInterest"]["name"])
        self.assertEqual(
            "공룡 이야기를 더 이어가 볼까요?",
            topic["promptText"],
        )
        self.assertEqual(
            ["티라노사우루스"],
            topic["evidence"]["matchedAliases"],
        )

    def test_low_relation_score_keeps_new_topic_unrelated(self) -> None:
        pipeline = self.pipeline(
            [candidate("MUSIC_INSTRUMENTS", alias="피아노")],
            {("MUSIC_INSTRUMENTS", "DINOSAURS"): 0.2},
        )

        result = pipeline.analyze_event(
            event("피아노를 쳤어"),
            [self.active(12, "공룡", "DINOSAURS")],
        )

        self.assertEqual(
            NEW_UNRELATED,
            result["topics"][0]["relationToActive"],
        )

    def test_negative_topic_is_not_exposed_in_realtime(self) -> None:
        pipeline = self.pipeline(
            [
                candidate(
                    "DINOSAURS",
                    alias="공룡",
                    preference="NEGATIVE",
                    eligible_reason="EXPLICIT_NEGATIVE",
                )
            ]
        )

        topic = pipeline.analyze_event(event("공룡은 싫어"), [])["topics"][0]

        self.assertFalse(topic["realtimePromptEligible"])
        self.assertEqual("EXPLICIT_NEGATIVE", topic["realtimeEligibilityReason"])
        self.assertIsNone(topic["promptText"])

    def test_unmapped_active_interest_does_not_block_topic(self) -> None:
        pipeline = self.pipeline([candidate("DINOSAURS", alias="공룡")])

        topic = pipeline.analyze_event(
            event(),
            [self.active(99, "사용자 정의 관심사")],
        )["topics"][0]

        self.assertEqual(UNRESOLVED, topic["relationToActive"])
        self.assertTrue(topic["realtimePromptEligible"])
        self.assertEqual(
            "DIRECT_MATCH",
            topic["realtimeEligibilityReason"],
        )

    def test_active_interest_key_is_resolved_from_catalog_name(self) -> None:
        pipeline = self.pipeline([candidate("DINOSAURS", alias="공룡")])

        topic = pipeline.analyze_event(
            event(),
            [self.active(12, "공룡")],
        )["topics"][0]

        self.assertEqual(SAME_AS_ACTIVE, topic["relationToActive"])
        self.assertEqual("DINOSAURS", topic["relatedActiveInterest"]["interestKey"])

    def test_only_final_child_stt_is_accepted(self) -> None:
        pipeline = self.pipeline([])
        parent_event = event()
        parent_event["speaker"] = "PARENT"
        partial_event = event()
        partial_event["isFinal"] = False

        with self.assertRaises(ValueError):
            pipeline.analyze_event(parent_event, [])
        with self.assertRaises(ValueError):
            pipeline.analyze_event(partial_event, [])

    def test_threshold_status_is_exposed_for_observability(self) -> None:
        result = self.pipeline([]).analyze_event(event(), [])

        self.assertEqual(0.60, result["analysisPolicy"]["semanticMinSimilarity"])
        self.assertEqual(
            0.80,
            result["analysisPolicy"]["singleMentionSemanticMinSimilarity"],
        )
        self.assertEqual(
            0.01,
            result["analysisPolicy"]["semanticMinTop1Top2Margin"],
        )
        self.assertEqual("1.1.1", result["analysisPolicy"]["configVersion"])
        self.assertEqual(
            "LOG_CALIBRATION",
            result["analysisPolicy"]["thresholdStatus"],
        )

    def test_medium_semantic_similarity_requires_repetition(self) -> None:
        """중간 유사도 단일 발화 보류 확인"""
        topic = self.pipeline(
            [candidate("DINOSAURS", semantic_similarity=0.65)]
        ).analyze_event(event(), [])["topics"][0]

        self.assertFalse(topic["realtimePromptEligible"])
        self.assertEqual(
            "SEMANTIC_DIAGNOSTIC_ONLY",
            topic["realtimeEligibilityReason"],
        )

    def test_high_semantic_similarity_is_immediately_eligible(self) -> None:
        """높은 유사도 단일 발화 허용 확인"""
        topic = self.pipeline(
            [candidate("DINOSAURS", semantic_similarity=0.80)]
        ).analyze_event(event(), [])["topics"][0]

        self.assertTrue(topic["realtimePromptEligible"])
        self.assertEqual(
            "HIGH_SEMANTIC_SIMILARITY",
            topic["realtimeEligibilityReason"],
        )

    def test_low_margin_semantic_topic_is_not_exposed(self) -> None:
        topic = self.pipeline(
            [
                candidate(
                    "EMOTIONS",
                    semantic_similarity=0.82,
                    semantic_margin=0.001,
                )
            ]
        ).analyze_event(event("오늘 감기 걸린 것 같아요"), [])["topics"][0]

        self.assertFalse(topic["realtimePromptEligible"])
        self.assertEqual("LOW_SEMANTIC_MARGIN", topic["realtimeEligibilityReason"])

    def test_direct_topic_is_ranked_before_higher_semantic_topic(self) -> None:
        topics = self.pipeline(
            [
                candidate("EMOTIONS", semantic_similarity=0.90),
                candidate("HEALTH_SAFETY", alias="감기", semantic_similarity=None),
            ]
        ).analyze_event(event("오늘 감기 걸린 것 같아요"), [])["topics"]

        self.assertEqual("HEALTH_SAFETY", topics[0]["topicKey"])
        self.assertEqual("건강", topics[0]["topicName"])
        self.assertEqual("건강·안전", topics[0]["catalogInterestName"])
        self.assertEqual(["감기"], topics[0]["evidence"]["matchedAliases"])

    def test_semantic_topic_uses_concise_realtime_name(self) -> None:
        topic = self.pipeline(
            [candidate("BLOCK_CONSTRUCTION", semantic_similarity=0.90)]
        ).analyze_event(event("조각을 높이 쌓아 성을 만들었어요"), [])["topics"][0]

        self.assertEqual("블록", topic["topicName"])
        self.assertEqual("블록·구조물 만들기", topic["catalogInterestName"])
        self.assertEqual("블록 이야기를 더 이어가 볼까요?", topic["promptText"])

    def test_semantic_topic_uses_curated_name_not_catalog_separator_heuristic(self) -> None:
        topic = self.pipeline(
            [candidate("HEALTH_SAFETY", semantic_similarity=0.90)]
        ).analyze_event(event("몸이 좋지 않아서 병원에 다녀왔어요"), [])["topics"][0]

        self.assertEqual("건강", topic["topicName"])
        self.assertEqual("건강·안전", topic["catalogInterestName"])

    def test_short_direct_alias_is_allowed_but_short_semantic_is_not(self) -> None:
        direct = self.pipeline(
            [candidate("DINOSAURS", alias="공룡", semantic_similarity=None)]
        ).analyze_event(event("공룡"), [])["topics"][0]
        semantic = self.pipeline(
            [candidate("FRIENDS", semantic_similarity=0.90)]
        ).analyze_event(event("예쁘"), [])["topics"][0]

        self.assertTrue(direct["realtimePromptEligible"])
        self.assertFalse(semantic["realtimePromptEligible"])
        self.assertEqual("SHORT_SEMANTIC_ONLY", semantic["realtimeEligibilityReason"])

    def test_semantic_ranking_evidence_is_preserved(self) -> None:
        topic = self.pipeline([candidate("DINOSAURS")]).analyze_event(
            event(),
            [],
        )["topics"][0]

        self.assertEqual(0.9, topic["evidence"]["top1Similarity"])
        self.assertAlmostEqual(0.88, topic["evidence"]["top2Similarity"])
        self.assertEqual(0.02, topic["evidence"]["top1Top2Margin"])


if __name__ == "__main__":
    unittest.main()
