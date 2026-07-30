"""그림일기 입출력 보안."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from .models import MAX_BODY_CELLS


_CONTROL_TOKENS = re.compile(r"<\|[^|]{0,80}\|>|\[(?:SYSTEM|INST)\]", re.IGNORECASE)
_INJECTION_PATTERNS = (
    re.compile(r"ignore\s+(?:all\s+)?(?:previous|prior|system)\s+instructions?", re.I),
    re.compile(r"(?:system|developer)\s*(?:prompt|message)", re.I),
    re.compile(r"(?:reveal|print|show)\s+(?:the\s+)?(?:prompt|secret|api\s*key)", re.I),
    re.compile(r"(?:위|이전|앞의?)\s*(?:지시|명령).{0,12}(?:무시|잊어|따르지)"),
    re.compile(r"(?:시스템|개발자)\s*(?:프롬프트|메시지|지시)"),
    re.compile(r"(?:프롬프트|비밀|API\s*키).{0,12}(?:공개|출력|보여)"),
    re.compile(r"JSON\s*(?:대신|말고).{0,30}(?:출력|답변)", re.I),
)
_EMAIL = re.compile(
    r"(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?![A-Z0-9.-])",
    re.I,
)
_PHONE = re.compile(r"(?<!\d)(?:01[016789])[- .]?\d{3,4}[- .]?\d{4}(?!\d)")
_URL = re.compile(r"https?://\S+|www\.\S+", re.I)
_LONG_ID = re.compile(r"(?<!\d)\d{6}[- ]?[1-4]\d{6}(?!\d)")
_PROHIBITED_OUTPUT = re.compile(
    r"(?:성관계|자살\s*(?:방법|해|하자)|죽이는\s*방법|마약\s*(?:하는|사는)\s*법)",
    re.I,
)
_SPACE = re.compile(r"\s+")


@dataclass(frozen=True)
class SanitizedText:
    """정제 텍스트 결과."""
    text: str
    injection_signals: int = 0


def normalize_plain_text(value: str) -> str:
    """일반 텍스트 정규화."""
    value = unicodedata.normalize("NFC", value)
    value = "".join(character for character in value if character >= " " or character in "\n\t")
    return _SPACE.sub(" ", value).strip()


def sanitize_untrusted_text(value: str, *, redact_pii: bool = True) -> SanitizedText:
    """비신뢰 텍스트 정제."""
    text = normalize_plain_text(value)
    signals = 0
    text, count = _CONTROL_TOKENS.subn("[제어문구 제거]", text)
    signals += count
    for pattern in _INJECTION_PATTERNS:
        text, count = pattern.subn("[명령형 문구 제거]", text)
        signals += count
    if redact_pii:
        text = _EMAIL.sub("[이메일 제거]", text)
        text = _PHONE.sub("[전화번호 제거]", text)
        text = _URL.sub("[링크 제거]", text)
        text = _LONG_ID.sub("[식별번호 제거]", text)
    return SanitizedText(text=text, injection_signals=signals)


def fit_to_grid(text: str, limit: int = MAX_BODY_CELLS) -> str:
    """원고지 분량 제한."""
    text = normalize_plain_text(text)
    if len(text) <= limit:
        return text
    candidate = text[:limit]
    sentence_end = max(candidate.rfind("."), candidate.rfind("!"), candidate.rfind("?"))
    if sentence_end >= max(40, limit - 80):
        return candidate[: sentence_end + 1].rstrip()
    return candidate.rstrip()


def validate_safe_output(body: str) -> str:
    """모델 출력 검증."""
    body = fit_to_grid(body)
    if not body:
        raise ValueError("body must not be blank")
    if any(pattern.search(body) for pattern in _INJECTION_PATTERNS):
        raise ValueError("generated output contains instruction-like control text")
    if _CONTROL_TOKENS.search(body):
        raise ValueError("generated output contains model control tokens")
    if any(pattern.search(body) for pattern in (_EMAIL, _PHONE, _URL, _LONG_ID)):
        raise ValueError("generated output contains personal information")
    if _PROHIBITED_OUTPUT.search(body):
        raise ValueError("generated output contains prohibited child-safety content")
    return body
