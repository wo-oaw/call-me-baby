"""그림일기 테스트 데이터."""

from __future__ import annotations

import pytest

from AI.diary.models import DiaryGenerationRequest


@pytest.fixture
def request_payload() -> dict:
    """테스트 요청 데이터 생성."""
    return {
        "schemaVersion": "1.0",
        "requestId": "diary-test-001",
        "callRoomId": 101,
        "childId": 7,
        "childAge": 6,
        "transcript": [
            {"utteranceIndex": 0, "speaker": "PARENT", "text": "오늘 뭐가 제일 재미있었어?"},
            {"utteranceIndex": 1, "speaker": "CHILD", "text": "공룡 그림을 그렸어."},
            {"utteranceIndex": 2, "speaker": "CHILD", "text": "티라노사우루스 이빨이 멋졌어."},
        ],
        "selectedTopics": [
            {
                "topicKey": "DINOSAURS",
                "topicName": "공룡",
                "decision": "CONTINUE",
                "evidenceUtteranceIndexes": [1, 2],
            }
        ],
        "parentMemo": "아이가 빨간색 공룡을 특히 좋아했다.",
        "language": "ko-KR",
    }


@pytest.fixture
def diary_request(request_payload: dict) -> DiaryGenerationRequest:
    """테스트 요청 모델 생성."""
    return DiaryGenerationRequest.model_validate(request_payload)
