from __future__ import annotations

import json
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
        self.assertEqual("1.1.0", result.version)
        self.assertEqual(3, len(result.questions))
        self.assertEqual("nature_observe", result.questions[0].template_id)
        self.assertTrue(all("공룡" in question.text for question in result.questions))
        self.assertTrue(result.safety["passed"])

    def test_related_active_interest_is_not_used_for_comparison(self) -> None:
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

        self.assertEqual("nature_observe", result.questions[0].template_id)
        self.assertTrue(
            all("야생동물" not in question.text for question in result.questions)
        )
        self.assertTrue(
            all(question.purpose != "COMPARE" for question in result.questions)
        )
        self.assertEqual(
            "RELATED_TO_ACTIVE",
            result.evidence["relationToActive"],
        )

    def test_recent_question_is_not_generated_again(self) -> None:
        recent = "공룡에 대해 자세히 살펴보고 싶은 게 있어?"

        result = self.service.generate(self.request(recent_questions=[recent]))

        texts = [question.text for question in result.questions]
        self.assertNotIn(recent, texts)
        self.assertEqual("common_first_thought", result.questions[0].template_id)

    def test_korean_particles_match_topic_final_consonant(self) -> None:
        cases = (
            ("놀이공원", "을", "를", "놀이공원을"),
            ("사자", "을", "를", "사자를"),
            ("놀이공원", "이", "가", "놀이공원이"),
            ("사자", "이", "가", "사자가"),
            ("놀이공원", "과", "와", "놀이공원과"),
            ("사자", "과", "와", "사자와"),
        )

        for topic, consonant, vowel, expected in cases:
            with self.subTest(topic=topic, consonant=consonant, vowel=vowel):
                self.assertEqual(
                    expected,
                    self.service._with_josa(topic, consonant, vowel),
                )

    def test_safe_common_pool_supports_another_question_flow(self) -> None:
        self.assertGreaterEqual(len(self.service._common), 5)

        first = self.service.generate(self.request(category_code=None, count=3))
        second = self.service.generate(
            self.request(
                category_code=None,
                recent_questions=[question.text for question in first.questions],
                count=2,
            )
        )

        first_texts = {question.text for question in first.questions}
        second_texts = {question.text for question in second.questions}
        self.assertEqual(3, len(first_texts))
        self.assertEqual(2, len(second_texts))
        self.assertTrue(first_texts.isdisjoint(second_texts))

    def test_catalog_excludes_unsafe_topic_assumptions(self) -> None:
        self.assertNotIn("RELATED_TO_ACTIVE", self.service._relations)
        templates = [
            *self.service._common,
            *(
                template
                for group in self.service._relations.values()
                for template in group
            ),
            *(
                template
                for group in self.service._categories.values()
                for template in group
            ),
        ]
        unsafe_fragments = (
            "닮았다고",
            "중 오늘은",
            "으로 이야기를",
            "냄새나 맛",
            "가게 된다면",
            "새로운 기능을 하나",
            "하나를 고를 수 있다면",
            "때문에 기분이",
        )

        for template in templates:
            with self.subTest(template_id=template["id"]):
                self.assertTrue(
                    all(
                        fragment not in template["text"]
                        for fragment in unsafe_fragments
                    )
                )

    def test_generates_three_questions_for_every_catalog_interest(self) -> None:
        catalog_path = INTEREST_DIR / "interest_catalog_v1.json"
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))

        for interest in catalog["interests"]:
            with self.subTest(
                category=interest["category"],
                topic=interest["name"],
            ):
                result = self.service.generate(
                    self.request(
                        topic_key=interest["key"],
                        topic_name=interest["name"],
                        category_code=interest["category"],
                    )
                )

                self.assertEqual(3, len(result.questions))
                self.assertTrue(
                    all(
                        interest["name"] in question.text
                        for question in result.questions
                    )
                )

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
        first = self.service.generate(self.request(category_code=None))
        second = self.service.generate(
            self.request(
                category_code=None,
                recent_questions=[question.text for question in first.questions],
                count=2,
            )
        )
        all_generated = [*first.questions, *second.questions]

        with self.assertRaises(QuestionPoolExhaustedError):
            self.service.generate(
                self.request(
                    category_code=None,
                    recent_questions=[question.text for question in all_generated],
                    count=2,
                )
            )


if __name__ == "__main__":
    unittest.main()
