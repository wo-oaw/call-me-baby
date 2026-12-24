"""그림일기 모델 provider 테스트."""

from __future__ import annotations

from unittest.mock import patch

from AI.diary.models import MAX_BODY_CHARACTERS
from AI.diary.provider import (
    DIARY_JSON_SCHEMA,
    OpenAICompatibleConfig,
    OpenAICompatibleProvider,
)


def test_diary_json_schema_uses_body_character_contract() -> None:
    """구조화 출력 스키마가 모델 본문 제한과 일치하는지 검증."""
    body_schema = DIARY_JSON_SCHEMA["schema"]["properties"]["body"]

    assert body_schema["maxLength"] == MAX_BODY_CHARACTERS == 378


def test_gms_health_check_does_not_call_unsupported_models_endpoint() -> None:
    """GMS readiness가 /models 조회 없이 설정만 확인하는지 검증한다."""
    provider = OpenAICompatibleProvider(
        OpenAICompatibleConfig(
            base_url="https://gms.ssafy.io/gmsapi/api.openai.com/v1",
            api_key="gms-test-key",
            model="gpt-4.1",
            model_revision="gms-gpt4.1",
            provider_mode="gms",
        )
    )

    with patch("AI.diary.provider.urllib.request.urlopen") as urlopen:
        assert provider.health_check() is True

    urlopen.assert_not_called()


def test_gms_health_check_fails_when_required_setting_is_missing() -> None:
    """GMS 필수 설정이 없으면 readiness가 실패하는지 검증한다."""
    provider = OpenAICompatibleProvider(
        OpenAICompatibleConfig(
            base_url="https://gms.ssafy.io/gmsapi/api.openai.com/v1",
            api_key="",
            model="gpt-4.1",
            model_revision="gms-gpt4.1",
            provider_mode="gms",
        )
    )

    assert provider.health_check() is False
