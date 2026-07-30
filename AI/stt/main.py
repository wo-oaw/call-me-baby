from __future__ import annotations

import asyncio
import logging

from livekit import rtc

from .agent import ChildAudioAgent
from .config import SttAgentSettings
from .vad import Utterance, WebRtcVadSegmenter

logger = logging.getLogger(__name__)


class VadFrameHandler:
    """오디오 프레임을 VAD에 전달하고 발화 종료 메타데이터 기록."""

    def __init__(self, segmenter: WebRtcVadSegmenter) -> None:
        self._segmenter = segmenter

    async def __call__(self, frame: rtc.AudioFrame) -> None:
        utterance = self._segmenter.accept(frame)
        if utterance is not None:
            self._log_utterance(utterance)

    async def flush(self) -> None:
        utterance = self._segmenter.flush()
        if utterance is not None:
            self._log_utterance(utterance)

    @staticmethod
    def _log_utterance(utterance: Utterance) -> None:
        logger.info(
            "Child utterance detected duration_ms=%d speech_ms=%d",
            utterance.duration_ms,
            utterance.speech_ms,
        )


async def run() -> None:
    settings = SttAgentSettings.from_env()
    frame_handler = VadFrameHandler(WebRtcVadSegmenter(settings))
    agent = ChildAudioAgent(settings, frame_handler, frame_handler.flush)
    await agent.run()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())
