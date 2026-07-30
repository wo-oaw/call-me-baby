"""그림일기 생성 처리."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass

from pydantic import ValidationError

from .models import (
    DiaryGenerationData,
    DiaryGenerationRequest,
    ModelDiaryOutput,
)
from .prompt import PROMPT_VERSION, build_prompt, build_repair_prompt
from .provider import DiaryModelProvider
from .security import fit_to_grid, sanitize_untrusted_text, validate_safe_output


_JSON_OBJECT = re.compile(r"\{.*\}", re.DOTALL)


@dataclass(frozen=True)
class GroundingResult:
    """근거 검증 결과."""
    output: ModelDiaryOutput
    filtered_clause_count: int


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

    @classmethod
    def _ground_output(
        cls,
        request: DiaryGenerationRequest,
        output: ModelDiaryOutput,
    ) -> GroundingResult:
        """본문 근거 검증."""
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

        clauses = [
            clause.strip().rstrip(".!?")
            for clause in re.split(r"(?<=[.!?])\s+|[,;]\s*", output.body)
            if clause.strip().rstrip(".!?")
        ]
        grounded_clauses = [
            clause
            for clause in clauses
            if cls._grounding_coverage(clause, source) >= 0.40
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
        if topic:
            prefix = f"오늘 통화에서 {topic} 이야기를 했다. "
        else:
            prefix = "오늘 통화에서 있었던 이야기를 떠올렸다. "
        body = fit_to_grid(prefix + evidence)
        if len(body) < 20:
            body = "오늘 통화에서 내가 기억하는 이야기를 들려주었다."
        return ModelDiaryOutput(body=body)

    def generate(self, request: DiaryGenerationRequest) -> DiaryGenerationData:
        """그림일기 생성."""
        started = time.perf_counter()
        prompt = build_prompt(request, redact_pii=self.provider.redact_pii)
        output: ModelDiaryOutput | None = None
        fallback_used = False
        filtered_clause_count = 0

        try:
            raw = self.provider.generate(prompt.messages)
            try:
                grounded = self._ground_output(request, self._parse_output(raw))
            except (ValueError, ValidationError, json.JSONDecodeError):
                repaired = self.provider.generate(build_repair_prompt(prompt.messages, raw))
                grounded = self._ground_output(request, self._parse_output(repaired))
            output = grounded.output
            filtered_clause_count = grounded.filtered_clause_count
        except (RuntimeError, ValueError, ValidationError, json.JSONDecodeError):
            output = self._fallback(request)
            fallback_used = True

        latency_ms = round((time.perf_counter() - started) * 1000)
        return DiaryGenerationData(
            requestId=request.request_id,
            body=output.body,
            modelName=self.provider.model_name,
            modelRevision=self.provider.model_revision,
            promptVersion=PROMPT_VERSION,
            safetyStatus="FALLBACK" if fallback_used else "PASSED",
            fallbackUsed=fallback_used,
            injectionSignalsDetected=prompt.injection_signals,
            groundingFilteredClauseCount=filtered_clause_count,
            latencyMs=latency_ms,
        )
