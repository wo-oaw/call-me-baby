"""그림일기 모델 provider 테스트."""

from __future__ import annotations

from unittest.mock import patch

from AI.diary.provider import OpenAICompatibleConfig, OpenAICompatibleProvider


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
