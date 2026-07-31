from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

import fakeredis


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from redis_topic_session import RedisTopicSessionManager  # noqa: E402
from topic_pipeline import TopicPipeline  # noqa: E402
from topic_session import CONTINUE  # noqa: E402


class StubTopicPipeline:
    def __init__(self) -> None:
        self.call_count = 0

    @staticmethod
    def validate_event(event: dict) -> None:
        TopicPipeline.validate_event(event)

    def analyze_event(self, event: dict, active_interests: list[dict]) -> dict:
        del active_interests
        self.call_count += 1
        return {
            "schemaVersion": "1.0",
            "eventId": event["eventId"],
            "callRoomId": event["callRoomId"],
            "childId": event["childId"],
            "utteranceIndex": event["utteranceIndex"],
            "analysisPolicy": {"purpose": "REALTIME_TOPIC_CANDIDATE"},
            "topics": [
                {
                    "topicKey": "DINOSAURS",
                    "topicName": "공룡",
                    "catalogInterestName": "공룡",
                    "categoryCode": "NATURE_SCIENCE",
                    "relationToActive": "NEW_UNRELATED",
                    "relatedActiveInterest": None,
                    "matchTypes": ["DIRECT"],
                    "preference": "POSITIVE",
                    "realtimePromptEligible": True,
                    "realtimeEligibilityReason": "SUPPORTED_TOPIC",
                    "promptText": "공룡 이야기를 더 이어가 볼까요?",
                    "evidence": {
                        "text": event["text"],
                        "semanticSimilarity": 0.9,
                    },
                }
            ],
        }


def event() -> dict:
    return {
        "schemaVersion": "1.0",
        "eventId": "evt-001",
        "callRoomId": 101,
        "childId": 7,
        "utteranceIndex": 1,
        "speaker": "CHILD",
        "isFinal": True,
        "text": "공룡이 좋아",
    }


class RedisTopicSessionTest(unittest.TestCase):
    def setUp(self) -> None:
        self.redis = fakeredis.FakeRedis(decode_responses=True)
        self.pipeline = StubTopicPipeline()
        self.clock = lambda: datetime(2026, 7, 29, 12, 0, tzinfo=timezone.utc)

    def manager(self) -> RedisTopicSessionManager:
        return RedisTopicSessionManager(
            self.redis,
            self.pipeline,
            session_ttl_seconds=60,
            cooldown_seconds=120,
            clock=self.clock,
        )

    def test_state_survives_manager_recreation_and_keeps_ttl(self) -> None:
        first = self.manager()
        created = first.process_event(event(), [])
        self.assertEqual("REDIS", created["session"]["storage"])

        key = "ai:call:101:topic-session:v1"
        self.assertGreater(self.redis.ttl(key), 0)
        self.assertLessEqual(self.redis.ttl(key), 60)

        recreated = self.manager()
        snapshot = recreated.get_snapshot(101, 7)
        self.assertEqual(1, snapshot["processedEventCount"])
        self.assertEqual("REDIS", snapshot["storage"])

        duplicate = recreated.process_event(event(), [])
        self.assertTrue(duplicate["duplicateEvent"])
        self.assertEqual(1, self.pipeline.call_count)

    def test_prompt_and_decision_are_restored_from_redis(self) -> None:
        first = self.manager()
        first.process_event(event(), [])
        first.mark_prompted(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            topic_key="DINOSAURS",
            source_event_id="evt-001",
        )

        recreated = self.manager()
        decided = recreated.record_decision(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            decision_id="decision-001",
            decision=CONTINUE,
        )
        self.assertEqual(CONTINUE, decided["prompt"]["decision"])

        snapshot = self.manager().get_snapshot(101, 7)
        self.assertEqual(CONTINUE, snapshot["prompts"][0]["decision"])

        generated = self.manager().generate_questions(
            call_room_id=101,
            child_id=7,
            prompt_id="prompt-001",
            question_set_id="questions-001",
            count=2,
        )
        self.assertEqual("TEMPLATE_ONLY", generated["mode"])
        self.assertEqual(2, len(generated["questions"]))

        restored = self.manager().get_snapshot(101, 7)
        self.assertEqual(1, len(restored["questionSets"]))
        self.assertEqual("questions-001", restored["questionSets"][0]["questionSetId"])

        candidates = self.manager().summarize_interest_candidates(101, 7)
        self.assertEqual(1, candidates["candidateCount"])
        self.assertEqual("DINOSAURS", candidates["candidates"][0]["topicKey"])

    def test_delete_checks_child_and_removes_key(self) -> None:
        manager = self.manager()
        manager.process_event(event(), [])

        with self.assertRaises(ValueError):
            manager.delete_session(101, 8)
        self.assertTrue(manager.delete_session(101, 7))
        self.assertFalse(manager.delete_session(101, 7))

    def test_corrupted_redis_state_is_not_used(self) -> None:
        self.redis.set("ai:call:101:topic-session:v1", "not-json")

        with self.assertRaises(RuntimeError):
            self.manager().get_snapshot(101, 7)

    def test_health_check_uses_redis_ping(self) -> None:
        self.assertTrue(self.manager().health_check())


if __name__ == "__main__":
    unittest.main()
