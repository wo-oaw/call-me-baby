"""그림일기 생성 서비스 테스트."""

from __future__ import annotations

from collections import deque

from AI.diary.service import DiaryGenerationService


class StubProvider:
    """테스트 모델 제공자."""
    model_name = "stub-model"
    model_revision = "test-revision"
    redact_pii = False

    def __init__(self, responses: list[object]) -> None:
        """응답 목록 초기화."""
        self.responses = deque(responses)
        self.calls: list[list[dict[str, str]]] = []

    def generate(self, messages: list[dict[str, str]]) -> str:
        """고정 모델 응답 반환."""
        self.calls.append(messages)
        response = self.responses.popleft()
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
    assert result.character_count <= 500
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
    assert result.character_count <= 500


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
