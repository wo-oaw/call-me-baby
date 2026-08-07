from __future__ import annotations

import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from topic_pipeline import TopicPipeline  # noqa: E402
from topic_session import (  # noqa: E402
    CONTINUE,
    NONE,
    SKIP,
    InMemoryTopicSessionManager,
)


class FakeClock:
    def __init__(self) -> None:
        self.current = datetime(2026, 7, 29, 12, 0, tzinfo=timezone.utc)

    def __call__(self) -> datetime:
        return self.current

    def advance(self, seconds: float) -> None:
        self.current += timedelta(seconds=seconds)


class StubTopicPipeline:
    def __init__(self) -> None:
        self.call_count = 0

    @staticmethod
    def validate_event(event: dict) -> None:
        TopicPipeline.validate_event(event)

    def analyze_event(self, event: dict, active_interests: list[dict]) -> dict:
        self.call_count += 1
        topic_key = event.get("testTopicKey", "DINOSAURS")
        topic_name = event.get("testTopicName", "공룡")
        preference = event.get("testPreference", "UNKNOWN")
        relation = event.get("testRelationToActive", "NEW_UNRELATED")
        related_active = event.get("testRelatedActiveInterest")
        match_types = event.get("testMatchTypes", ["STRONG_DIRECT"])
        similarity = event.get("testSemanticSimilarity", 0.9)
        eligible = event.get(
            "testRealtimePromptEligible",
            preference != "NEGATIVE",
        )
        reason = event.get(
            "testEligibilityReason",
            "DIRECT_MATCH" if eligible else "EXPLICIT_NEGATIVE",
        )
        return {
            "schemaVersion": "1.0",
            "inputPolicy": "CHILD_FINAL_STT_ONLY",
            "eventId": event["eventId"],
            "callRoomId": event["callRoomId"],
            "childId": event["childId"],
            "utteranceIndex": event["utteranceIndex"],
            "analysisPolicy": {"purpose": "REALTIME_TOPIC_CANDIDATE"},
            "topics": [
                {
                    "topicKey": topic_key,
                    "topicName": topic_name,
                    "catalogInterestKey": topic_key,
                    "catalogInterestName": topic_name,
                    "categoryCode": "NATURE_SCIENCE",
                    "categoryName": "생명·자연·과학",
                    "relationToActive": relation,
                    "relatedActiveInterest": related_active,
                    "personalizationBoost": relation == "RELATED_TO_ACTIVE",
                    "matchTypes": match_types,
                    "preference": preference,
                    "realtimePromptEligible": eligible,
                    "realtimeEligibilityReason": reason,
                    "promptText": (
                        f"{topic_name} 이야기를 더 이어가 볼까요?"
                        if eligible
                        else None
                    ),
                    "evidence": {
                        "text": event["text"],
                        "semanticSimilarity": similarity,
                        "top1Similarity": similarity,
                        "top2Similarity": similarity - 0.02,
                        "top1Top2Margin": 0.02,
                        "matchedAliases": [topic_name],
                        "preferenceEvidence": [],
                    },
                }
            ],
        }


def event(
    event_id: str,
    utterance_index: int,
    *,
    preference: str = "UNKNOWN",
    topic_key: str = "DINOSAURS",
    topic_name: str = "공룡",
    relation_to_active: str = "NEW_UNRELATED",
    related_active_interest: dict | None = None,
) -> dict:
    return {
        "schemaVersion": "1.0",
        "eventId": event_id,
        "callRoomId": 101,
        "childId": 7,
        "utteranceIndex": utterance_index,
        "speaker": "CHILD",
        "isFinal": True,
        "text": f"{topic_name} 이야기",
        "testPreference": preference,
        "testTopicKey": topic_key,
        "testTopicName": topic_name,
        "testRelationToActive": relation_to_active,
        "testRelatedActiveInterest": related_active_interest,
    }


class TopicSessionTest(unittest.TestCase):
    def setUp(self) -> None:
        self.clock = FakeClock()
        self.pipeline = StubTopicPipeline()
        self.manager = InMemoryTopicSessionManager(
            pipeline=self.pipeline,
            cooldown_seconds=60,
            clock=self.clock,
        )

    def process(self, value: dict) -> dict:
        return self.manager.process_event(value, [])

    @staticmethod
    def only_topic(result: dict) -> dict:
        return result["session"]["topics"][0]

    def test_duplicate_event_is_not_reanalyzed_or_accumulated(self) -> None:
        first = self.process(event("evt-001", 1))
        duplicate = self.process(event("evt-001", 1))

        self.assertFalse(first["duplicateEvent"])
        self.assertTrue(duplicate["duplicateEvent"])
        self.assertEqual(1, self.pipeline.call_count)
        self.assertEqual(1, duplicate["session"]["processedEventCount"])
        self.assertEqual(1, self.only_topic(duplicate)["utteranceCount"])
        duplicate_topic = duplicate["analysis"]["topics"][0]
        self.assertFalse(duplicate_topic["realtimePromptEligible"])
        self.assertEqual(
            "DUPLICATE_EVENT",
            duplicate_topic["realtimeEligibilityReason"],
        )

        conflicting = event("evt-001", 1)
        conflicting["text"] = "같은 ID의 다른 발화"
        with self.assertRaises(ValueError):
            self.process(conflicting)

    def test_topic_accumulates_distinct_utterances_and_preferences(self) -> None:
        self.process(event("evt-001", 1, preference="POSITIVE"))
        result = self.process(event("evt-002", 2, preference="UNKNOWN"))
        topic = self.only_topic(result)

        self.assertEqual(2, topic["utteranceCount"])
        self.assertEqual([1, 2], topic["evidenceUtteranceIndexes"])
        self.assertEqual(["evt-001", "evt-002"], topic["evidenceEventIds"])
        self.assertEqual(1, topic["childPreferenceCounts"]["POSITIVE"])
        self.assertEqual(1, topic["childPreferenceCounts"]["UNKNOWN"])

    def test_same_utterance_index_is_not_counted_twice(self) -> None:
        self.process(event("evt-001", 1, preference="POSITIVE"))
        result = self.process(event("evt-002", 1, preference="NEGATIVE"))
        topic = self.only_topic(result)

        self.assertEqual(1, topic["utteranceCount"])
        self.assertEqual(1, topic["childPreferenceCounts"]["POSITIVE"])
        self.assertEqual(0, topic["childPreferenceCounts"]["NEGATIVE"])
        self.assertEqual(["evt-001", "evt-002"], topic["evidenceEventIds"])

    def test_cooldown_starts_only_after_prompt_is_exposed(self) -> None:
        self.process(event("evt-001", 1))
        before_prompt = self.process(event("evt-002", 2))
        self.assertTrue(
            before_prompt["analysis"]["topics"][0]["realtimePromptEligible"]
        )

        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-002",
        )
        self.clock.advance(30)
        during = self.process(event("evt-003", 3))
        during_topic = during["analysis"]["topics"][0]

        self.assertFalse(during_topic["realtimePromptEligible"])
        self.assertEqual("TOPIC_COOLDOWN", during_topic["realtimeEligibilityReason"])
        self.assertEqual(30, during_topic["cooldown"]["remainingSeconds"])

        self.clock.advance(31)
        after = self.process(event("evt-004", 4))
        self.assertTrue(after["analysis"]["topics"][0]["realtimePromptEligible"])

    def test_medium_semantic_topic_is_accumulated_but_never_realtime(self) -> None:
        """0.60~0.79 의미 후보는 반복되어도 실시간 노출하지 않음"""
        first_event = event("evt-semantic-1", 1)
        first_event.update(
            {
                "testMatchTypes": ["SEMANTIC"],
                "testSemanticSimilarity": 0.65,
                "testRealtimePromptEligible": False,
                "testEligibilityReason": "SEMANTIC_DIAGNOSTIC_ONLY",
            }
        )
        second_event = event("evt-semantic-2", 2)
        second_event.update(first_event)
        second_event["eventId"] = "evt-semantic-2"
        second_event["utteranceIndex"] = 2

        first = self.process(first_event)["analysis"]["topics"][0]
        second = self.process(second_event)["analysis"]["topics"][0]

        self.assertFalse(first["realtimePromptEligible"])
        self.assertEqual(1, first["evidence"]["accumulatedUtteranceCount"])
        self.assertFalse(second["realtimePromptEligible"])
        self.assertEqual("SEMANTIC_DIAGNOSTIC_ONLY", second["realtimeEligibilityReason"])
        self.assertEqual(2, second["evidence"]["accumulatedUtteranceCount"])

    def test_continue_and_skip_are_stored_per_prompt(self) -> None:
        self.process(event("evt-001", 1))
        prompt = self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )
        self.assertEqual(NONE, prompt["prompt"]["decision"])
        self.assertEqual(1, self.only_topic(prompt)["realtimeDecisionCounts"][NONE])

        continued = self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )
        self.assertEqual(CONTINUE, continued["prompt"]["decision"])
        counts = self.only_topic(continued)["realtimeDecisionCounts"]
        self.assertEqual(1, counts[CONTINUE])
        self.assertEqual(0, counts[NONE])

        duplicate = self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )
        self.assertTrue(duplicate["duplicateDecision"])

        self.clock.advance(121)
        self.process(
            event(
                "evt-002",
                2,
                topic_key="MUSIC_INSTRUMENTS",
                topic_name="악기",
            )
        )
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-002",
            topic_key="MUSIC_INSTRUMENTS",
            source_event_id="evt-002",
        )
        skipped = self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-002",
            decision_id="decision-002",
            decision=SKIP,
        )
        music = next(
            topic
            for topic in skipped["session"]["topics"]
            if topic["topicKey"] == "MUSIC_INSTRUMENTS"
        )
        self.assertEqual(1, music["realtimeDecisionCounts"][SKIP])

    def test_prompt_and_decision_ids_are_idempotent(self) -> None:
        self.process(event("evt-001", 1))
        first = self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )
        duplicate = self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )

        self.assertFalse(first["duplicatePrompt"])
        self.assertTrue(duplicate["duplicatePrompt"])
        self.assertEqual(
            first["prompt"]["promptedAt"],
            duplicate["prompt"]["promptedAt"],
        )
        self.assertEqual(1, self.only_topic(duplicate)["promptCount"])

    def test_questions_are_generated_only_after_continue(self) -> None:
        self.process(event("evt-001", 1, preference="POSITIVE"))
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )

        with self.assertRaises(ValueError):
            self.manager.generate_questions(
                call_room_id=101,
                child_id=7,
                prompt_id="prompt-001",
                question_set_id="questions-001",
            )

        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )
        generated = self.manager.generate_questions(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            question_set_id="questions-001",
            count=2,
        )

        self.assertEqual("TEMPLATE_ONLY", generated["mode"])
        self.assertEqual("prompt-001", generated["promptId"])
        self.assertEqual(2, len(generated["questions"]))
        self.assertEqual("공룡 이야기", generated["evidence"]["utterance"])
        self.assertFalse(generated["duplicateQuestionSet"])
        self.assertEqual(
            ["questions-001:1", "questions-001:2"],
            [question["questionId"] for question in generated["questions"]],
        )

        duplicate = self.manager.generate_questions(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            question_set_id="questions-001",
            count=2,
        )
        self.assertTrue(duplicate["duplicateQuestionSet"])
        self.assertEqual(generated["questions"], duplicate["questions"])
        with self.assertRaises(ValueError):
            self.manager.generate_questions(
                call_room_id=101,
                child_id=7,
                prompt_id="prompt-001",
                question_set_id="questions-001",
                count=3,
            )

        next_questions = self.manager.generate_questions(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            question_set_id="questions-002",
            count=2,
        )
        self.assertNotEqual(
            [question["text"] for question in generated["questions"]],
            [question["text"] for question in next_questions["questions"]],
        )
        snapshot = self.manager.get_snapshot(101, 7)
        self.assertEqual(2, len(snapshot["questionSets"]))

    def test_post_call_candidate_combines_positive_repeat_and_continue(self) -> None:
        self.process(event("evt-001", 1, preference="POSITIVE"))
        self.process(event("evt-002", 2))
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-002",
        )
        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual("post-call-interest-v4", result["policyVersion"])
        self.assertEqual(1, result["candidateCount"])
        candidate = result["candidates"][0]
        self.assertEqual("DINOSAURS", candidate["topicKey"])
        self.assertEqual(1, candidate["rank"])
        self.assertEqual(2, candidate["utteranceCount"])
        self.assertEqual(
            [
                "DIRECT_MATCH",
                "HIGH_SEMANTIC_SIMILARITY",
                "PARENT_CONTINUE",
                "EXPLICIT_POSITIVE",
                "REPEATED_UTTERANCES",
            ],
            candidate["eligibleReasons"],
        )
        self.assertEqual(0.445, candidate["score"])
        self.assertEqual(["evt-001", "evt-002"], candidate["evidenceEventIds"])
        self.assertEqual("공룡 이야기", candidate["evidence"][0]["text"])

    def test_post_call_candidate_excludes_active_negative_and_skip_only(self) -> None:
        self.process(
            event(
                "evt-active",
                1,
                preference="POSITIVE",
                relation_to_active="SAME_AS_ACTIVE",
            )
        )
        self.process(
            event(
                "evt-negative",
                2,
                preference="NEGATIVE",
                topic_key="MUSIC_INSTRUMENTS",
                topic_name="악기",
            )
        )
        self.process(
            event(
                "evt-skip",
                3,
                topic_key="SPACE_ASTRONOMY",
                topic_name="우주",
            )
        )
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-skip",
            topic_key="SPACE_ASTRONOMY",
            source_event_id="evt-skip",
        )
        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-skip",
            decision_id="decision-skip",
            decision=SKIP,
        )

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(0, result["candidateCount"])
        self.assertEqual(
            {
                "EXPLICIT_NEGATIVE_ONLY": 1,
                "INSUFFICIENT_INTEREST_SIGNAL": 1,
                "SAME_AS_ACTIVE": 1,
            },
            result["exclusionReasonCounts"],
        )

    def test_post_call_repeat_can_survive_skip_with_lower_score(self) -> None:
        for event_id, utterance_index in (("evt-001", 1), ("evt-002", 2)):
            self.process(
                event(
                    event_id,
                    utterance_index,
                    topic_key="SPACE_ASTRONOMY",
                    topic_name="우주",
                    relation_to_active="RELATED_TO_ACTIVE",
                    related_active_interest={
                        "interestId": 11,
                        "interestKey": "DINOSAURS",
                        "name": "공룡",
                        "similarity": 0.86,
                    },
                )
            )
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="SPACE_ASTRONOMY",
            source_event_id="evt-002",
        )
        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=SKIP,
        )

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(1, result["candidateCount"])
        candidate = result["candidates"][0]
        self.assertEqual(
            [
                "DIRECT_MATCH",
                "HIGH_SEMANTIC_SIMILARITY",
                "REPEATED_UTTERANCES",
                "RELATED_TO_ACTIVE",
            ],
            candidate["eligibleReasons"],
        )
        self.assertEqual(0.345, candidate["score"])

    def test_post_call_parent_continue_is_sufficient_for_semantic_topic(self) -> None:
        semantic_event = event("evt-semantic", 1)
        semantic_event.update(
            {
                "testMatchTypes": ["SEMANTIC"],
                "testSemanticSimilarity": 0.85,
            }
        )
        self.process(semantic_event)
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-semantic",
            topic_key="DINOSAURS",
            source_event_id="evt-semantic",
        )
        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-semantic",
            decision_id="decision-semantic",
            decision=CONTINUE,
        )

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(1, result["candidateCount"])
        self.assertIn(
            "PARENT_CONTINUE",
            result["candidates"][0]["eligibleReasons"],
        )

    def test_post_call_semantic_only_repetition_is_excluded(self) -> None:
        for event_id, utterance_index in (("evt-semantic-1", 1), ("evt-semantic-2", 2)):
            semantic_event = event(event_id, utterance_index)
            semantic_event.update(
                {
                    "testMatchTypes": ["SEMANTIC"],
                    "testSemanticSimilarity": 0.85,
                }
            )
            self.process(semantic_event)

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(0, result["candidateCount"])
        self.assertEqual(
            {"SEMANTIC_ONLY_REPETITION": 1},
            result["exclusionReasonCounts"],
        )

    def test_post_call_legacy_direct_session_remains_eligible(self) -> None:
        legacy_event = event("evt-legacy-direct", 1, preference="POSITIVE")
        legacy_event["testMatchTypes"] = ["DIRECT"]
        self.process(legacy_event)

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(1, result["candidateCount"])
        self.assertTrue(result["candidates"][0]["directMatch"])

    def test_post_call_candidates_are_limited_to_top_three(self) -> None:
        for index, (topic_key, topic_name) in enumerate(
            (
                ("DINOSAURS", "공룡"),
                ("SPACE_ASTRONOMY", "우주"),
                ("MUSIC_INSTRUMENTS", "악기"),
                ("DRAWING", "그림"),
            ),
            start=1,
        ):
            self.process(
                event(
                    f"evt-{index}",
                    index,
                    preference="POSITIVE",
                    topic_key=topic_key,
                    topic_name=topic_name,
                )
            )

        result = self.manager.summarize_interest_candidates(101, 7)

        self.assertEqual(3, result["candidateCount"])
        self.assertEqual(1, result["exclusionReasonCounts"]["RANK_LIMIT"])
        self.assertEqual(
            [1, 2, 3],
            [item["rank"] for item in result["candidates"]],
        )

    def test_session_is_bound_to_child_and_can_be_deleted(self) -> None:
        self.process(event("evt-001", 1))
        wrong_child = event("evt-002", 2)
        wrong_child["childId"] = 8

        with self.assertRaises(ValueError):
            self.process(wrong_child)
        self.assertTrue(self.manager.delete_session(101, 7))
        self.assertFalse(self.manager.delete_session(101, 7))
        with self.assertRaises(ValueError):
            self.manager.get_snapshot(101, 7)

    def test_exported_state_restores_full_session_contract(self) -> None:
        original_event = event("evt-001", 1, preference="POSITIVE")
        self.process(original_event)
        self.manager.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )
        self.manager.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )
        state = self.manager.export_state(101, 7)

        restored = InMemoryTopicSessionManager(
            pipeline=self.pipeline,
            cooldown_seconds=60,
            clock=self.clock,
        )
        restored.restore_state(state)

        self.assertEqual(
            self.manager.get_snapshot(101, 7),
            restored.get_snapshot(101, 7),
        )
        duplicate = restored.process_event(original_event, [])
        self.assertTrue(duplicate["duplicateEvent"])


if __name__ == "__main__":
    unittest.main()
