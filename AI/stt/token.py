from __future__ import annotations

from datetime import timedelta

from livekit import api

from .config import SttAgentSettings


def issue_agent_token(settings: SttAgentSettings) -> str:
    """지정 통화방 구독만 허용하는 Agent 토큰 발급."""

    return (
        api.AccessToken(
            api_key=settings.livekit_api_key,
            api_secret=settings.livekit_api_secret,
        )
        .with_kind("agent")
        .with_identity(settings.agent_identity)
        .with_name("CallMeBaby STT Agent")
        .with_ttl(timedelta(seconds=settings.token_ttl_seconds))
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=settings.room_name,
                can_publish=False,
                can_subscribe=True,
                can_publish_data=False,
                hidden=True,
            )
        )
        .to_jwt()
    )

