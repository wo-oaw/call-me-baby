import unittest
from types import SimpleNamespace

from livekit import rtc

from AI.stt.agent import ChildAudioAgent
from AI.stt.config import SttAgentSettings


async def ignore_frame(frame: rtc.AudioFrame) -> None:
    del frame


class ChildAudioAgentTest(unittest.TestCase):
    def setUp(self) -> None:
        self.agent = ChildAudioAgent(
            SttAgentSettings(
                livekit_url="ws://localhost:7880",
                livekit_api_key="devkey",
                livekit_api_secret="secret",
                call_room_id=15,
                child_id=7,
            ),
            ignore_frame,
            room=SimpleNamespace(),
        )

    def test_accepts_only_child_microphone_audio(self) -> None:
        child = SimpleNamespace(identity="child-7-room-15")
        microphone = SimpleNamespace(
            kind=rtc.TrackKind.KIND_AUDIO,
            source=rtc.TrackSource.SOURCE_MICROPHONE,
        )

        self.assertTrue(self.agent.is_target_publication(child, microphone))

    def test_rejects_parent_and_non_microphone_tracks(self) -> None:
        parent = SimpleNamespace(identity="parent-3-room-15")
        child = SimpleNamespace(identity="child-7-room-15")
        microphone = SimpleNamespace(
            kind=rtc.TrackKind.KIND_AUDIO,
            source=rtc.TrackSource.SOURCE_MICROPHONE,
        )
        camera = SimpleNamespace(
            kind=rtc.TrackKind.KIND_VIDEO,
            source=rtc.TrackSource.SOURCE_CAMERA,
        )

        self.assertFalse(self.agent.is_target_publication(parent, microphone))
        self.assertFalse(self.agent.is_target_publication(child, camera))


if __name__ == "__main__":
    unittest.main()
