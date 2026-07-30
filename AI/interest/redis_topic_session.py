"""인메모리 토픽 세션 계약을 Redis TTL 저장소에 연결"""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping, Sequence
from math import isfinite
from typing import Any

from redis.exceptions import RedisError, WatchError

from question_service import QuestionService, TemplateQuestionService
from topic_pipeline import TopicPipeline
from topic_session import Clock, InMemoryTopicSessionManager


class RedisTopicSessionManager:
    """통화방 상태를 Redis에 원자적으로 저장하고 기존 세션 규칙을 재사용"""

    def __init__(
        self,
        redis_client: Any,
        pipeline: TopicPipeline | None = None,
        *,
        session_ttl_seconds: int = 7200,
        cooldown_seconds: float = 120.0,
        max_watch_retries: int = 3,
        clock: Clock | None = None,
        question_service: QuestionService | None = None,
    ) -> None:
        if (
            not isinstance(session_ttl_seconds, int)
            or isinstance(session_ttl_seconds, bool)
            or session_ttl_seconds < 1
        ):
            raise ValueError("session_ttl_seconds must be positive")
        if (
            not isinstance(cooldown_seconds, (int, float))
            or isinstance(cooldown_seconds, bool)
            or not isfinite(cooldown_seconds)
            or cooldown_seconds < 0
        ):
            raise ValueError("cooldown_seconds must be zero or greater")
        if (
            not isinstance(max_watch_retries, int)
            or isinstance(max_watch_retries, bool)
            or max_watch_retries < 1
        ):
            raise ValueError("max_watch_retries must be positive")

        self.redis = redis_client
        self.pipeline = pipeline or TopicPipeline()
        self.question_service = question_service or TemplateQuestionService()
        self.session_ttl_seconds = session_ttl_seconds
        self.cooldown_seconds = float(cooldown_seconds)
        self.max_watch_retries = max_watch_retries
        self.clock = clock

    @staticmethod
    def _positive_int(value: Any, field_name: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or value < 1:
            raise ValueError(f"{field_name} must be positive")
        return value

    def _key(self, call_room_id: int) -> str:
        call_room_id = self._positive_int(call_room_id, "callRoomId")
        return f"ai:call:{call_room_id}:topic-session:v1"

    @staticmethod
    def _decode(raw: Any) -> str:
        if isinstance(raw, bytes):
            return raw.decode("utf-8")
        if isinstance(raw, str):
            return raw
        raise RuntimeError("Redis topic session value has an invalid type")

    def _local_manager(self, raw: Any = None) -> InMemoryTopicSessionManager:
        # 저장소만 바꾸고 중복·누적·쿨다운 규칙은 인메모리 구현을 그대로 사용
        manager = InMemoryTopicSessionManager(
            pipeline=self.pipeline,
            cooldown_seconds=self.cooldown_seconds,
            clock=self.clock,
            question_service=self.question_service,
        )
        if raw is not None:
            try:
                state = json.loads(self._decode(raw))
                manager.restore_state(state)
            except (TypeError, ValueError, json.JSONDecodeError) as error:
                raise RuntimeError("Redis topic session state is invalid") from error
        return manager

    @staticmethod
    def _mark_storage(result: dict[str, Any]) -> dict[str, Any]:
        session = result.get("session")
        if isinstance(session, dict):
            session["storage"] = "REDIS"
        return result

    def _update(
        self,
        call_room_id: int,
        child_id: int,
        operation: Callable[[InMemoryTopicSessionManager], dict[str, Any]],
    ) -> dict[str, Any]:
        key = self._key(call_room_id)
        child_id = self._positive_int(child_id, "childId")

        # WATCH 충돌 시 최신 상태를 다시 읽고 제한된 횟수만 재시도
        for _ in range(self.max_watch_retries):
            try:
                with self.redis.pipeline() as transaction:
                    transaction.watch(key)
                    raw = transaction.get(key)
                    manager = self._local_manager(raw)
                    result = operation(manager)
                    state = manager.export_state(call_room_id, child_id)
                    encoded = json.dumps(
                        state,
                        ensure_ascii=False,
                        separators=(",", ":"),
                    )
                    transaction.multi()
                    transaction.set(
                        key,
                        encoded,
                        ex=self.session_ttl_seconds,
                    )
                    transaction.execute()
                    return self._mark_storage(result)
            except WatchError:
                continue
        raise RuntimeError("Redis topic session update conflict")

    def process_event(
        self,
        event: Mapping[str, Any],
        active_interests: Sequence[Mapping[str, Any]],
    ) -> dict[str, Any]:
        """STT 이벤트를 처리하고 Redis 세션 상태를 갱신"""
        self.pipeline.validate_event(event)
        return self._update(
            event["callRoomId"],
            event["childId"],
            lambda manager: manager.process_event(event, active_interests),
        )

    def mark_prompted(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        topic_key: str,
        source_event_id: str,
    ) -> dict[str, Any]:
        """부모 문구 노출 상태와 토픽 쿨다운을 Redis에 저장"""
        return self._update(
            call_room_id,
            child_id,
            lambda manager: manager.mark_prompted(
                call_room_id=call_room_id,
                child_id=child_id,
                prompt_id=prompt_id,
                topic_key=topic_key,
                source_event_id=source_event_id,
            ),
        )

    def record_decision(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        decision_id: str,
        decision: str,
    ) -> dict[str, Any]:
        """부모 응답을 Redis 세션의 해당 prompt에 연결"""
        return self._update(
            call_room_id,
            child_id,
            lambda manager: manager.record_decision(
                call_room_id=call_room_id,
                child_id=child_id,
                prompt_id=prompt_id,
                decision_id=decision_id,
                decision=decision,
            ),
        )

    def _read_manager(self, call_room_id: int) -> InMemoryTopicSessionManager:
        raw = self.redis.get(self._key(call_room_id))
        if raw is None:
            raise ValueError("topic session was not found")
        return self._local_manager(raw)

    def get_snapshot(self, call_room_id: int, child_id: int) -> dict[str, Any]:
        """Redis에 저장된 현재 통화 세션 요약을 조회"""
        manager = self._read_manager(call_room_id)
        snapshot = manager.get_snapshot(call_room_id, child_id)
        snapshot["storage"] = "REDIS"
        return snapshot

    def summarize_interest_candidates(
        self,
        call_room_id: int,
        child_id: int,
    ) -> dict[str, Any]:
        """Redis 세션을 변경하지 않고 통화 후 관심사 후보를 종합"""
        manager = self._read_manager(call_room_id)
        return manager.summarize_interest_candidates(call_room_id, child_id)

    def generate_questions(
        self,
        *,
        call_room_id: int,
        child_id: int,
        prompt_id: str,
        question_set_id: str,
        count: int = 3,
    ) -> dict[str, Any]:
        """생성 질문과 멱등 결과를 Redis 세션에 저장한다."""
        return self._update(
            call_room_id,
            child_id,
            lambda manager: manager.generate_questions(
                call_room_id=call_room_id,
                child_id=child_id,
                prompt_id=prompt_id,
                question_set_id=question_set_id,
                count=count,
            ),
        )

    def delete_session(self, call_room_id: int, child_id: int) -> bool:
        """아이 소유권을 확인한 뒤 Redis 임시 세션을 삭제"""
        key = self._key(call_room_id)
        child_id = self._positive_int(child_id, "childId")
        for _ in range(self.max_watch_retries):
            try:
                with self.redis.pipeline() as transaction:
                    transaction.watch(key)
                    raw = transaction.get(key)
                    if raw is None:
                        transaction.unwatch()
                        return False
                    manager = self._local_manager(raw)
                    manager.get_snapshot(call_room_id, child_id)
                    transaction.multi()
                    transaction.delete(key)
                    transaction.execute()
                    return True
            except WatchError:
                continue
        raise RuntimeError("Redis topic session delete conflict")

    def health_check(self) -> bool:
        """Redis 연결이 요청을 받을 수 있는 상태인지 확인"""
        try:
            return bool(self.redis.ping())
        except RedisError:
            return False
