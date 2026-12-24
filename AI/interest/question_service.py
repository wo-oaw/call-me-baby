"""토픽을 이어 갈 짧은 질문을 생성한다."""

from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Any, Mapping, Protocol, Sequence


class QuestionMode(str, Enum):
    """질문 생성기의 운영 모드."""

    TEMPLATE_ONLY = "TEMPLATE_ONLY"
    TEMPLATE_PRIMARY_LLM_SHADOW = "TEMPLATE_PRIMARY_LLM_SHADOW"
    LLM_PRIMARY_TEMPLATE_FALLBACK = "LLM_PRIMARY_TEMPLATE_FALLBACK"


@dataclass(frozen=True)
class QuestionRequest:
    """질문 생성에 필요한 토픽과 대화 문맥."""

    topic_key: str
    topic_name: str
    evidence_utterance: str
    relation_to_active: str
    category_code: str | None = None
    related_active_interest: Mapping[str, Any] | None = None
    recent_questions: Sequence[str] = ()
    count: int = 3


@dataclass(frozen=True)
class GeneratedQuestion:
    """노출 가능한 질문 한 건."""

    template_id: str
    purpose: str
    text: str

    def to_dict(self) -> dict[str, str]:
        return {
            "templateId": self.template_id,
            "purpose": self.purpose,
            "text": self.text,
        }


@dataclass(frozen=True)
class QuestionResult:
    """생성 방식과 검증 근거를 포함한 결과."""

    mode: QuestionMode
    generator: str
    version: str
    questions: tuple[GeneratedQuestion, ...]
    evidence: Mapping[str, Any]
    safety: Mapping[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode.value,
            "generator": self.generator,
            "version": self.version,
            "questions": [question.to_dict() for question in self.questions],
            "evidence": dict(self.evidence),
            "safety": dict(self.safety),
        }


class QuestionService(Protocol):
    """템플릿과 LLM 구현이 공유하는 계약."""

    def generate(self, request: QuestionRequest) -> QuestionResult: ...


class QuestionPoolExhaustedError(RuntimeError):
    """최근 질문을 제외하고 필요한 개수를 만들 수 없을 때 발생."""


class TemplateQuestionService:
    """버전이 고정된 질문 풀에서 결정론적으로 질문을 선택한다."""

    _SUPPORTED_RELATIONS = {
        "SAME_AS_ACTIVE",
        "RELATED_TO_ACTIVE",
        "NEW_UNRELATED",
        "UNRESOLVED",
    }
    _BANNED_PHRASES = (
        "집 주소",
        "전화번호",
        "비밀번호",
        "학교 이름",
        "유치원 이름",
        "어린이집 이름",
        "주민등록번호",
    )
    _MAX_TOPIC_LENGTH = 60
    _MAX_EVIDENCE_LENGTH = 2000
    _MAX_QUESTION_LENGTH = 100
    _MIN_COMMON_TEMPLATES = 5

    def __init__(self, template_path: str | Path | None = None) -> None:
        path = Path(template_path) if template_path else Path(__file__).with_name(
            "question_templates_v1.json"
        )
        with path.open(encoding="utf-8") as file:
            catalog = json.load(file)
        self._version = self._required_text(catalog.get("version"), "version")
        self._common = self._templates(catalog.get("common"), "common")
        if len(self._common) < self._MIN_COMMON_TEMPLATES:
            raise ValueError(
                f"common must contain at least {self._MIN_COMMON_TEMPLATES} templates"
            )
        self._relations = self._template_groups(
            catalog.get("relations", {}),
            "relations",
        )
        self._categories = self._template_groups(
            catalog.get("categories", {}),
            "categories",
        )

    @staticmethod
    def _required_text(value: Any, field: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field} must be non-empty")
        return value.strip()

    @classmethod
    def _templates(cls, value: Any, field: str) -> tuple[dict[str, str], ...]:
        if not isinstance(value, list) or not value:
            raise ValueError(f"{field} must be a non-empty list")
        templates: list[dict[str, str]] = []
        for index, item in enumerate(value):
            if not isinstance(item, Mapping):
                raise ValueError(f"{field}[{index}] must be an object")
            templates.append(
                {
                    "id": cls._required_text(item.get("id"), f"{field}[{index}].id"),
                    "purpose": cls._required_text(
                        item.get("purpose"),
                        f"{field}[{index}].purpose",
                    ),
                    "text": cls._required_text(
                        item.get("text"),
                        f"{field}[{index}].text",
                    ),
                }
            )
        return tuple(templates)

    @classmethod
    def _template_groups(
        cls,
        value: Any,
        field: str,
    ) -> dict[str, tuple[dict[str, str], ...]]:
        if not isinstance(value, Mapping):
            raise ValueError(f"{field} must be an object")
        return {
            cls._required_text(key, f"{field} key"): cls._templates(
                templates,
                f"{field}.{key}",
            )
            for key, templates in value.items()
        }

    @staticmethod
    def _normalize_question(text: str) -> str:
        normalized = unicodedata.normalize("NFKC", text).casefold()
        return re.sub(r"[\W_]+", "", normalized, flags=re.UNICODE)

    @staticmethod
    def _contains_control_character(text: str) -> bool:
        return any(unicodedata.category(character) == "Cc" for character in text)

    @staticmethod
    def _with_josa(text: str, consonant: str, vowel: str) -> str:
        """한글 받침 여부에 맞춰 조사를 붙인다."""
        last = text[-1]
        code = ord(last)
        if 0xAC00 <= code <= 0xD7A3:
            has_final = (code - 0xAC00) % 28 != 0
            return f"{text}{consonant if has_final else vowel}"
        return f"{text}{vowel}"

    @classmethod
    def _validate_request(cls, request: QuestionRequest) -> tuple[str, str]:
        topic_name = cls._required_text(request.topic_name, "topic_name")
        evidence = cls._required_text(
            request.evidence_utterance,
            "evidence_utterance",
        )
        cls._required_text(request.topic_key, "topic_key")
        if len(topic_name) > cls._MAX_TOPIC_LENGTH:
            raise ValueError("topic_name is too long")
        if len(evidence) > cls._MAX_EVIDENCE_LENGTH:
            raise ValueError("evidence_utterance is too long")
        if request.relation_to_active not in cls._SUPPORTED_RELATIONS:
            raise ValueError("relation_to_active is unknown")
        if not isinstance(request.count, int) or not 2 <= request.count <= 3:
            raise ValueError("count must be between 2 and 3")
        if cls._contains_control_character(topic_name):
            raise ValueError("topic_name contains a control character")
        if any(phrase in topic_name for phrase in cls._BANNED_PHRASES):
            raise ValueError("topic_name contains a banned phrase")
        return topic_name, evidence

    @classmethod
    def _validate_question(cls, text: str) -> None:
        if not text or len(text) > cls._MAX_QUESTION_LENGTH:
            raise ValueError("generated question has an invalid length")
        if cls._contains_control_character(text):
            raise ValueError("generated question contains a control character")
        if any(phrase in text for phrase in cls._BANNED_PHRASES):
            raise ValueError("generated question contains a banned phrase")

    @staticmethod
    def _related_interest_name(request: QuestionRequest) -> str | None:
        related = request.related_active_interest
        if not isinstance(related, Mapping):
            return None
        name = related.get("name")
        if not isinstance(name, str) or not name.strip():
            return None
        return name.strip()

    @classmethod
    def _validate_related_interest(cls, name: str | None) -> None:
        if name is None:
            return
        if len(name) > cls._MAX_TOPIC_LENGTH:
            raise ValueError("related active interest name is too long")
        if cls._contains_control_character(name):
            raise ValueError("related active interest name contains a control character")
        if any(phrase in name for phrase in cls._BANNED_PHRASES):
            raise ValueError("related active interest name contains a banned phrase")

    def _candidate_templates(
        self,
        request: QuestionRequest,
    ) -> tuple[dict[str, str], ...]:
        candidates: list[dict[str, str]] = []
        # RELATED_TO_ACTIVE is inferred from E5 similarity alone. It does not prove
        # that the two topics are comparable, so it must never select a relation
        # template that mentions the existing interest.
        if request.relation_to_active != "RELATED_TO_ACTIVE":
            candidates.extend(self._relations.get(request.relation_to_active, ()))
        if request.category_code:
            candidates.extend(self._categories.get(request.category_code, ()))
        candidates.extend(self._common)
        return tuple(candidates)

    def generate(self, request: QuestionRequest) -> QuestionResult:
        """관계·카테고리·공통 순서로 중복 없는 질문을 선택한다."""
        topic_name, evidence = self._validate_request(request)
        related_name = self._related_interest_name(request) or ""
        self._validate_related_interest(related_name or None)
        recent = {
            self._normalize_question(question)
            for question in request.recent_questions
            if isinstance(question, str) and question.strip()
        }
        selected: list[GeneratedQuestion] = []
        selected_texts: set[str] = set()

        for template in self._candidate_templates(request):
            text = template["text"].format(
                topic=topic_name,
                relatedInterest=related_name,
                topicObject=self._with_josa(topic_name, "을", "를"),
                topicSubject=self._with_josa(topic_name, "이", "가"),
                topicTheme=self._with_josa(topic_name, "은", "는"),
                relatedWith=(
                    self._with_josa(related_name, "과", "와")
                    if related_name
                    else ""
                ),
            )
            self._validate_question(text)
            normalized = self._normalize_question(text)
            if normalized in recent or normalized in selected_texts:
                continue
            selected.append(
                GeneratedQuestion(
                    template_id=template["id"],
                    purpose=template["purpose"],
                    text=text,
                )
            )
            selected_texts.add(normalized)
            if len(selected) == request.count:
                break

        if len(selected) < request.count:
            raise QuestionPoolExhaustedError(
                "not enough unused questions remain in the template pool"
            )

        return QuestionResult(
            mode=QuestionMode.TEMPLATE_ONLY,
            generator="TEMPLATE",
            version=self._version,
            questions=tuple(selected),
            evidence={
                "utterance": evidence,
                "usedForGeneration": False,
                "relationToActive": request.relation_to_active,
                "relatedActiveInterest": (
                    dict(request.related_active_interest)
                    if isinstance(request.related_active_interest, Mapping)
                    else None
                ),
            },
            safety={
                "passed": True,
                "checks": ["LENGTH", "CONTROL_CHARACTER", "BANNED_PHRASE"],
            },
        )
