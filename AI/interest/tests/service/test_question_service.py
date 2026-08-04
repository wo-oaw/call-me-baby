from __future__ import annotations

import sys
import unittest
from pathlib import Path


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from question_service import (  # noqa: E402
    QuestionMode,
    QuestionPoolExhaustedError,
    QuestionRequest,
    TemplateQuestionService,
)


class TemplateQuestionServiceTest(unittest.TestCase):
    def setUp(self) -> None:
        self.service = TemplateQuestionService()

    @staticmethod
    def request(**overrides: object) -> QuestionRequest:
        values = {
            "topic_key": "DINOSAURS",
            "topic_name": "공룡",
            "category_code": "NATURE_SCIENCE",
            "evidence_utterance": "나는 티라노사우루스가 제일 좋아",
            "relation_to_active": "NEW_UNRELATED",
            "recent_questions": (),
            "count": 3,
        }
        values.update(overrides)
        return QuestionRequest(**values)

    def test_generates_three_deterministic_template_questions(self) -> None:
        result = self.service.generate(self.request())

        self.assertEqual(QuestionMode.TEMPLATE_ONLY, result.mode)
        self.assertEqual("TEMPLATE", result.generator)
        self.assertEqual("1.0.0", result.version)
        self.assertEqual(3, len(result.questions))
        self.assertEqual("nature_observe", result.questions[0].template_id)
        self.assertTrue(all("공룡" in question.text for question in result.questions))
        self.assertTrue(result.safety["passed"])

    def test_related_active_interest_question_is_selected_first(self) -> None:
        result = self.service.generate(
            self.request(
                relation_to_active="RELATED_TO_ACTIVE",
                related_active_interest={
                    "interestId": 11,
                    "interestKey": "WILD_ANIMALS",
                    "name": "야생동물",
                    "similarity": 0.9,
                },
            )
        )

        self.assertEqual("related_compare", result.questions[0].template_id)
        self.assertIn("야생동물", result.questions[0].text)
        self.assertEqual(
            "RELATED_TO_ACTIVE",
            result.evidence["relationToActive"],
        )

    def test_recent_question_is_not_generated_again(self) -> None:
        recent = "공룡을 가까이에서 볼 수 있다면 무엇부터 살펴보고 싶어?"

        result = self.service.generate(self.request(recent_questions=[recent]))

        texts = [question.text for question in result.questions]
        self.assertNotIn(recent, texts)
        self.assertEqual("common_curiosity", result.questions[0].template_id)

    def test_korean_object_particle_matches_topic_final_consonant(self) -> None:
        result = self.service.generate(self.request(topic_name="사자"))

        self.assertIn("사자를 가까이에서", result.questions[0].text)

    def test_evidence_is_preserved_but_not_inserted_into_template(self) -> None:
        evidence = "엄마가 말한 문장을 그대로 질문에 넣지 마"

        result = self.service.generate(self.request(evidence_utterance=evidence))

        self.assertEqual(evidence, result.evidence["utterance"])
        self.assertFalse(result.evidence["usedForGeneration"])
        self.assertTrue(all(evidence not in item.text for item in result.questions))

    def test_rejects_unsafe_topic_and_invalid_count(self) -> None:
        with self.assertRaises(ValueError):
            self.service.generate(self.request(topic_name="친구 전화번호"))
        with self.assertRaises(ValueError):
            self.service.generate(self.request(count=1))

    def test_raises_when_all_available_questions_were_recently_used(self) -> None:
        first = self.service.generate(self.request())
        second = self.service.generate(
            self.request(
                recent_questions=[question.text for question in first.questions],
                count=2,
            )
        )
        all_generated = [*first.questions, *second.questions]

        with self.assertRaises(QuestionPoolExhaustedError):
            self.service.generate(
                self.request(
                    recent_questions=[question.text for question in all_generated]
                    + [
                        "공룡으로 이야기를 만든다면 어떻게 시작하고 싶어?",
                        "공룡에서 하나를 고를 수 있다면 뭘 고르고 싶어?",
                    ],
                    count=2,
                )
            )


if __name__ == "__main__":
    unittest.main()
