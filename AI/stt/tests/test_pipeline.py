from __future__ import annotations

import unittest

from AI.stt.bridge import BridgeProcessResult, SttBridgeError
from AI.stt.config import SttAgentSettings, SttBridgeSettings
from AI.stt.pipeline import RealtimeSttPipeline
from AI.stt.vad import Utterance


class FakeSegmenter:
    def __init__(self, utterances: list[Utterance]) -> None:
        self._utterances = utterances

    def accept(self, frame: object) -> Utterance | None:
        del frame
        if not self._utterances:
            return None
        return self._utterances.pop(0)

    def flush(self) -> None:
        return None


class RecordingBridge:
    def __init__(self, fail_first: bool = False) -> None:
        self.fail_first = fail_first
        self.calls: list[dict[str, object]] = []

    async def process_utterance(
        self,
        utterance: Utterance,
        **kwargs: object,
    ) -> BridgeProcessResult:
        del utterance
        self.calls.append(kwargs)
        if self.fail_first and len(self.calls) == 1:
            raise SttBridgeError("temporary failure")
        return BridgeProcessResult(
            delivered=True,
            stt_seconds=0.01,
            backend_seconds=0.01,
            total_seconds=0.02,
            provider_inference_seconds=0.005,
            eligible_topic_count=0,
        )


def test_utterance() -> Utterance:
    return Utterance(
        pcm=bytes(3_200),
        sample_rate=16_000,
        num_channels=1,
        duration_ms=100,
        speech_ms=100,
    )


class RealtimeSttPipelineTest(unittest.IsolatedAsyncioTestCase):
    async def test_processes_in_order_and_isolates_failed_utterance(self) -> None:
        bridge = RecordingBridge(fail_first=True)
        agent_settings = SttAgentSettings(
            livekit_url="ws://localhost:7880",
            livekit_api_key="devkey",
            livekit_api_secret="secret",
            call_room_id=15,
            child_id=7,
        )
        bridge_settings = SttBridgeSettings(
            stt_api_base_url="http://localhost:8001",
            stt_internal_api_key="stt-key",
            backend_api_base_url="http://localhost:8080",
            backend_internal_api_key="backend-key",
        )
        pipeline = RealtimeSttPipeline(
            FakeSegmenter([test_utterance(), test_utterance()]),
            bridge,
            agent_settings,
            bridge_settings,
            session_id="test-session",
        )

        await pipeline.start()
        await pipeline(object())
        await pipeline(object())
        await pipeline.close()

        self.assertEqual(2, len(bridge.calls))
        self.assertEqual(
            [0, 1],
            [call["utterance_index"] for call in bridge.calls],
        )
        self.assertNotEqual(
            bridge.calls[0]["event_id"],
            bridge.calls[1]["event_id"],
        )
        self.assertEqual(
            [15, 15],
            [call["call_room_id"] for call in bridge.calls],
        )
        self.assertEqual(
            [7, 7],
            [call["child_id"] for call in bridge.calls],
        )


if __name__ == "__main__":
    unittest.main()
