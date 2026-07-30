import unittest

import jwt

from AI.stt.config import SttAgentSettings
from AI.stt.token import issue_agent_token


class AgentTokenTest(unittest.TestCase):
    def test_issues_room_scoped_subscribe_only_token(self) -> None:
        settings = SttAgentSettings(
            livekit_url="ws://localhost:7880",
            livekit_api_key="devkey",
            livekit_api_secret="test-secret-at-least-long-enough",
            call_room_id=15,
            child_id=7,
        )

        token = issue_agent_token(settings)
        claims = jwt.decode(
            token,
            settings.livekit_api_secret,
            algorithms=["HS256"],
            issuer=settings.livekit_api_key,
        )

        self.assertEqual(settings.agent_identity, claims["sub"])
        self.assertEqual("agent", claims["kind"])
        self.assertEqual(settings.room_name, claims["video"]["room"])
        self.assertTrue(claims["video"]["roomJoin"])
        self.assertTrue(claims["video"]["canSubscribe"])
        self.assertFalse(claims["video"]["canPublish"])
        self.assertFalse(claims["video"]["canPublishData"])
        self.assertTrue(claims["video"]["hidden"])


if __name__ == "__main__":
    unittest.main()
