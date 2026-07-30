from __future__ import annotations

import asyncio
import logging

from livekit import rtc

from .agent import ChildAudioAgent
from .config import SttAgentSettings


async def discard_until_vad_is_connected(frame: rtc.AudioFrame) -> None:
    """VAD 연결 전 프레임 수신 경로만 검증."""

    del frame


async def run() -> None:
    settings = SttAgentSettings.from_env()
    agent = ChildAudioAgent(settings, discard_until_vad_is_connected)
    await agent.run()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())

