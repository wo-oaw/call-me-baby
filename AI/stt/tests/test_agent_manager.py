from __future__ import annotations

import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from AI.stt.agent_manager import SttAgentManagerSettings, create_app


API_KEY = "test-stt-agent-manager-key-32-characters"
AUTH_HEADERS = {"X-Internal-Api-Key": API_KEY}


class FakeProcess:
    """테스트용 Agent 프로세스"""

    def __init__(self, pid: int) -> None:
        self.pid = pid
        self.returncode: int | None = None
        self._finished = asyncio.Event()

    async def wait(self) -> int:
        """프로세스 종료 대기"""
        await self._finished.wait()
        return self.returncode or 0

    def send_signal(self, _signal: int) -> None:
        """정상 종료 신호 처리"""
        self.returncode = -15
        self._finished.set()

    def kill(self) -> None:
        """강제 종료 처리"""
        self.returncode = -9
        self._finished.set()


class SttAgentManagerTest(unittest.TestCase):
    """STT Agent Manager API 테스트"""

    def setUp(self) -> None:
        """Manager 테스트 환경 구성"""
        settings = SttAgentManagerSettings(internal_api_key=API_KEY)
        self.process = FakeProcess(pid=4321)
        self.spawn_patch = patch(
            "AI.stt.agent_manager.asyncio.create_subprocess_exec",
            new=AsyncMock(return_value=self.process),
        )
        self.spawn = self.spawn_patch.start()
        self.client_context = TestClient(create_app(settings))
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        """Manager 테스트 환경 정리"""
        self.client_context.__exit__(None, None, None)
        self.spawn_patch.stop()

    def test_same_call_room_and_child_returns_running_agent(self) -> None:
        """동일 Agent 시작 요청 멱등성 확인"""
        first = self.client.post(
            "/internal/stt-agents",
            headers=AUTH_HEADERS,
            json={"callRoomId": 31, "childId": 7},
        )
        second = self.client.post(
            "/internal/stt-agents",
            headers=AUTH_HEADERS,
            json={"callRoomId": 31, "childId": 7},
        )

        self.assertEqual(200, first.status_code)
        self.assertEqual(200, second.status_code)
        self.assertFalse(first.json()["data"]["alreadyRunning"])
        self.assertTrue(second.json()["data"]["alreadyRunning"])
        self.spawn.assert_awaited_once()

    def test_different_child_for_running_call_room_is_rejected(self) -> None:
        """통화방 아이 식별자 충돌 차단"""
        self.client.post(
            "/internal/stt-agents",
            headers=AUTH_HEADERS,
            json={"callRoomId": 31, "childId": 7},
        )

        response = self.client.post(
            "/internal/stt-agents",
            headers=AUTH_HEADERS,
            json={"callRoomId": 31, "childId": 8},
        )

        self.assertEqual(409, response.status_code)
        self.assertEqual("STT_AGENT_CHILD_MISMATCH", response.json()["error"]["code"])
        self.spawn.assert_awaited_once()

    def test_running_agent_is_listed_and_stopped(self) -> None:
        """실행 Agent 조회와 종료 확인"""
        self.client.post(
            "/internal/stt-agents",
            headers=AUTH_HEADERS,
            json={"callRoomId": 31, "childId": 7},
        )

        active = self.client.get("/internal/stt-agents", headers=AUTH_HEADERS)
        stopped = self.client.post(
            "/internal/stt-agents/31/stop",
            headers=AUTH_HEADERS,
        )
        ready = self.client.get("/health/ready")

        self.assertEqual(31, active.json()["data"]["items"][0]["callRoomId"])
        self.assertTrue(stopped.json()["data"]["stopped"])
        self.assertEqual(0, ready.json()["data"]["activeAgents"])


if __name__ == "__main__":
    unittest.main()
