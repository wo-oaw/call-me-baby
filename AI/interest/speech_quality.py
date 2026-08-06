"""실시간 토픽 입력용 STT 반복 노이즈 판정."""

from __future__ import annotations

import unicodedata
from collections import Counter
from dataclasses import dataclass


_NOISE_CHARACTERS = frozenset("어아으음응엉흠하호ㅋㅎㅠㅜㅓㅡ")


def _compact(text: str) -> str:
    normalized = unicodedata.normalize("NFC", text).casefold()
    return "".join(character for character in normalized if character.isalnum())


def _periodic_ratio(text: str, unit_length: int) -> float:
    if not text:
        return 0.0
    return sum(
        character == text[index % unit_length]
        for index, character in enumerate(text)
    ) / len(text)


@dataclass(frozen=True)
class SpeechQuality:
    accepted: bool
    text_length: int
    compact_length: int
    repetition_ratio: float
    reason: str

    def as_dict(self) -> dict[str, object]:
        return {
            "accepted": self.accepted,
            "textLength": self.text_length,
            "compactLength": self.compact_length,
            "repetitionRatio": round(self.repetition_ratio, 4),
            "reason": self.reason,
        }


def assess_topic_speech(text: str) -> SpeechQuality:
    compact = _compact(text)
    if not compact:
        return SpeechQuality(False, len(text), 0, 0.0, "NO_TOPIC_TEXT")
    if len(compact) == 1:
        return SpeechQuality(False, len(text), 1, 0.0, "TOO_SHORT_FOR_TOPIC")

    frequencies = Counter(compact)
    dominant_ratio = frequencies.most_common(1)[0][1] / len(compact)
    if len(frequencies) == 1:
        return SpeechQuality(
            False,
            len(text),
            len(compact),
            dominant_ratio,
            "REPEATED_SINGLE_CHARACTER",
        )

    if len(compact) < 6:
        return SpeechQuality(True, len(text), len(compact), 0.0, "ACCEPTED")

    noise_only = set(compact) <= _NOISE_CHARACTERS
    if noise_only and dominant_ratio >= 0.80:
        return SpeechQuality(
            False,
            len(text),
            len(compact),
            dominant_ratio,
            "DOMINANT_NOISE_CHARACTERS",
        )

    short_pattern_ratio = _periodic_ratio(compact, 2)
    if noise_only and len(compact) >= 6 and short_pattern_ratio >= 0.85:
        return SpeechQuality(
            False,
            len(text),
            len(compact),
            short_pattern_ratio,
            "REPEATED_SHORT_NOISE_PATTERN",
        )
    return SpeechQuality(True, len(text), len(compact), 0.0, "ACCEPTED")
