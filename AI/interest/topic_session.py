from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from hashlib import sha256
from math import isfinite
from threading import RLock
from typing import Any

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
    lock: RLock = field(default_factory=RLock, repr=False)


class InMemoryTopicSessionManager:
    """Accumulate real-time topic signals before Redis is introduced."""

    def __init__(
        self,
        pipeline: TopicPipeline | None = None,
        cooldown_seconds: float = 120.0,
        clock: Clock | None = None,
    ) -> None:
        if (
            not isinstance(cooldown_seconds, (int, float))
            or isinstance(cooldown_seconds, bool)
            or not isfinite(cooldown_seconds)
            or cooldown_seconds < 0
        ):
            raise ValueError("cooldown_seconds must be zero or greater")
        self.pipeline = pipeline or TopicPipeline()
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
        """Analyze one STT event once and accumulate unique utterance signals."""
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
            self._apply_cooldown(analysis, session, now)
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
        """Start cooldown only after the parent prompt was actually exposed."""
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
        """Store one parent CONTINUE/SKIP signal idempotently."""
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
        }

    def get_snapshot(self, call_room_id: int, child_id: int) -> dict[str, Any]:
        session = self._existing_session(call_room_id, child_id)
        with session.lock:
            return self._snapshot(session)

    def delete_session(self, call_room_id: int, child_id: int) -> bool:
        """Delete one completed call session from the temporary store."""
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
