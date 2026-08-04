"""그림일기 모델 테스트."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from AI.diary.models import (
    DiaryGenerationRequest,
    MAX_BODY_CELLS,
    MAX_BODY_CHARACTERS,
    ModelDiaryOutput,
)


def test_accepts_378_character_body() -> None:
    """378자 본문 허용 검증."""
    output = ModelDiaryOutput(body="가" * MAX_BODY_CELLS)
    assert len(output.body) == MAX_BODY_CHARACTERS == 378


def test_rejects_body_over_grid_capacity() -> None:
    """379자 본문 거절 검증."""
    with pytest.raises(ValidationError):
        ModelDiaryOutput(body="가" * (MAX_BODY_CELLS + 1))


def test_rejects_removed_title_field() -> None:
    """제목 필드 거절 검증."""
    with pytest.raises(ValidationError):
        ModelDiaryOutput(title="제목", body="오늘 이야기")


def test_rejects_duplicate_utterance_indexes(request_payload: dict) -> None:
    """중복 발화 번호 거절 검증."""
    request_payload["transcript"][1]["utteranceIndex"] = 0
    with pytest.raises(ValidationError, match="utteranceIndex values must be unique"):
        DiaryGenerationRequest.model_validate(request_payload)


def test_rejects_topic_that_was_not_selected(request_payload: dict) -> None:
    """미채택 토픽 거절 검증."""
    request_payload["selectedTopics"][0]["decision"] = "SKIP"
    with pytest.raises(ValidationError):
        DiaryGenerationRequest.model_validate(request_payload)
