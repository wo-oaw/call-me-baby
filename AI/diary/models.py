"""그림일기 데이터 모델"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator


GRID_COLUMNS = 20
GRID_ROWS = 16
MAX_BODY_CHARACTERS = 378
# 응답 계약의 기존 필드명과 호환하기 위해 유지한다. 실제 제한은 문자 수다.
MAX_BODY_CELLS = MAX_BODY_CHARACTERS
MAX_SOURCE_CHARACTERS = 24_000


class ApiModel(BaseModel):
    """API 공통 모델"""
    model_config = ConfigDict(
        extra="forbid",
        populate_by_name=True,
        str_strip_whitespace=True,
    )


class TranscriptUtterance(ApiModel):
    """STT 발화 모델"""
    utterance_index: int = Field(alias="utteranceIndex", ge=0)
    speaker: Literal["CHILD", "PARENT"]
    text: str = Field(min_length=1, max_length=1_000)


class SelectedTopic(ApiModel):
    """채택 토픽 모델"""
    topic_key: str = Field(alias="topicKey", min_length=1, max_length=128)
    topic_name: str = Field(alias="topicName", min_length=1, max_length=100)
    decision: Literal["CONTINUE"] = "CONTINUE"
    evidence_utterance_indexes: list[int] = Field(
        default_factory=list,
        alias="evidenceUtteranceIndexes",
        max_length=50,
    )


class ExtractedFact(ApiModel):
    """사건을 구성하는 근거 사실."""

    fact_type: Literal[
        "ACTION", "DETAIL", "PLACE", "EMOTION", "OUTCOME", "DESIRE"
    ] = Field(alias="factType")
    text: str = Field(min_length=1, max_length=240)
    evidence_utterance_indexes: list[int] = Field(
        alias="evidenceUtteranceIndexes",
        min_length=1,
        max_length=20,
    )


class ExtractedEvent(ApiModel):
    """아이 발화에서 추출한 하나의 사건."""

    event_id: str = Field(alias="eventId", min_length=1, max_length=64)
    evidence_utterance_indexes: list[int] = Field(
        alias="evidenceUtteranceIndexes",
        min_length=1,
        max_length=50,
    )
    facts: list[ExtractedFact] = Field(min_length=1, max_length=10)


class DiaryEventExtraction(ApiModel):
    """그림일기 생성을 위한 사건 추출 결과."""

    selected_event_id: str | None = Field(default=None, alias="selectedEventId")
    events: list[ExtractedEvent] = Field(default_factory=list, max_length=5)


class DiaryGenerationRequest(ApiModel):
    """그림일기 생성 요청"""
    schema_version: Literal["1.0"] = Field(alias="schemaVersion")
    request_id: str = Field(alias="requestId", min_length=1, max_length=128)
    call_room_id: int = Field(alias="callRoomId", gt=0)
    child_id: int = Field(alias="childId", gt=0)
    child_age: int | None = Field(default=None, alias="childAge", ge=3, le=13)
    transcript: list[TranscriptUtterance] = Field(min_length=1, max_length=200)
    selected_topics: list[SelectedTopic] = Field(
        default_factory=list,
        alias="selectedTopics",
        max_length=20,
    )
    parent_memo: str | None = Field(
        default=None,
        alias="parentMemo",
        max_length=5_000,
    )
    language: Literal["ko-KR"] = "ko-KR"
    generation_attempt: int = Field(default=0, alias="generationAttempt", ge=0, le=20)
    previous_bodies: list[str] = Field(
        default_factory=list,
        alias="previousBodies",
        max_length=4,
    )

    @model_validator(mode="after")
    def validate_source_budget(self) -> "DiaryGenerationRequest":
        """입력값 검증"""
        source_length = sum(len(item.text) for item in self.transcript)
        source_length += len(self.parent_memo or "")
        source_length += sum(len(topic.topic_name) for topic in self.selected_topics)
        if source_length > MAX_SOURCE_CHARACTERS:
            raise ValueError(
                f"source text must not exceed {MAX_SOURCE_CHARACTERS} characters"
            )
        indexes = [item.utterance_index for item in self.transcript]
        if len(indexes) != len(set(indexes)):
            raise ValueError("utteranceIndex values must be unique")
        return self


class ModelDiaryOutput(ApiModel):
    """모델 생성 결과"""

    body: str = Field(min_length=1, max_length=MAX_BODY_CELLS)


class DiaryGenerationData(ApiModel):
    """그림일기 응답 데이터"""

    request_id: str = Field(alias="requestId")
    body: str
    model_name: str = Field(alias="modelName")
    model_revision: str = Field(alias="modelRevision")
    prompt_version: str = Field(alias="promptVersion")
    safety_status: Literal["PASSED", "FALLBACK"] = Field(alias="safetyStatus")
    fallback_used: bool = Field(alias="fallbackUsed")
    injection_signals_detected: int = Field(alias="injectionSignalsDetected", ge=0)
    grounding_filtered_clause_count: int = Field(
        alias="groundingFilteredClauseCount",
        ge=0,
    )
    latency_ms: int = Field(alias="latencyMs", ge=0)

    @computed_field(alias="characterCount")
    @property
    def character_count(self) -> int:
        """본문 글자 수 계산"""
        return len(self.body)

    @computed_field(alias="gridCapacity")
    @property
    def grid_capacity(self) -> int:
        """원고지 최대 칸 수 조회"""
        return MAX_BODY_CELLS


class DiaryGenerationResponse(ApiModel):
    """그림일기 API 응답"""
    success: Literal[True] = True
    data: DiaryGenerationData
    error: None = None


class HealthResponse(ApiModel):
    """헬스 체크 응답"""
    status: Literal["UP", "DOWN"]
    model: str
