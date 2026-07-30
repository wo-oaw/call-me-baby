import os
import unittest
from unittest.mock import patch

from AI.stt.config import SttAgentSettings


class SttAgentSettingsTest(unittest.TestCase):
    def test_builds_room_and_participant_identities(self) -> None:
        settings = SttAgentSettings(
            livekit_url="ws://localhost:7880",
            livekit_api_key="devkey",
            livekit_api_secret="secret",
            call_room_id=15,
            child_id=7,
        )

        self.assertEqual("call-room-15", settings.room_name)
        self.assertEqual("child-7-room-15", settings.child_identity)
        self.assertEqual("ai-agent-7-room-15", settings.agent_identity)

    def test_rejects_non_websocket_url(self) -> None:
        with self.assertRaisesRegex(ValueError, "ws or wss"):
            SttAgentSettings(
                livekit_url="https://localhost:7880",
                livekit_api_key="devkey",
                livekit_api_secret="secret",
                call_room_id=15,
                child_id=7,
            )

    def test_reads_required_environment(self) -> None:
        environment = {
            "LIVEKIT_URL": "wss://livekit.example.com",
            "LIVEKIT_API_KEY": "key",
            "LIVEKIT_API_SECRET": "secret",
            "STT_CALL_ROOM_ID": "21",
            "STT_CHILD_ID": "8",
        }
        with patch.dict(os.environ, environment, clear=True):
            settings = SttAgentSettings.from_env()

        self.assertEqual(21, settings.call_room_id)
        self.assertEqual(8, settings.child_id)
        self.assertEqual(16_000, settings.audio_sample_rate)


if __name__ == "__main__":
    unittest.main()

