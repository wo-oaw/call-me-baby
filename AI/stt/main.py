from __future__ import annotations

import asyncio
import logging

from .agent import ChildAudioAgent
from .bridge import SttBridgeClient
from .config import SttAgentSettings, SttBridgeSettings
from .pipeline import RealtimeSttPipeline
from .vad import WebRtcVadSegmenter

logger = logging.getLogger(__name__)


async def run() -> None:
    agent_settings = SttAgentSettings.from_env()
    bridge_settings = SttBridgeSettings.from_env()
    bridge = SttBridgeClient(bridge_settings)
    pipeline = RealtimeSttPipeline(
        WebRtcVadSegmenter(agent_settings),
        bridge,
        agent_settings,
        bridge_settings,
    )
    agent = ChildAudioAgent(
        agent_settings,
        pipeline,
        pipeline.flush,
    )

    await pipeline.start()
    try:
        await agent.run()
    finally:
        try:
            await pipeline.close()
        finally:
            await bridge.aclose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())
