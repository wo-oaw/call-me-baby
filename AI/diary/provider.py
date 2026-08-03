"""OpenAI 호환 모델 호출."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Protocol


DIARY_JSON_SCHEMA = {
    "name": "picture_diary",
    "strict": True,
    "schema": {
        "type": "object",
        "additionalProperties": False,
        "required": ["body"],
        "properties": {
            "body": {"type": "string", "minLength": 1, "maxLength": 500},
        },
    },
}


class DiaryModelProvider(Protocol):
    """모델 제공자 계약"""
    model_name: str
    model_revision: str
    redact_pii: bool

    def generate(self, messages: list[dict[str, str]]) -> str:
        """본문 생성"""
        ...

    def health_check(self) -> bool:
        """모델 상태 확인"""
        ...


@dataclass(frozen=True)
class OpenAICompatibleConfig:
    """모델 호출 설정"""
    base_url: str
    api_key: str
    model: str
    model_revision: str
    timeout_seconds: float = 45.0
    warmup_timeout_seconds: float = 90.0
    temperature: float = 0.1
    max_tokens: int = 256
    json_schema_mode: str = "json_schema"
    provider_mode: str = "local"

    @classmethod
    def from_env(cls) -> "OpenAICompatibleConfig":
        """환경변수 설정 로드"""
        return cls(
            base_url=os.getenv("DIARY_LLM_BASE_URL", "http://127.0.0.1:8080/v1").rstrip("/"),
            api_key=os.getenv("DIARY_LLM_API_KEY", "local-no-key"),
            model=os.getenv("DIARY_LLM_MODEL", "qwen3-4b-instruct-2507-q4_k_m"),
            model_revision=os.getenv("DIARY_LLM_MODEL_REVISION", "Q4_K_M"),
            timeout_seconds=float(os.getenv("DIARY_LLM_TIMEOUT_SECONDS", "45")),
            warmup_timeout_seconds=float(
                os.getenv("DIARY_LLM_WARMUP_TIMEOUT_SECONDS", "90")
            ),
            temperature=float(os.getenv("DIARY_LLM_TEMPERATURE", "0.1")),
            max_tokens=int(os.getenv("DIARY_LLM_MAX_TOKENS", "256")),
            json_schema_mode=os.getenv("DIARY_LLM_JSON_SCHEMA_MODE", "json_schema"),
            provider_mode=os.getenv("DIARY_LLM_PROVIDER_MODE", "local"),
        )


class OpenAICompatibleProvider:
    """OpenAI 호환 모델 제공자"""

    def __init__(self, config: OpenAICompatibleConfig) -> None:
        """모델 제공자 초기화"""
        self.config = config
        self.model_name = config.model
        self.model_revision = config.model_revision
        self.redact_pii = config.provider_mode != "local"

    def _headers(self) -> dict[str, str]:
        """요청 헤더 구성"""
        return {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.config.api_key}",
        }

    def _generate(
        self,
        messages: list[dict[str, str]],
        *,
        timeout_seconds: float,
    ) -> str:
        """모델 API 호출"""
        payload: dict[str, object] = {
            "model": self.config.model,
            "messages": messages,
            "temperature": self.config.temperature,
            "max_tokens": self.config.max_tokens,
            "stream": False,
        }
        if self.config.json_schema_mode == "json_schema":
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": DIARY_JSON_SCHEMA,
            }
        elif self.config.json_schema_mode == "json_object":
            payload["response_format"] = {"type": "json_object"}

        request = urllib.request.Request(
            f"{self.config.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers=self._headers(),
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
                result = json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exception:
            raise RuntimeError("diary model request failed") from exception

        try:
            content = result["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exception:
            raise RuntimeError("diary model returned an invalid response envelope") from exception
        if not isinstance(content, str) or not content.strip():
            raise RuntimeError("diary model returned an empty response")
        return content

    def generate(self, messages: list[dict[str, str]]) -> str:
        """그림일기 본문 생성"""
        return self._generate(messages, timeout_seconds=self.config.timeout_seconds)

    def warmup(self) -> None:
        """모델 워밍업."""
        self._generate(
            [
                {
                    "role": "system",
                    "content": "body만 있는 JSON 객체를 반환하세요.",
                },
                {
                    "role": "user",
                    "content": "body를 준비 완료로 작성하세요.",
                },
            ],
            timeout_seconds=self.config.warmup_timeout_seconds,
        )

    def health_check(self) -> bool:
        """모델 서버 상태 확인"""
        # GMS는 /models 조회를 지원하지 않거나 모델명을 별도 요구할 수 있다.
        # 실제 생성 요청에 사용할 설정이 준비되었는지만 확인하고,
        # 모델 호출 여부는 생성 API에서 판단한다.
        if self.config.provider_mode == "gms":
            return all(
                bool(value)
                for value in (
                    self.config.base_url,
                    self.config.api_key,
                    self.config.model,
                )
            )

        request = urllib.request.Request(
            f"{self.config.base_url}/models",
            headers=self._headers(),
            method="GET",
        )
        try:
            with urllib.request.urlopen(request, timeout=3) as response:
                return 200 <= response.status < 300
        except (urllib.error.URLError, TimeoutError):
            return False
