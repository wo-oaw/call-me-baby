"""그림일기 API 테스트."""

from __future__ import annotations

from fastapi.testclient import TestClient

from AI.diary.api import create_app
from AI.diary.models import MAX_BODY_CHARACTERS
from AI.diary.service import DiaryGenerationService
from AI.diary.tests.test_service import StubProvider


def test_api_requires_internal_key(monkeypatch, request_payload: dict) -> None:
    """내부 API 키 필수 검증."""
    monkeypatch.setenv("AI_INTERNAL_API_KEY", "x" * 32)
    service = DiaryGenerationService(StubProvider([
        '{"body":"오늘 공룡 그림을 그렸다."}'
    ]))
    client = TestClient(create_app(service))

    response = client.post("/internal/ai/diaries/generate", json=request_payload)
    assert response.status_code == 401


def test_api_returns_alias_contract(monkeypatch, request_payload: dict) -> None:
    """응답 별칭 계약 검증."""
    api_key = "x" * 32
    monkeypatch.setenv("AI_INTERNAL_API_KEY", api_key)
    service = DiaryGenerationService(StubProvider([
        '{"body":"오늘 공룡 그림을 그렸다."}'
    ]))
    client = TestClient(create_app(service))

    response = client.post(
        "/internal/ai/diaries/generate",
        json=request_payload,
        headers={"X-Internal-Api-Key": api_key},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["requestId"] == "diary-test-001"
    assert "title" not in data
    assert data["characterCount"] <= data["gridCapacity"] == MAX_BODY_CHARACTERS
    assert data["fallbackUsed"] is False


def test_api_returns_specific_error_for_insufficient_child_speech(
    monkeypatch,
    request_payload: dict,
) -> None:
    api_key = "x" * 32
    monkeypatch.setenv("AI_INTERNAL_API_KEY", api_key)
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "PARENT", "text": "오늘 뭐 했어?"},
        {"utteranceIndex": 1, "speaker": "CHILD", "text": "어어어어어ㅓ어"},
    ]
    request_payload["selectedTopics"] = []
    service = DiaryGenerationService(StubProvider([]))
    client = TestClient(create_app(service))

    response = client.post(
        "/internal/ai/diaries/generate",
        json=request_payload,
        headers={"X-Internal-Api-Key": api_key},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "INSUFFICIENT_CHILD_SPEECH"


def test_api_separates_short_speech_checker_failure_from_insufficient_speech(
    monkeypatch,
    request_payload: dict,
) -> None:
    api_key = "x" * 32
    monkeypatch.setenv("AI_INTERNAL_API_KEY", api_key)
    request_payload["transcript"] = [
        {"utteranceIndex": 0, "speaker": "CHILD", "text": "공룡 그렸어"},
    ]
    request_payload["selectedTopics"] = []
    service = DiaryGenerationService(
        StubProvider([], structured_responses=[RuntimeError("offline")])
    )
    client = TestClient(create_app(service))

    response = client.post(
        "/internal/ai/diaries/generate",
        json=request_payload,
        headers={"X-Internal-Api-Key": api_key},
    )

    assert response.status_code == 503
    assert (
        response.json()["detail"]["code"]
        == "DIARY_EVIDENCE_CHECK_UNAVAILABLE"
    )
