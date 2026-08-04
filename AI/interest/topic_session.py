"""통화 중 토픽·선호·부모 응답을 누적하는 세션 규칙을 정의"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from hashlib import sha256
from math import isfinite
from threading import RLock
from typing import Any

from post_call_interest import PostCallInterestAnalyzer
from question_service import QuestionRequest, QuestionService, TemplateQuestionService
from topic_pipeline import TopicPipeline


CONTINUE = "CONTINUE"
SKIP = "SKIP"
NONE = "NONE"

Clock = Callable[[], datetime]


@dataclass
class _PromptRecord:
    prompt_id: str
    topic_key: str
    source_event_id: str
    prompt_text: str
    prompted_at: datetime
    decision: str = NONE
    decision_id: str | None = None
    decided_at: datetime | None = None


@dataclass
class _QuestionSetRecord:
    question_set_id: str
    prompt_id: str
    topic_key: str
    requested_count: int
    generated_at: datetime
    payload: dict[str, Any]


@dataclass
class _TopicState:
    topic_key: str
    topic_name: str
    catalog_interest_name: str
    relation_to_active: str
    related_active_interest: dict[str, Any] | None
    evidence_event_ids: list[str] = field(default_factory=list)
    utterance_preferences: dict[int, str] = field(default_factory=dict)
    match_types: set[str] = field(default_factory=set)
    max_semantic_similarity: float | None = None
    prompt_ids: list[str] = field(default_factory=list)
    last_prompted_at: datetime | None = None


@dataclass
class _SessionState:
    call_room_id: int
    child_id: int
    processed_events: dict[str, dict[str, Any]] = field(default_factory=dict)
    processed_event_fingerprints: dict[str, str] = field(default_factory=dict)
    topics: dict[str, _TopicState] = field(default_factory=dict)
    prompts: dict[str, _PromptRecord] = field(default_factory=dict)
    decisions: dict[str, tuple[str, str]] = field(default_factory=dict)
    question_sets: dict[str, _QuestionSetRecord] = field(default_factory=dict)
    lock: RLock = field(default_factory=RLock, repr=False)


class InMemoryTopicSessionManager:
    """단일 프로세스 메모리에 토픽 세션 상태를 누적"""

    def __init__(
        self,
        pipeline: TopicPipeline | None = None,
        cooldown_seconds: float = 60.0,
        clock: Clock | None = None,
        question_service: QuestionService | None = None,
    ) -> None:
        if (
            not isinstance(cooldown_seconds, (int, float))
            or isinstance(cooldown_seconds, bool)
            or not isfinite(cooldown_seconds)
            or cooldown_seconds < 0
        ):
            raise ValueError("cooldown_seconds must be zero or greater")
        self.pipeline = pipeline or TopicPipeline()
        self.question_service = question_service or TemplateQuestionService()
        self.cooldown_seconds = float(cooldown_seconds)
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self._sessions: dict[int, _SessionState] = {}
        self._sessions_lock = RLock()

    def _now(self) -> datetime:
        now = self.clock()
        if not isinstance(now, datetime) or now.tzinfo is None:
            raise ValueError("clock must return a timezone-aware datetime")
        return now

    @staticmethod
    def _non_empty_string(value: Any, field_name: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field_name} must be non-empty")
        return value.strip()

    @staticmethod
    def _positive_int(value: Any, field_name: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or value < 1:
            raise ValueError(f"{field_name} must be positive")
        return value

    def _session(self, call_room_id: int, child_id: int) -> _SessionState:
        with self._sessions_lock:
            session = self._sessions.get(call_room_id)
            if session is None:
                session = _SessionState(
                    call_room_id=call_room_id,
                    child_id=child_id,
                )
                self._sessions[call_room_id] = session
            elif session.child_id != child_id:
                raise ValueError("callRoomId is already bound to another childId")
            return session

    def _existing_session(
        self,
        call_room_id: int,
        child_id: int,
    ) -> _SessionState:
        call_room_id = self._positive_int(call_room_id, "callRoomId")
        child_id = self._positive_int(child_id, "childId")
        with self._sessions_lock:
            session = self._sessions.get(call_room_id)
        if session is None:
            raise ValueError("topic session was not found")
        if session.child_id != child_id:
            raise ValueError("callRoomId is bound to another childId")
        return session

    def _cooldown_remaining(
        self,
        topic: _TopicState | None,
        now: datetime,
    ) -> float:
        if topic is None or topic.last_prompted_at is None:
            return 0.0
        elapsed = (now - topic.last_prompted_at).total_seconds()
        return max(0.0, self.cooldown_seconds - elapsed)

    @staticmethod
    def _event_fingerprint(event: Mapping[str, Any]) -> str:
        canonical = "\x1f".join(
            str(event[field]).strip()
            for field in (
                "callRoomId",
                "childId",
                "utteranceIndex",
                "speaker",
                "isFinal",
                "text",
            )
        )
        return sha256(canonical.encode("utf-8")).hexdigest()

    def _apply_cooldown(
        self,
        analysis: dict[str, Any],
        session: _SessionState,
        now: datetime,
    ) -> None:
        for topic in analysis["topics"]:
            state = session.topics.get(topic["topicKey"])
            remaining = self._cooldown_remaining(state, now)
            topic["cooldown"] = {
                "configuredSeconds": self.cooldown_seconds,
                "remainingSeconds": remaining,
                "lastPromptedAt": (
                    state.last_prompted_at.isoformat()
                    if state is not None and state.last_prompted_at is not None
                    else None
                ),
            }
            if topic["realtimePromptEligible"] and remaining > 0:
                topic["realtimePromptEligible"] = False
                topic["realtimeEligibilityReason"] = "TOPIC_COOLDOWN"
                topic["promptText"] = None

    @staticmethod
    def _apply_semantic_repetition(
        analysis: dict[str, Any],
        session: _SessionState,
    ) -> None:
        """중간 유사도 반복 발화 판정"""
        for topic in analysis["topics"]:
            state = session.topics.get(topic["topicKey"])
            previous_count = (
                len(state.utterance_preferences) if state is not None else 0
            )
            already_accumulated = (
                state is not None
                and analysis["utteranceIndex"] in state.utterance_preferences
            )
            accumulated_count = previous_count + (not already_accumulated)
            topic["evidence"]["accumulatedUtteranceCount"] = accumulated_count
            if (
                topic["realtimeEligibilityReason"]
                == "SEMANTIC_REPETITION_REQUIRED"
                and accumulated_count >= 2
            ):
                topic["realtimePromptEligible"] = True
                topic["realtimeEligibilityReason"] = "REPEATED_SEMANTIC_TOPIC"
                topic["promptText"] = (
                    f"{topic['topicName']} 이야기를 더 이어가 볼까요?"
                )

    @staticmethod
    def _limit_realtime_prompt(analysis: dict[str, Any]) -> None:
        """발화별 실시간 추천 한 건 제한"""
        selected = False
        for topic in analysis["topics"]:
            if not topic["realtimePromptEligible"]:
                continue
            if not selected:
                selected = True
                continue
            topic["realtimePromptEligible"] = False
            topic["realtimeEligibilityReason"] = "LOWER_RANKED_TOPIC"
            topic["promptText"] = None

    @staticmethod
    def _preference_signal(topic: Mapping[str, Any]) -> str:
        if topic.get("realtimeEligibilityReason") == "PREFERENCE_CONFLICT":
            return "CONFLICT"
        preference = topic.get("preference")
        return preference if preference in {"POSITIVE", "NEGATIVE"} else "UNKNOWN"

    def _accumulate_topic(
        self,
        session: _SessionState,
        analysis: Mapping[str, Any],
        topic: Mapping[str, Any],
    ) -> None:
        topic_key = topic["topicKey"]
        state = session.topics.get(topic_key)
        if state is None:
            state = _TopicState(
                topic_key=topic_key,
                topic_name=topic["topicName"],
                catalog_interest_name=topic["catalogInterestName"],
                relation_to_active=topic["relationToActive"],
                related_active_interest=deepcopy(topic["relatedActiveInterest"]),
            )
            session.topics[topic_key] = state

        state.topic_name = topic["topicName"]
        state.relation_to_active = topic["relationToActive"]
        state.related_active_interest = deepcopy(topic["relatedActiveInterest"])
        if analysis["eventId"] not in state.evidence_event_ids:
            state.evidence_event_ids.append(analysis["eventId"])
        state.utterance_preferences.setdefault(
            analysis["utteranceIndex"],
            self._preference_signal(topic),
        )
        state.match_types.update(topic.get("matchTypes", []))
        similarity = topic.get("evidence", {}).get("semanticSimilarity")
        if isinstance(similarity, (int, float)):
            state.max_semantic_similarity = max(
                float(similarity),
                state.max_semantic_similarity
                if state.max_semantic_similarity is not None
                else float("-inf"),
            )

    @staticmethod
    def _suppress_duplicate_prompts(analysis: dict[str, Any]) -> None:
        for topic in analysis["topics"]:
            topic["realtimePromptEligible"] = False
            topic["realtimeEligibilityReason"] = "DUPLICATE_EVENT"
            topic["promptText"] = None

    def process_event(
        self,
        event: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
    ) -> dict[str, Any]:
        """확정 STT를 한 번만 분석하고 발화 단위 신호를 누적"""
        self.pipeline.validate_event(event)
        session = self._session(event["callRoomId"], event["childId"])

        with session.lock:
            cached = session.processed_events.get(event["eventId"])
            if cached is not None:
                if session.processed_event_fingerprints[
                    event["eventId"]
                ] != self._event_fingerprint(event):
                    raise ValueError("eventId is already used by another payload")
                duplicate_analysis = deepcopy(cached)
                self._suppress_duplicate_prompts(duplicate_analysis)
                return {
                    "schemaVersion": "1.0",
                    "duplicateEvent": True,
                    "analysis": duplicate_analysis,
                    "session": self._snapshot(session),
                }

            analysis = self.pipeline.analyze_event(event, active_interests)
            now = self._now()
            self._apply_semantic_repetition(analysis, session)
            self._apply_cooldown(analysis, session, now)
            self._limit_realtime_prompt(analysis)
            for topic in analysis["topics"]:
                self._accumulate_topic(session, analysis, topic)
            session.processed_events[event["eventId"]] = deepcopy(analysis)
            session.processed_event_fingerprints[
                event["eventId"]
            ] = self._event_fingerprint(event)

            return {
                "schemaVersion": "1.0",
                "duplicateEvent": False,
                "analysis": deepcopy(analysis),
                "session": self._snapshot(session),
            }

    def _source_topic(
        self,
        session: _SessionState,
        source_event_id: str,
        topic_key: str,
    ) -> Mapping[str, Any]:
        analysis = session.processed_events.get(source_event_id)
        if analysis is None:
            raise ValueError("sourceEventId has not been processed")
        topic = next(
            (
                candidate
                for candidate in analysis["topics"]
                if candidate["topicKey"] == topic_key
            ),
            None,
        )
        if topic is None:
            raise ValueError("topicKey was not found in sourceEventId")
        if not topic["realtimePromptEligible"]:
            raise ValueError("topic was not eligible for a real-time prompt")
        return topic

    def mark_prompted(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        topic_key: str,
        source_event_id: str,
    ) -> dict[str, Any]:
        """부모 화면에 확인 문구가 실제 노출된 시점부터 쿨다운을 시작"""
        prompt_id = self._non_empty_string(prompt_id, "promptId")
        topic_key = self._non_empty_string(topic_key, "topicKey")
        source_event_id = self._non_empty_string(source_event_id, "sourceEventId")
        session = self._existing_session(call_room_id, child_id)

        with session.lock:
            existing = session.prompts.get(prompt_id)
            if existing is not None:
                if (
                    existing.topic_key != topic_key
                    or existing.source_event_id != source_event_id
                ):
                    raise ValueError("promptId is already used by another prompt")
                return {
                    "schemaVersion": "1.0",
                    "duplicatePrompt": True,
                    "prompt": self._serialize_prompt(existing),
                    "session": self._snapshot(session),
                }

            source_topic = self._source_topic(
                session,
                source_event_id,
                topic_key,
            )
            state = session.topics[topic_key]
            now = self._now()
            if self._cooldown_remaining(state, now) > 0:
                raise ValueError("topic is still in cooldown")

            prompt = _PromptRecord(
                prompt_id=prompt_id,
                topic_key=topic_key,
                source_event_id=source_event_id,
                prompt_text=source_topic["promptText"],
                prompted_at=now,
            )
            session.prompts[prompt_id] = prompt
            state.prompt_ids.append(prompt_id)
            state.last_prompted_at = now

            return {
                "schemaVersion": "1.0",
                "duplicatePrompt": False,
                "prompt": self._serialize_prompt(prompt),
                "session": self._snapshot(session),
            }

    def record_decision(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        decision_id: str,
        decision: str,
    ) -> dict[str, Any]:
        """부모의 CONTINUE/SKIP 응답을 한 번만 저장"""
        prompt_id = self._non_empty_string(prompt_id, "promptId")
        decision_id = self._non_empty_string(decision_id, "decisionId")
        decision = self._non_empty_string(decision, "decision")
        if decision not in {CONTINUE, SKIP}:
            raise ValueError("decision must be CONTINUE or SKIP")
        session = self._existing_session(call_room_id, child_id)

        with session.lock:
            existing_decision = session.decisions.get(decision_id)
            if existing_decision is not None:
                if existing_decision != (prompt_id, decision):
                    raise ValueError("decisionId is already used by another decision")
                prompt = session.prompts[prompt_id]
                return {
                    "schemaVersion": "1.0",
                    "duplicateDecision": True,
                    "prompt": self._serialize_prompt(prompt),
                    "session": self._snapshot(session),
                }

            prompt = session.prompts.get(prompt_id)
            if prompt is None:
                raise ValueError("promptId has not been exposed")
            if prompt.decision != NONE:
                raise ValueError("prompt already has a decision")

            prompt.decision = decision
            prompt.decision_id = decision_id
            prompt.decided_at = self._now()
            session.decisions[decision_id] = (prompt_id, decision)

            return {
                "schemaVersion": "1.0",
                "duplicateDecision": False,
                "prompt": self._serialize_prompt(prompt),
                "session": self._snapshot(session),
            }

    def generate_questions(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        question_set_id: str,
        count: int = 3,
    ) -> dict[str, Any]:
        """CONTINUE로 선택된 토픽의 후속 질문을 생성한다."""
        prompt_id = self._non_empty_string(prompt_id, "promptId")
        question_set_id = self._non_empty_string(question_set_id, "questionSetId")
        if not isinstance(count, int) or isinstance(count, bool) or not 2 <= count <= 3:
            raise ValueError("count must be between 2 and 3")
        session = self._existing_session(call_room_id, child_id)

        with session.lock:
            existing = session.question_sets.get(question_set_id)
            if existing is not None:
                if (
                    existing.prompt_id != prompt_id
                    or existing.requested_count != count
                ):
                    raise ValueError(
                        "questionSetId is already used by another request"
                    )
                return {
                    "schemaVersion": "1.0",
                    "duplicateQuestionSet": True,
                    "callRoomId": session.call_room_id,
                    "childId": session.child_id,
                    **self._serialize_question_set(existing),
                }

            prompt = session.prompts.get(prompt_id)
            if prompt is None:
                raise ValueError("promptId has not been exposed")
            if prompt.decision != CONTINUE:
                raise ValueError("prompt decision must be CONTINUE")

            source_topic = self._source_topic(
                session,
                prompt.source_event_id,
                prompt.topic_key,
            )
            evidence = source_topic.get("evidence", {})
            evidence_text = (
                evidence.get("text") if isinstance(evidence, Mapping) else None
            )
            recent_questions = [
                question["text"]
                for question_set in session.question_sets.values()
                if question_set.topic_key == prompt.topic_key
                for question in question_set.payload["questions"]
            ]
            result = self.question_service.generate(
                QuestionRequest(
                    topic_key=prompt.topic_key,
                    topic_name=source_topic["topicName"],
                    category_code=source_topic.get("categoryCode"),
                    evidence_utterance=evidence_text,
                    relation_to_active=source_topic["relationToActive"],
                    related_active_interest=source_topic.get("relatedActiveInterest"),
                    recent_questions=recent_questions,
                    count=count,
                )
            )
            payload = result.to_dict()
            payload["questions"] = [
                {
                    "questionId": f"{question_set_id}:{index}",
                    **question,
                }
                for index, question in enumerate(payload["questions"], start=1)
            ]
            question_set = _QuestionSetRecord(
                question_set_id=question_set_id,
                prompt_id=prompt.prompt_id,
                topic_key=prompt.topic_key,
                requested_count=count,
                generated_at=self._now(),
                payload=payload,
            )
            session.question_sets[question_set_id] = question_set
            return {
                "schemaVersion": "1.0",
                "duplicateQuestionSet": False,
                "callRoomId": session.call_room_id,
                "childId": session.child_id,
                **self._serialize_question_set(question_set),
            }

    @staticmethod
    def _serialize_prompt(prompt: _PromptRecord) -> dict[str, Any]:
        return {
            "promptId": prompt.prompt_id,
            "topicKey": prompt.topic_key,
            "sourceEventId": prompt.source_event_id,
            "promptText": prompt.prompt_text,
            "promptedAt": prompt.prompted_at.isoformat(),
            "decision": prompt.decision,
            "decisionId": prompt.decision_id,
            "decidedAt": (
                prompt.decided_at.isoformat()
                if prompt.decided_at is not None
                else None
            ),
        }

    @staticmethod
    def _serialize_question_set(
        question_set: _QuestionSetRecord,
    ) -> dict[str, Any]:
        return {
            "questionSetId": question_set.question_set_id,
            "promptId": question_set.prompt_id,
            "topicKey": question_set.topic_key,
            "requestedCount": question_set.requested_count,
            "generatedAt": question_set.generated_at.isoformat(),
            **deepcopy(question_set.payload),
        }

    def _serialize_topic(
        self,
        session: _SessionState,
        topic: _TopicState,
    ) -> dict[str, Any]:
        preference_counts = {
            preference: sum(
                value == preference
                for value in topic.utterance_preferences.values()
            )
            for preference in ("POSITIVE", "NEGATIVE", "UNKNOWN", "CONFLICT")
        }
        decision_counts = {
            decision: sum(
                session.prompts[prompt_id].decision == decision
                for prompt_id in topic.prompt_ids
            )
            for decision in (CONTINUE, SKIP, NONE)
        }
        return {
            "topicKey": topic.topic_key,
            "topicName": topic.topic_name,
            "catalogInterestName": topic.catalog_interest_name,
            "relationToActive": topic.relation_to_active,
            "relatedActiveInterest": deepcopy(topic.related_active_interest),
            "utteranceCount": len(topic.utterance_preferences),
            "evidenceEventIds": list(topic.evidence_event_ids),
            "evidenceUtteranceIndexes": sorted(topic.utterance_preferences),
            "childPreferenceCounts": preference_counts,
            "realtimeDecisionCounts": decision_counts,
            "matchTypes": sorted(topic.match_types),
            "maxSemanticSimilarity": topic.max_semantic_similarity,
            "promptCount": len(topic.prompt_ids),
            "lastPromptedAt": (
                topic.last_prompted_at.isoformat()
                if topic.last_prompted_at is not None
                else None
            ),
        }

    def _snapshot(self, session: _SessionState) -> dict[str, Any]:
        return {
            "schemaVersion": "1.0",
            "storage": "IN_MEMORY_POC",
            "callRoomId": session.call_room_id,
            "childId": session.child_id,
            "processedEventCount": len(session.processed_events),
            "processedEventIds": list(session.processed_events),
            "topics": [
                self._serialize_topic(session, topic)
                for topic in sorted(
                    session.topics.values(),
                    key=lambda value: value.topic_key,
                )
            ],
            "prompts": [
                self._serialize_prompt(prompt)
                for prompt in sorted(
                    session.prompts.values(),
                    key=lambda value: (value.prompted_at, value.prompt_id),
                )
            ],
            "questionSets": [
                self._serialize_question_set(question_set)
                for question_set in sorted(
                    session.question_sets.values(),
                    key=lambda value: (value.generated_at, value.question_set_id),
                )
            ],
        }

    def get_snapshot(self, call_room_id: int, child_id: int) -> dict[str, Any]:
        session = self._existing_session(call_room_id, child_id)
        with session.lock:
            return self._snapshot(session)

    def summarize_interest_candidates(
        self,
        call_room_id: int,
        child_id: int,
    ) -> dict[str, Any]:
        """누적 세션을 부모 확인용 통화 후 관심사 후보로 종합"""
        session = self._existing_session(call_room_id, child_id)
        with session.lock:
            state = self._persisted_state(session)
        return PostCallInterestAnalyzer().analyze(state)

    def _persisted_state(self, session: _SessionState) -> dict[str, Any]:
        """Redis에서도 복원할 수 있는 JSON 호환 상태를 생성"""
        return {
            "schemaVersion": "1.0",
            "callRoomId": session.call_room_id,
            "childId": session.child_id,
            "processedEvents": deepcopy(session.processed_events),
            "processedEventFingerprints": dict(
                session.processed_event_fingerprints
            ),
            "topics": {
                topic_key: {
                    "topicKey": topic.topic_key,
                    "topicName": topic.topic_name,
                    "catalogInterestName": topic.catalog_interest_name,
                    "relationToActive": topic.relation_to_active,
                    "relatedActiveInterest": deepcopy(
                        topic.related_active_interest
                    ),
                    "evidenceEventIds": list(topic.evidence_event_ids),
                    "utterancePreferences": {
                        str(index): preference
                        for index, preference in topic.utterance_preferences.items()
                    },
                    "matchTypes": sorted(topic.match_types),
                    "maxSemanticSimilarity": topic.max_semantic_similarity,
                    "promptIds": list(topic.prompt_ids),
                    "lastPromptedAt": (
                        topic.last_prompted_at.isoformat()
                        if topic.last_prompted_at is not None
                        else None
                    ),
                }
                for topic_key, topic in session.topics.items()
            },
            "prompts": {
                prompt_id: self._serialize_prompt(prompt)
                for prompt_id, prompt in session.prompts.items()
            },
            "decisions": {
                decision_id: [prompt_id, decision]
                for decision_id, (prompt_id, decision) in session.decisions.items()
            },
            "questionSets": {
                question_set_id: self._serialize_question_set(question_set)
                for question_set_id, question_set in session.question_sets.items()
            },
        }

    def export_state(self, call_room_id: int, child_id: int) -> dict[str, Any]:
        """현재 세션을 저장소용 상태로 내보냄"""
        session = self._existing_session(call_room_id, child_id)
        with session.lock:
            return self._persisted_state(session)

    @staticmethod
    def _parse_datetime(value: Any, field_name: str) -> datetime | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError(f"{field_name} must be an ISO datetime")
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            raise ValueError(f"{field_name} must include timezone")
        return parsed

    def restore_state(self, state: Mapping[str, Any]) -> None:
        """Redis에서 읽은 JSON 호환 상태를 인메모리 객체로 복원"""
        if not isinstance(state, Mapping) or state.get("schemaVersion") != "1.0":
            raise ValueError("unsupported topic session state")
        call_room_id = self._positive_int(state.get("callRoomId"), "callRoomId")
        child_id = self._positive_int(state.get("childId"), "childId")
        session = _SessionState(call_room_id=call_room_id, child_id=child_id)

        processed_events = state.get("processedEvents", {})
        fingerprints = state.get("processedEventFingerprints", {})
        topics = state.get("topics", {})
        prompts = state.get("prompts", {})
        decisions = state.get("decisions", {})
        question_sets = state.get("questionSets", {})
        for field_name, value in (
            ("processedEvents", processed_events),
            ("processedEventFingerprints", fingerprints),
            ("topics", topics),
            ("prompts", prompts),
            ("decisions", decisions),
            ("questionSets", question_sets),
        ):
            if not isinstance(value, Mapping):
                raise ValueError(f"{field_name} must be an object")

        session.processed_events = deepcopy(dict(processed_events))
        session.processed_event_fingerprints = {
            str(event_id): str(fingerprint)
            for event_id, fingerprint in fingerprints.items()
        }

        for topic_key, raw_topic in topics.items():
            if not isinstance(raw_topic, Mapping):
                raise ValueError("topic state must be an object")
            utterance_preferences = raw_topic.get("utterancePreferences", {})
            if not isinstance(utterance_preferences, Mapping):
                raise ValueError("utterancePreferences must be an object")
            topic = _TopicState(
                topic_key=self._non_empty_string(topic_key, "topicKey"),
                topic_name=self._non_empty_string(
                    raw_topic.get("topicName"),
                    "topicName",
                ),
                catalog_interest_name=self._non_empty_string(
                    raw_topic.get("catalogInterestName"),
                    "catalogInterestName",
                ),
                relation_to_active=self._non_empty_string(
                    raw_topic.get("relationToActive"),
                    "relationToActive",
                ),
                related_active_interest=deepcopy(
                    raw_topic.get("relatedActiveInterest")
                ),
                evidence_event_ids=[
                    str(event_id)
                    for event_id in raw_topic.get("evidenceEventIds", [])
                ],
                utterance_preferences={
                    int(index): str(preference)
                    for index, preference in utterance_preferences.items()
                },
                match_types=set(raw_topic.get("matchTypes", [])),
                max_semantic_similarity=raw_topic.get("maxSemanticSimilarity"),
                prompt_ids=[
                    str(prompt_id)
                    for prompt_id in raw_topic.get("promptIds", [])
                ],
                last_prompted_at=self._parse_datetime(
                    raw_topic.get("lastPromptedAt"),
                    "lastPromptedAt",
                ),
            )
            session.topics[topic.topic_key] = topic

        for prompt_id, raw_prompt in prompts.items():
            if not isinstance(raw_prompt, Mapping):
                raise ValueError("prompt state must be an object")
            prompted_at = self._parse_datetime(
                raw_prompt.get("promptedAt"),
                "promptedAt",
            )
            if prompted_at is None:
                raise ValueError("promptedAt is required")
            prompt = _PromptRecord(
                prompt_id=self._non_empty_string(prompt_id, "promptId"),
                topic_key=self._non_empty_string(
                    raw_prompt.get("topicKey"),
                    "topicKey",
                ),
                source_event_id=self._non_empty_string(
                    raw_prompt.get("sourceEventId"),
                    "sourceEventId",
                ),
                prompt_text=self._non_empty_string(
                    raw_prompt.get("promptText"),
                    "promptText",
                ),
                prompted_at=prompted_at,
                decision=str(raw_prompt.get("decision", NONE)),
                decision_id=raw_prompt.get("decisionId"),
                decided_at=self._parse_datetime(
                    raw_prompt.get("decidedAt"),
                    "decidedAt",
                ),
            )
            session.prompts[prompt.prompt_id] = prompt

        for decision_id, value in decisions.items():
            if not isinstance(value, list) or len(value) != 2:
                raise ValueError("decision state must contain promptId and decision")
            session.decisions[str(decision_id)] = (str(value[0]), str(value[1]))

        for question_set_id, raw_question_set in question_sets.items():
            if not isinstance(raw_question_set, Mapping):
                raise ValueError("question set state must be an object")
            generated_at = self._parse_datetime(
                raw_question_set.get("generatedAt"),
                "generatedAt",
            )
            if generated_at is None:
                raise ValueError("generatedAt is required")
            questions = raw_question_set.get("questions")
            evidence = raw_question_set.get("evidence")
            safety = raw_question_set.get("safety")
            if not isinstance(questions, list) or not questions:
                raise ValueError("questions must be a non-empty list")
            if not isinstance(evidence, Mapping) or not isinstance(safety, Mapping):
                raise ValueError("question set evidence and safety must be objects")
            question_set = _QuestionSetRecord(
                question_set_id=self._non_empty_string(
                    question_set_id,
                    "questionSetId",
                ),
                prompt_id=self._non_empty_string(
                    raw_question_set.get("promptId"),
                    "promptId",
                ),
                topic_key=self._non_empty_string(
                    raw_question_set.get("topicKey"),
                    "topicKey",
                ),
                requested_count=self._positive_int(
                    raw_question_set.get("requestedCount"),
                    "requestedCount",
                ),
                generated_at=generated_at,
                payload={
                    "mode": self._non_empty_string(
                        raw_question_set.get("mode"),
                        "mode",
                    ),
                    "generator": self._non_empty_string(
                        raw_question_set.get("generator"),
                        "generator",
                    ),
                    "version": self._non_empty_string(
                        raw_question_set.get("version"),
                        "version",
                    ),
                    "questions": deepcopy(questions),
                    "evidence": deepcopy(dict(evidence)),
                    "safety": deepcopy(dict(safety)),
                },
            )
            if question_set.requested_count != len(questions):
                raise ValueError("question set count is inconsistent")
            if not 2 <= question_set.requested_count <= 3:
                raise ValueError("question set count must be between 2 and 3")
            session.question_sets[question_set.question_set_id] = question_set

        if set(session.processed_events) != set(
            session.processed_event_fingerprints
        ):
            raise ValueError("processed event state is inconsistent")
        with self._sessions_lock:
            self._sessions[call_room_id] = session

    def delete_session(self, call_room_id: int, child_id: int) -> bool:
        """통화가 끝난 세션을 임시 저장소에서 제거"""
        call_room_id = self._positive_int(call_room_id, "callRoomId")
        child_id = self._positive_int(child_id, "childId")
        with self._sessions_lock:
            session = self._sessions.get(call_room_id)
            if session is None:
                return False
            if session.child_id != child_id:
                raise ValueError("callRoomId is bound to another childId")
            del self._sessions[call_room_id]
            return True
