"""그림일기 입력에 사용할 CHILD 발화 품질 판정."""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from dataclasses import dataclass
from typing import Sequence

from .models import TranscriptUtterance


SHORT_CHILD_UTTERANCE_COUNT = 1
SHORT_CHILD_CHARACTER_COUNT = 20

_REPEATED_UNIT = re.compile(r"^(.{1,2})\1{2,}$", re.DOTALL)
_REPETITION_NOISE_CHARACTERS = frozenset(
    "어아으음응엉흠하호ㅋㅎㅠㅜㅓㅡ"
)


def _compact_for_repetition(text: str) -> str:
    """반복 판정에서 공백과 문장부호를 제외한다."""
    normalized = unicodedata.normalize("NFC", text).casefold()
    return "".join(
        character
        for character in normalized
        if unicodedata.category(character)[0] in {"L", "N"}
    )


def is_repeated_noise_utterance(text: str) -> bool:
    """전체 발화가 같은 문자나 짧은 노이즈 패턴의 반복인지 판정한다."""
    compact = _compact_for_repetition(text)
    if len(compact) < 3:
        return False

    # 한 글자만 세 번 이상 반복되면 의미 있는 문장으로 사용하지 않는다.
    if len(set(compact)) == 1:
        return True

    repeated = _REPEATED_UNIT.fullmatch(compact)
    if repeated is not None:
        unit = repeated.group(1)
        if len(unit) == 1 or set(unit) <= _REPETITION_NOISE_CHARACTERS:
            return True

    # STT가 "어"와 단독 중성 "ㅓ"를 섞어 반환한 경우처럼 거의 같은
    # 노이즈 문자로 구성된 발화도 제외한다. 의미 있는 다른 글자가 하나라도
    # 섞이면 이 조건을 통과하지 않으므로 발화 전체를 보존한다.
    if set(compact) <= _REPETITION_NOISE_CHARACTERS:
        dominant_count = Counter(compact).most_common(1)[0][1]
        return dominant_count / len(compact) >= 0.80

    return False


@dataclass(frozen=True)
class DiarySpeechSelection:
    """반복 노이즈를 제외한 그림일기 입력 발화와 분량 지표."""

    transcript: tuple[TranscriptUtterance, ...]
    child_utterance_count: int
    child_character_count: int
    removed_child_utterance_count: int

    @property
    def has_child_speech(self) -> bool:
        return self.child_utterance_count > 0

    @property
    def is_short(self) -> bool:
        return (
            self.child_utterance_count <= SHORT_CHILD_UTTERANCE_COUNT
            or self.child_character_count < SHORT_CHILD_CHARACTER_COUNT
        )


def select_diary_speech(
    transcript: Sequence[TranscriptUtterance],
) -> DiarySpeechSelection:
    """반복 노이즈 CHILD 발화만 제외하고 기존 발화 번호와 순서를 보존한다."""
    selected: list[TranscriptUtterance] = []
    child_texts: list[str] = []
    removed_child_count = 0

    for utterance in transcript:
        if (
            utterance.speaker == "CHILD"
            and is_repeated_noise_utterance(utterance.text)
        ):
            removed_child_count += 1
            continue
        selected.append(utterance)
        if utterance.speaker == "CHILD":
            child_texts.append(utterance.text)

    return DiarySpeechSelection(
        transcript=tuple(selected),
        child_utterance_count=len(child_texts),
        child_character_count=sum(
            len(_compact_for_repetition(text)) for text in child_texts
        ),
        removed_child_utterance_count=removed_child_count,
    )
