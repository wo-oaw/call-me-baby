"""그림일기 CHILD 반복 발화 필터 테스트."""

from __future__ import annotations

import pytest

from AI.diary.models import TranscriptUtterance
from AI.diary.speech_quality import (
    is_repeated_noise_utterance,
    select_diary_speech,
)


@pytest.mark.parametrize(
    "text",
    [
        "어어어어어",
        "어어어어어ㅓ어",
        "하하하하",
        "고고고",
        "ㅋㅋㅋㅋ",
        "어ㅓ어ㅓ어ㅓ",
    ],
)
def test_detects_repeated_noise_utterance(text: str) -> None:
    assert is_repeated_noise_utterance(text) is True


@pytest.mark.parametrize(
    "text",
    [
        "진짜 진짜 재미있어",
        "어어어어 공룡 그렸어",
        "공룡 공룡 공룡",
        "공룡 좋아",
    ],
)
def test_preserves_utterance_with_meaningful_content(text: str) -> None:
    assert is_repeated_noise_utterance(text) is False


def test_selects_child_speech_without_renumbering_or_removing_parent() -> None:
    transcript = [
        TranscriptUtterance(utteranceIndex=4, speaker="PARENT", text="뭐가 재미있었어?"),
        TranscriptUtterance(utteranceIndex=7, speaker="CHILD", text="어어어어어"),
        TranscriptUtterance(utteranceIndex=9, speaker="CHILD", text="공룡을 그렸어"),
    ]

    result = select_diary_speech(transcript)

    assert [item.utterance_index for item in result.transcript] == [4, 9]
    assert result.child_utterance_count == 1
    assert result.removed_child_utterance_count == 1
    assert result.is_short is True
