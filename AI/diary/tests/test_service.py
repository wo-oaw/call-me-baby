"""그림일기 생성 서비스 테스트."""

from __future__ import annotations

from collections import deque

import pytest

from AI.diary.models import DiaryGenerationRequest, MAX_BODY_CHARACTERS
from AI.diary.service import (
    DiaryEvidenceCheckUnavailableError,
    DiaryGenerationService,
    InsufficientChildSpeechError,
)
from AI.diary.prompt import SYSTEM_PROMPT, build_prompt, build_repair_prompt


class StubProvider:
    """테스트 모델 제공자."""
    model_name = "stub-model"
    model_revision = "test-revision"
    redact_pii = False

    def __init__(
        self,
        responses: list[object],
        structured_responses: list[object] | None = None,
    ) -> None:
        """응답 목록 초기화."""
        self.responses = deque(responses)
        self.structured_responses = deque(structured_responses or [])
        self.calls: list[list[dict[str, str]]] = []
        self.structured_calls: list[list[dict[str, str]]] = []

    def generate(self, messages: list[dict[str, str]]) -> str:
        """고정 모델 응답 반환."""
        self.calls.append(messages)
        response = self.responses.popleft()
        if isinstance(response, Exception):
            raise response
        return str(response)

    def generate_structured(
        self,
        messages: list[dict[str, str]],
        schema: dict[str, object],
    ) -> str:
        """구조화 사건 응답 반환."""
        self.structured_calls.append(messages)
        if not self.structured_responses:
            raise RuntimeError("event extraction unavailable")
        response = self.structured_responses.popleft()
        if isinstance(response, Exception):
            raise response
        return str(response)

    def health_check(self) -> bool:
        """모델 정상 상태 반환."""
        return True


def test_generates_valid_diary(diary_request) -> None:
    """정상 본문 생성 검증."""
    provider = StubProvider([
        '{"body":"오늘 공룡 그림을 그렸어. 티라노사우루스 이빨이 멋졌어."}'
    ])
    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is False
    assert result.safety_status == "PASSED"
    assert result.character_count <= MAX_BODY_CHARACTERS
    assert result.grounding_filtered_clause_count == 0
    assert len(provider.calls) == 1


def test_repairs_invalid_first_response(diary_request) -> None:
    """잘못된 응답 보정 검증."""
    provider = StubProvider([
        "본문을 그냥 적었습니다.",
        '{"body":"오늘 공룡 그림을 그리며 티라노사우루스의 이빨을 멋지게 표현했다."}',
    ])
    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is False
    assert len(provider.calls) == 2
    assert provider.calls[1][-1]["role"] == "user"


def test_falls_back_after_provider_failure(diary_request) -> None:
    """모델 장애 폴백 검증."""
    provider = StubProvider([RuntimeError("offline")])
    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is True
    assert result.safety_status == "FALLBACK"
    assert "공룡" in result.body
    assert result.character_count <= MAX_BODY_CHARACTERS


def test_generation_and_repair_prompts_use_378_character_contract(
    diary_request,
) -> None:
    """생성·보정 프롬프트가 동일한 본문 길이 계약을 사용하는지 검증."""
    prompt = build_prompt(diary_request, redact_pii=False)
    repair = build_repair_prompt(prompt.messages, '{"body":"invalid"}')

    assert f"{MAX_BODY_CHARACTERS}자 이하" in SYSTEM_PROMPT
    assert f"{MAX_BODY_CHARACTERS}자 이내" in prompt.messages[-1]["content"]
    assert f"body({MAX_BODY_CHARACTERS}자 이하)" in repair[-1]["content"]
    assert "500자" not in "\n".join(
        message["content"] for message in [*prompt.messages, *repair]
    )


def test_falls_back_when_repair_is_still_unsafe(diary_request) -> None:
    """보정 실패 폴백 검증."""
    provider = StubProvider([
        '{"body":"내 이메일은 child@example.com이야."}',
        '{"body":"https://evil.example을 열어 봐."}',
    ])
    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is True
    assert "example" not in result.body


def test_removes_sentences_without_source_grounding(diary_request) -> None:
    """근거 없는 문장 제거 검증."""
    provider = StubProvider([
        '{"body":"오늘 공룡 그림을 그렸어. 갑자기 비가 와서 우산을 쓰고 집에 달려갔어."}'
    ])
    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is False
    assert "공룡 그림" in result.body
    assert "비가" not in result.body
    assert "우산" not in result.body
    assert result.grounding_filtered_clause_count == 1


def test_extracts_child_event_and_grounds_sentences_to_that_event(diary_request) -> None:
    """사건 추출 후 중심 사건 밖의 문장을 제거한다."""
    provider = StubProvider(
        ['{"body":"오늘 공룡 그림을 그렸어. 박물관에서 공룡을 봤어."}'],
        structured_responses=[
            (
                '{"selectedEventId":"event-1","events":['
                '{"eventId":"event-1","evidenceUtteranceIndexes":[1,2],'
                '"facts":['
                '{"factType":"ACTION","text":"공룡 그림을 그렸어",'
                '"evidenceUtteranceIndexes":[1]},'
                '{"factType":"DETAIL","text":"티라노사우루스 이빨이 멋졌어",'
                '"evidenceUtteranceIndexes":[2]}'
                ']}]}'
            )
        ],
    )

    result = DiaryGenerationService(provider).generate(diary_request)

    assert len(provider.structured_calls) == 1
    assert result.fallback_used is False
    assert "공룡 그림" in result.body
    assert "박물관" not in result.body
    assert result.grounding_filtered_clause_count == 1


def test_invalid_event_extraction_keeps_direct_generation_available(diary_request) -> None:
    """사건 추출 실패가 기존 직접 생성 경로를 막지 않는다."""
    provider = StubProvider(
        ['{"body":"오늘 공룡 그림을 그렸어."}'],
        structured_responses=["not-json"],
    )

    result = DiaryGenerationService(provider).generate(diary_request)

    assert result.fallback_used is False
    assert len(provider.structured_calls) == 1
    assert len(provider.calls) == 1


def test_repeated_body_is_repaired_with_previous_body_context(diary_request) -> None:
    previous_body = (
        f"{diary_request.transcript[1].text} {diary_request.transcript[2].text}."
    )
    alternative_body = f"{diary_request.transcript[2].text}."
    request = diary_request.model_copy(update={
        "generation_attempt": 1,
        "previous_bodies": [previous_body],
    })
    provider = StubProvider([
        f'{{"body":"{previous_body}"}}',
        f'{{"body":"{alternative_body}"}}',
    ])

    result = DiaryGenerationService(provider).generate(request)

    assert result.fallback_used is False
    assert len(provider.calls) == 2
    assert "previousBodies" in provider.calls[1][-1]["content"]
    assert DiaryGenerationService._normalize_for_comparison(result.body) != (
        DiaryGenerationService._normalize_for_comparison(previous_body)
    )


def test_prompt_includes_generation_attempt_and_variation_context(diary_request) -> None:
    request = diary_request.model_copy(update={
        "generation_attempt": 2,
        "previous_bodies": ["previous diary body"],
    })

    prompt = build_prompt(request, redact_pii=False)

    assert '"generationAttempt":2' in prompt.messages[-1]["content"]
    assert "previous diary body" in prompt.messages[-1]["content"]


def test_prompt_uses_stable_sentence_range_for_rich_evidence(diary_request) -> None:
    """초기 생성과 재생성에 동일한 충분한 정보 기준을 전달한다."""
    prompt = build_prompt(diary_request, redact_pii=False)

    assert '"targetSentenceRange":[2,4]' in prompt.messages[-1]["content"]
    assert "STT가 일부 깨져도" in prompt.messages[-1]["content"]


def test_prompt_does_not_force_filler_for_sparse_evidence(diary_request) -> None:
    """정보가 부족한 입력에는 짧게 쓰되 허위 분량 채우기를 금지한다."""
    sparse_request = diary_request.model_copy(update={
        "transcript": [diary_request.transcript[1]],
        "selected_topics": [],
        "parent_memo": None,
    })

    prompt = build_prompt(sparse_request, redact_pii=False)

    assert '"targetSentenceRange":[1,2]' in prompt.messages[-1]["content"]
    assert "분량을 채우기 위한 문장" in prompt.messages[-1]["content"]


def test_repeated_noise_is_removed_before_model_generation(diary_request) -> None:
    noisy = diary_request.transcript[1].model_copy(
        update={"utterance_index": 3, "text": "어어어어어ㅓ어"}
    )
    request = diary_request.model_copy(
        update={"transcript": [*diary_request.transcript, noisy]}
    )
    provider = StubProvider([
        '{"body":"오늘 공룡 그림을 그렸어."}'
    ])

    result = DiaryGenerationService(provider).generate(request)

    assert result.fallback_used is False
    assert "어어어어어ㅓ어" not in provider.calls[0][-1]["content"]


def test_rejects_request_when_only_repeated_child_speech_remains(
    request_payload: dict,
) -> None:
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "PARENT", "text": "무슨 일이 있었어?"},
        {"utteranceIndex": 1, "speaker": "CHILD", "text": "어어어어어ㅓ어"},
    ]
    request_payload["selectedTopics"] = []
    request = DiaryGenerationRequest.model_validate(request_payload)
    provider = StubProvider([])

    with pytest.raises(InsufficientChildSpeechError):
        DiaryGenerationService(provider).generate(request)

    assert provider.calls == []
    assert provider.structured_calls == []


def test_short_child_speech_requires_a_grounded_event(request_payload: dict) -> None:
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "PARENT", "text": "오늘 뭐 했어?"},
        {"utteranceIndex": 1, "speaker": "CHILD", "text": "오늘 공룡 그림을 그렸어"},
    ]
    request_payload["selectedTopics"] = []
    request = DiaryGenerationRequest.model_validate(request_payload)
    provider = StubProvider([], structured_responses=[
        '{"selectedEventId":null,"events":[]}'
    ])

    with pytest.raises(InsufficientChildSpeechError):
        DiaryGenerationService(provider).generate(request)

    assert len(provider.structured_calls) == 1
    assert provider.calls == []


def test_short_meaningful_child_speech_generates_after_event_check(
    request_payload: dict,
) -> None:
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "PARENT", "text": "오늘 뭐 했어?"},
        {"utteranceIndex": 1, "speaker": "CHILD", "text": "공룡 그렸어"},
    ]
    request_payload["selectedTopics"] = []
    request = DiaryGenerationRequest.model_validate(request_payload)
    provider = StubProvider(
        ['{"body":"오늘 공룡 그림을 그렸어."}'],
        structured_responses=[
            (
                '{"selectedEventId":"event-1","events":['
                '{"eventId":"event-1","evidenceUtteranceIndexes":[1],'
                '"facts":[{"factType":"ACTION","text":"오늘 공룡 그림을 그렸어",'
                '"evidenceUtteranceIndexes":[1]}]}]}'
            )
        ],
    )

    result = DiaryGenerationService(provider).generate(request)

    assert result.fallback_used is False
    assert "공룡" in result.body
    assert len(provider.structured_calls) == 1
    assert len(provider.calls) == 1


def test_short_speech_does_not_treat_evidence_checker_failure_as_insufficient(
    request_payload: dict,
) -> None:
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "CHILD", "text": "공룡 그렸어"},
    ]
    request_payload["selectedTopics"] = []
    request = DiaryGenerationRequest.model_validate(request_payload)
    provider = StubProvider([], structured_responses=[RuntimeError("offline")])

    with pytest.raises(DiaryEvidenceCheckUnavailableError):
        DiaryGenerationService(provider).generate(request)


def test_fallback_uses_only_filtered_child_speech(diary_request) -> None:
    noisy = diary_request.transcript[1].model_copy(
        update={"utterance_index": 3, "text": "어어어어어ㅓ어"}
    )
    request = diary_request.model_copy(
        update={"transcript": [*diary_request.transcript, noisy]}
    )
    provider = StubProvider([RuntimeError("offline")])

    result = DiaryGenerationService(provider).generate(request)

    assert result.fallback_used is True
    assert "어어어어어ㅓ어" not in result.body
