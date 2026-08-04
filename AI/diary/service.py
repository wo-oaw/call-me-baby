"""그림일기 생성 처리."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from difflib import SequenceMatcher

from pydantic import ValidationError

from .models import (
    DiaryEventExtraction,
    DiaryGenerationData,
    DiaryGenerationRequest,
    ModelDiaryOutput,
)
from .prompt import (
    PIPELINE_PROMPT_VERSION,
    build_event_extraction_prompt,
    build_prompt,
    build_repair_prompt,
)
from .provider import EVENT_EXTRACTION_JSON_SCHEMA, DiaryModelProvider
from .security import fit_to_grid, sanitize_untrusted_text, validate_safe_output
from .speech_quality import select_diary_speech


_JSON_OBJECT = re.compile(r"\{.*\}", re.DOTALL)


class InsufficientChildSpeechError(ValueError):
    """그림일기로 만들 수 있는 아이 발화가 부족함."""


class DiaryEvidenceCheckUnavailableError(RuntimeError):
    """짧은 발화의 사건 근거를 모델에서 확인하지 못함."""


@dataclass(frozen=True)
class GroundingResult:
    """근거 검증 결과."""
    output: ModelDiaryOutput
    filtered_clause_count: int


@dataclass(frozen=True)
class GroundedEvent:
    """아이 발화에 연결된 사건과 문장 생성용 근거."""

    event_id: str
    evidence_utterance_indexes: tuple[int, ...]
    evidence_utterances: tuple[dict[str, object], ...]
    source_text: str
    facts: tuple[dict[str, object], ...]

    def as_prompt_context(self) -> dict[str, object]:
        """프롬프트에 넣을 안전한 사건 컨텍스트."""
        return {
            "eventId": self.event_id,
            "evidenceUtteranceIndexes": list(self.evidence_utterance_indexes),
            "evidenceUtterances": list(self.evidence_utterances),
            "facts": list(self.facts),
        }


class DiaryGenerationService:
    """그림일기 생성 서비스."""

    def __init__(self, provider: DiaryModelProvider) -> None:
        """생성 서비스 초기화."""
        self.provider = provider

    @staticmethod
    def _parse_output(raw: str) -> ModelDiaryOutput:
        """모델 응답 파싱."""
        raw = raw.strip()
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.I)
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            match = _JSON_OBJECT.search(raw)
            if match is None:
                raise ValueError("model output is not JSON")
            payload = json.loads(match.group(0))
        output = ModelDiaryOutput.model_validate(payload)
        body = validate_safe_output(output.body)
        return ModelDiaryOutput(body=body)

    @staticmethod
    def _character_bigrams(text: str) -> set[str]:
        """문자 바이그램 생성."""
        compact = re.sub(r"[^\w]", "", text, flags=re.UNICODE)
        return {compact[index : index + 2] for index in range(len(compact) - 1)}

    @classmethod
    def _grounding_coverage(cls, candidate: str, source: str) -> float:
        """출력 근거 비율 계산."""
        candidate_bigrams = cls._character_bigrams(candidate)
        if not candidate_bigrams:
            return 0.0
        return len(candidate_bigrams & cls._character_bigrams(source)) / len(
            candidate_bigrams
        )

    @staticmethod
    def _normalize_for_comparison(text: str) -> str:
        return re.sub(r"[^\w가-힣]", "", text, flags=re.UNICODE).lower()

    @classmethod
    def _repeats_previous_body(
        cls,
        candidate: str,
        previous_bodies: list[str],
    ) -> bool:
        normalized_candidate = cls._normalize_for_comparison(candidate)
        if not normalized_candidate:
            return False
        for previous in previous_bodies:
            normalized_previous = cls._normalize_for_comparison(previous)
            if not normalized_previous:
                continue
            if normalized_candidate == normalized_previous:
                return True
            if SequenceMatcher(None, normalized_candidate, normalized_previous).ratio() >= 0.90:
                return True
        return False

    @staticmethod
    def _parse_event_extraction(raw: str) -> DiaryEventExtraction:
        """모델의 사건 추출 응답을 파싱한다."""
        raw = raw.strip()
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.I)
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            match = _JSON_OBJECT.search(raw)
            if match is None:
                raise ValueError("event extraction output is not JSON")
            payload = json.loads(match.group(0))
        return DiaryEventExtraction.model_validate(payload)

    @classmethod
    def _ground_event_extraction(
        cls,
        request: DiaryGenerationRequest,
        extraction: DiaryEventExtraction,
    ) -> GroundedEvent | None:
        """추출 결과의 index와 사실을 실제 아이 발화에 연결한다."""
        transcript_by_index = {
            item.utterance_index: item for item in request.transcript
        }
        child_indexes = {
            item.utterance_index
            for item in request.transcript
            if item.speaker == "CHILD"
        }
        candidates: list[GroundedEvent] = []
        for event in extraction.events:
            event_indexes = tuple(
                sorted(set(event.evidence_utterance_indexes) & child_indexes)
            )
            if not event_indexes or set(event.evidence_utterance_indexes) - child_indexes:
                continue
            event_utterances = tuple(
                {
                    "utteranceIndex": index,
                    "quotedText": sanitize_untrusted_text(
                        transcript_by_index[index].text,
                        redact_pii=True,
                    ).text,
                }
                for index in event_indexes
            )
            event_source = " ".join(
                str(item["quotedText"]) for item in event_utterances
            )
            facts: list[dict[str, object]] = []
            for fact in event.facts:
                fact_indexes = tuple(
                    sorted(set(fact.evidence_utterance_indexes) & child_indexes)
                )
                if (
                    not fact_indexes
                    or set(fact.evidence_utterance_indexes) - set(event_indexes)
                ):
                    continue
                fact_text = sanitize_untrusted_text(
                    fact.text,
                    redact_pii=True,
                ).text
                fact_source = " ".join(
                    str(event_utterances[event_indexes.index(index)]["quotedText"])
                    for index in fact_indexes
                )
                if cls._grounding_coverage(fact_text, fact_source) < 0.20:
                    continue
                facts.append(
                    {
                        "factType": fact.fact_type,
                        "text": fact_text,
                        "evidenceUtteranceIndexes": list(fact_indexes),
                    }
                )
            if facts:
                candidates.append(
                    GroundedEvent(
                        event_id=event.event_id,
                        evidence_utterance_indexes=event_indexes,
                        evidence_utterances=event_utterances,
                        source_text=event_source,
                        facts=tuple(facts),
                    )
                )

        if not candidates:
            return None
        for candidate in candidates:
            if candidate.event_id == extraction.selected_event_id:
                return candidate
        return max(
            candidates,
            key=lambda candidate: (
                len(candidate.facts),
                len(candidate.evidence_utterance_indexes),
            ),
        )

    def _extract_event_context(
        self,
        request: DiaryGenerationRequest,
        *,
        required: bool = False,
    ) -> GroundedEvent | None:
        """모델에서 사건을 추출하고 실제 CHILD 발화로 근거를 고정한다."""
        generate_structured = getattr(self.provider, "generate_structured", None)
        if not callable(generate_structured):
            if required:
                raise DiaryEvidenceCheckUnavailableError(
                    "diary evidence checker is unavailable"
                )
            return None
        prompt = build_event_extraction_prompt(
            request,
            redact_pii=self.provider.redact_pii,
        )
        try:
            raw = generate_structured(
                prompt.messages,
                EVENT_EXTRACTION_JSON_SCHEMA,
            )
            extraction = self._parse_event_extraction(raw)
            return self._ground_event_extraction(request, extraction)
        except (
            RuntimeError,
            ValueError,
            ValidationError,
            json.JSONDecodeError,
        ) as exception:
            if required:
                raise DiaryEvidenceCheckUnavailableError(
                    "diary evidence check failed"
                ) from exception
            return None

    @classmethod
    def _ground_output(
        cls,
        request: DiaryGenerationRequest,
        output: ModelDiaryOutput,
        event: GroundedEvent | None = None,
    ) -> GroundingResult:
        """본문 근거 검증."""
        if event is not None:
            source = " ".join(
                [event.source_text]
                + [str(fact["text"]) for fact in event.facts]
            )
            grounding_threshold = 0.55
        else:
            source_parts = [
                sanitize_untrusted_text(item.text, redact_pii=True).text
                for item in request.transcript
            ]
            source_parts.extend(
                sanitize_untrusted_text(topic.topic_name, redact_pii=True).text
                for topic in request.selected_topics
            )
            if request.parent_memo:
                source_parts.append(
                    sanitize_untrusted_text(request.parent_memo, redact_pii=True).text
                )
            source = " ".join(source_parts)
            grounding_threshold = 0.40

        clauses = [
            clause.strip().rstrip(".!?")
            for clause in re.split(r"(?<=[.!?])\s+|[,;]\s*", output.body)
            if clause.strip().rstrip(".!?")
        ]
        grounded_clauses = [
            clause
            for clause in clauses
            if cls._grounding_coverage(clause, source) >= grounding_threshold
        ]
        body = fit_to_grid(". ".join(grounded_clauses) + ("." if grounded_clauses else ""))
        if len(body) < 8:
            raise ValueError("generated body has insufficient grounded content")
        return GroundingResult(
            output=ModelDiaryOutput(body=body),
            filtered_clause_count=len(clauses) - len(grounded_clauses),
        )

    @staticmethod
    def _fallback(request: DiaryGenerationRequest) -> ModelDiaryOutput:
        """근거 기반 폴백 생성."""
        topic = None
        if request.selected_topics:
            topic = sanitize_untrusted_text(
                request.selected_topics[0].topic_name,
                redact_pii=True,
            ).text
        child_texts = [
            sanitize_untrusted_text(item.text, redact_pii=True).text
            for item in request.transcript
            if item.speaker == "CHILD"
        ]
        evidence = " ".join(text for text in child_texts if text)[:220]
        variation_prefixes = [
            "오늘 통화에서 ",
            "오늘 아이가 들려준 이야기는 ",
            "오늘 가장 기억에 남은 장면은 ",
            "오늘 아이가 보여준 모습은 ",
        ]
        variation_prefix = variation_prefixes[
            request.generation_attempt % len(variation_prefixes)
        ]
        if topic:
            prefix = f"오늘 통화에서 {topic} 이야기를 했다. "
        else:
            prefix = "오늘 통화에서 있었던 이야기를 떠올렸다. "
        if request.generation_attempt > 0:
            prefix = variation_prefix + prefix
        body = fit_to_grid(prefix + evidence)
        if len(body) < 20:
            body = "오늘 통화에서 내가 기억하는 이야기를 들려주었다."
        return ModelDiaryOutput(body=body)

    def generate(self, request: DiaryGenerationRequest) -> DiaryGenerationData:
        """그림일기 생성."""
        started = time.perf_counter()
        speech = select_diary_speech(request.transcript)
        if not speech.has_child_speech:
            raise InsufficientChildSpeechError(
                "no usable child speech remains after repetition filtering"
            )

        filtered_request = request.model_copy(
            update={"transcript": list(speech.transcript)}
        )
        event = self._extract_event_context(
            filtered_request,
            required=speech.is_short,
        )
        if speech.is_short and event is None:
            raise InsufficientChildSpeechError(
                "short child speech contains no grounded diary event"
            )

        prompt = build_prompt(
            filtered_request,
            redact_pii=self.provider.redact_pii,
            event_context=event.as_prompt_context() if event else None,
        )
        output: ModelDiaryOutput | None = None
        fallback_used = False
        filtered_clause_count = 0

        try:
            raw = self.provider.generate(prompt.messages)
            try:
                grounded = self._ground_output(
                    filtered_request,
                    self._parse_output(raw),
                    event,
                )
                if self._repeats_previous_body(
                    grounded.output.body,
                    filtered_request.previous_bodies,
                ):
                    raise ValueError("generated body repeats a previous diary")
            except (ValueError, ValidationError, json.JSONDecodeError):
                repaired = self.provider.generate(
                    build_repair_prompt(
                        prompt.messages,
                        raw,
                        filtered_request.previous_bodies,
                    )
                )
                grounded = self._ground_output(
                    filtered_request,
                    self._parse_output(repaired),
                    event,
                )
                if self._repeats_previous_body(
                    grounded.output.body,
                    filtered_request.previous_bodies,
                ):
                    raise ValueError("repaired body repeats a previous diary")
            output = grounded.output
            filtered_clause_count = grounded.filtered_clause_count
        except (RuntimeError, ValueError, ValidationError, json.JSONDecodeError):
            output = self._fallback(filtered_request)
            fallback_used = True

        latency_ms = round((time.perf_counter() - started) * 1000)
        return DiaryGenerationData(
            requestId=filtered_request.request_id,
            body=output.body,
            modelName=self.provider.model_name,
            modelRevision=self.provider.model_revision,
            promptVersion=PIPELINE_PROMPT_VERSION,
            safetyStatus="FALLBACK" if fallback_used else "PASSED",
            fallbackUsed=fallback_used,
            injectionSignalsDetected=prompt.injection_signals,
            groundingFilteredClauseCount=filtered_clause_count,
            latencyMs=latency_ms,
        )
