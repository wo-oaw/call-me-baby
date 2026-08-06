from __future__ import annotations

import sys
from pathlib import Path

import pytest


INTEREST_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(INTEREST_DIR))

from speech_quality import assess_topic_speech  # noqa: E402


@pytest.mark.parametrize(
    "text",
    ["아아아아아아", "ㅋㅋㅋㅋㅋㅋ", "어ㅓ어ㅓ어ㅓ", "아아아아아아ㅓ"],
)
def test_repeated_noise_is_rejected(text: str) -> None:
    result = assess_topic_speech(text)

    assert result.accepted is False
    assert result.repetition_ratio >= 0.80
    assert result.reason != "ACCEPTED"


@pytest.mark.parametrize(
    "text",
    ["아아 공룡 그렸어", "진짜 진짜 재미있어", "공룡 공룡 공룡", "공룡"],
)
def test_meaningful_or_short_speech_is_preserved(text: str) -> None:
    assert assess_topic_speech(text).accepted is True


@pytest.mark.parametrize("text", ["아", "아아", "끝끝", "떡떡떡"])
def test_too_short_or_repeated_noise_is_rejected(text: str) -> None:
    assert assess_topic_speech(text).accepted is False
