from __future__ import annotations

import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from topic_api import create_app  # noqa: E402


API_KEY = "test-only-0000000000000000000000000"
AUTH_HEADERS = {"X-Internal-Api-Key": API_KEY}


class FakeTopicSessionService:
    def __init__(self) -> None:
        self.last_event: dict | None = None
        self.last_active_interests: list[dict] | None = None
        self.raise_value_error = False

    def process_event(self, event: dict, active_interests: list[dict]) -> dict:
        if self.raise_value_error:
            raise ValueError("duplicate payload")
        self.last_event = event
        self.last_active_interests = active_interests
        return {"duplicateEvent": False, "session": {"storage": "REDIS"}}

    def mark_prompted(self, **kwargs: object) -> dict:
        return {"duplicatePrompt": False, "received": kwargs}

    def record_decision(self, **kwargs: object) -> dict:
        return {"duplicateDecision": False, "received": kwargs}

    def generate_questions(self, **kwargs: object) -> dict:
        return {
            "mode": "TEMPLATE_ONLY",
            "questions": [{"text": "공룡에 대해 가장 궁금한 건 뭐야?"}],
            "received": kwargs,
        }

    def summarize_interest_candidates(
        self,
        call_room_id: int,
        child_id: int,
    ) -> dict:
        return {
            "callRoomId": call_room_id,
            "childId": child_id,
            "candidateCount": 1,
            "candidates": [
                {
                    "topicKey": "DINOSAURS",
                    "score": 0.9,
                    "evidence": [{"text": "로그에 남기지 않을 근거 발화"}],
                }
            ],
            "excludedTopics": [],
        }

    def get_snapshot(self, call_room_id: int, child_id: int) -> dict:
        return {"callRoomId": call_room_id, "childId": child_id}

    def delete_session(self, call_room_id: int, child_id: int) -> bool:
        return call_room_id == 101 and child_id == 7

    def health_check(self) -> bool:
        return True


def valid_event_body() -> dict:
    return {
        "event": {
            "schemaVersion": "1.0",
            "eventId": "evt-001",
            "callRoomId": 101,
            "childId": 7,
            "utteranceIndex": 1,
            "speaker": "CHILD",
            "isFinal": True,
            "text": "공룡이 좋아",
        },
        "activeInterests": [
            {
                "interestId": 11,
                "interestKey": "WILD_ANIMALS",
                "name": "야생동물",
            }
        ],
    }


class TopicApiTest(unittest.TestCase):
    def setUp(self) -> None:
        self.service = FakeTopicSessionService()
        self.client = TestClient(
            create_app(self.service, internal_api_key=API_KEY)
        )

    def test_internal_routes_require_api_key(self) -> None:
        response = self.client.post(
            "/internal/ai/topic-sessions/events",
            json=valid_event_body(),
        )

        self.assertEqual(401, response.status_code)
        self.assertFalse(response.json()["success"])

    def test_final_child_event_is_validated_forwarded_and_logged(self) -> None:
        body = valid_event_body()
        body["event"]["text"] = "개발 검증용 공룡 발화"
        with self.assertLogs(
            "uvicorn.error.callmebaby.interest",
            level="INFO",
        ) as captured:
            response = self.client.post(
                "/internal/ai/topic-sessions/events",
                headers=AUTH_HEADERS,
                json=body,
            )

        self.assertEqual(200, response.status_code)
        self.assertTrue(response.json()["success"])
        self.assertEqual("evt-001", self.service.last_event["eventId"])
        self.assertEqual(
            "WILD_ANIMALS",
            self.service.last_active_interests[0]["interestKey"],
        )
        logs = "\n".join(captured.output)
        self.assertIn("topic_event_processed", logs)
        self.assertNotIn("개발 검증용 공룡 발화", logs)
        self.assertIn('"analysisMs":', logs)
        self.assertTrue(response.headers["X-Request-Id"].startswith("ai-"))

    def test_raw_text_is_logged_only_when_diagnostic_flag_is_enabled(self) -> None:
        body = valid_event_body()
        body["event"]["text"] = "개발 진단 플래그 전용 발화"
        with TestClient(
            create_app(
                self.service,
                internal_api_key=API_KEY,
                diagnostic_raw_text_enabled=True,
            )
        ) as client:
            with self.assertLogs(
                "uvicorn.error.callmebaby.interest",
                level="INFO",
            ) as captured:
                response = client.post(
                    "/internal/ai/topic-sessions/events",
                    headers=AUTH_HEADERS,
                    json=body,
                )

        self.assertEqual(200, response.status_code)
        self.assertIn("개발 진단 플래그 전용 발화", "\n".join(captured.output))

    def test_parent_or_partial_stt_is_rejected_without_echoing_text(self) -> None:
        body = valid_event_body()
        body["event"]["speaker"] = "PARENT"
        body["event"]["text"] = "민감한 원문 발화"
        response = self.client.post(
            "/internal/ai/topic-sessions/events",
            headers=AUTH_HEADERS,
            json=body,
        )

        self.assertEqual(422, response.status_code)
        self.assertEqual("VALIDATION_ERROR", response.json()["error"]["code"])
        self.assertNotIn("민감한 원문 발화", response.text)

    def test_prompt_decision_get_and_delete_contracts(self) -> None:
        prompt = self.client.post(
            "/internal/ai/topic-sessions/101/prompts",
            headers=AUTH_HEADERS,
            json={
                "childId": 7,
                "promptId": "prompt-001",
                "topicKey": "DINOSAURS",
                "sourceEventId": "evt-001",
            },
        )
        decision = self.client.post(
            "/internal/ai/topic-sessions/101/decisions",
            headers=AUTH_HEADERS,
            json={
                "childId": 7,
                "promptId": "prompt-001",
                "decisionId": "decision-001",
                "decision": "CONTINUE",
            },
        )
        fetched = self.client.get(
            "/internal/ai/topic-sessions/101?childId=7",
            headers=AUTH_HEADERS,
        )
        deleted = self.client.delete(
            "/internal/ai/topic-sessions/101?childId=7",
            headers=AUTH_HEADERS,
        )

        self.assertEqual(200, prompt.status_code)
        self.assertEqual("CONTINUE", decision.json()["data"]["received"]["decision"])
        self.assertEqual(101, fetched.json()["data"]["callRoomId"])
        self.assertTrue(deleted.json()["data"]["deleted"])

    def test_question_generation_contract(self) -> None:
        response = self.client.post(
            "/internal/ai/topic-sessions/101/questions",
            headers=AUTH_HEADERS,
            json={
                "childId": 7,
                "promptId": "prompt-001",
                "questionSetId": "questions-001",
                "count": 2,
            },
        )

        self.assertEqual(200, response.status_code)
        data = response.json()["data"]
        self.assertEqual("TEMPLATE_ONLY", data["mode"])
        self.assertEqual(101, data["received"]["call_room_id"])
        self.assertEqual(2, data["received"]["count"])

    def test_question_count_is_limited_to_two_or_three(self) -> None:
        response = self.client.post(
            "/internal/ai/topic-sessions/101/questions",
            headers=AUTH_HEADERS,
            json={
                "childId": 7,
                "promptId": "prompt-001",
                "questionSetId": "questions-001",
                "count": 1,
            },
        )

        self.assertEqual(422, response.status_code)
        self.assertEqual("VALIDATION_ERROR", response.json()["error"]["code"])

    def test_post_call_interest_candidate_contract(self) -> None:
        with self.assertLogs(
            "uvicorn.error.callmebaby.interest",
            level="INFO",
        ) as captured:
            response = self.client.post(
                "/internal/ai/topic-sessions/101/interest-candidates",
                headers=AUTH_HEADERS,
                json={"childId": 7},
            )

        self.assertEqual(200, response.status_code)
        data = response.json()["data"]
        self.assertEqual(101, data["callRoomId"])
        self.assertEqual(7, data["childId"])
        self.assertEqual("DINOSAURS", data["candidates"][0]["topicKey"])
        self.assertNotIn(
            "로그에 남기지 않을 근거 발화",
            "\n".join(captured.output),
        )

    def test_domain_errors_use_common_error_envelope(self) -> None:
        self.service.raise_value_error = True
        response = self.client.post(
            "/internal/ai/topic-sessions/events",
            headers=AUTH_HEADERS,
            json=valid_event_body(),
        )

        self.assertEqual(400, response.status_code)
        self.assertEqual(
            "INVALID_TOPIC_SESSION_REQUEST",
            response.json()["error"]["code"],
        )

    def test_health_endpoints_do_not_require_internal_key(self) -> None:
        self.assertEqual(200, self.client.get("/health/live").status_code)
        self.assertEqual(200, self.client.get("/health/ready").status_code)


if __name__ == "__main__":
    unittest.main()
