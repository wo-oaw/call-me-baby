from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable

from livekit import rtc

from .config import SttAgentSettings
from .token import issue_agent_token

logger = logging.getLogger(__name__)

AudioFrameHandler = Callable[[rtc.AudioFrame], Awaitable[None]]
AudioStreamEndHandler = Callable[[], Awaitable[None]]


class ChildAudioAgent:
    """아이 microphone track만 선택 구독하고 오디오 프레임 전달."""

    def __init__(
        self,
        settings: SttAgentSettings,
        frame_handler: AudioFrameHandler,
        stream_end_handler: AudioStreamEndHandler | None = None,
        room: rtc.Room | None = None,
    ) -> None:
        self._settings = settings
        self._frame_handler = frame_handler
        self._stream_end_handler = stream_end_handler
        self._room = room or rtc.Room()
        self._stopped = asyncio.Event()
        self._audio_tasks: set[asyncio.Task[None]] = set()

    async def run(self) -> None:
        self._register_room_events()
        token = issue_agent_token(self._settings)

        try:
            await self._room.connect(
                self._settings.livekit_url,
                token,
                options=rtc.RoomOptions(auto_subscribe=False),
            )
            logger.info(
                "STT Agent connected room=%s child_identity=%s",
                self._settings.room_name,
                self._settings.child_identity,
            )
            self._subscribe_existing_tracks()
            await self._stopped.wait()
        finally:
            await self._close_audio_tasks()
            await self._room.disconnect()

    def stop(self) -> None:
        self._stopped.set()

    def is_target_publication(
        self,
        participant: rtc.RemoteParticipant,
        publication: rtc.RemoteTrackPublication,
    ) -> bool:
        return (
            participant.identity == self._settings.child_identity
            and publication.kind == rtc.TrackKind.KIND_AUDIO
            and publication.source == rtc.TrackSource.SOURCE_MICROPHONE
        )

    def _register_room_events(self) -> None:
        @self._room.on("track_published")
        def on_track_published(
            publication: rtc.RemoteTrackPublication,
            participant: rtc.RemoteParticipant,
        ) -> None:
            self._subscribe_if_target(participant, publication)

        @self._room.on("track_subscribed")
        def on_track_subscribed(
            track: rtc.Track,
            publication: rtc.RemoteTrackPublication,
            participant: rtc.RemoteParticipant,
        ) -> None:
            if not self.is_target_publication(participant, publication):
                return
            task = asyncio.create_task(
                self._consume_audio(track),
                name=f"child-audio-{publication.sid}",
            )
            self._audio_tasks.add(task)
            task.add_done_callback(self._audio_tasks.discard)

        @self._room.on("disconnected")
        def on_disconnected(reason: rtc.DisconnectReason) -> None:
            logger.info("STT Agent disconnected reason=%s", reason)
            self._stopped.set()

    def _subscribe_existing_tracks(self) -> None:
        for participant in self._room.remote_participants.values():
            for publication in participant.track_publications.values():
                self._subscribe_if_target(participant, publication)

    def _subscribe_if_target(
        self,
        participant: rtc.RemoteParticipant,
        publication: rtc.RemoteTrackPublication,
    ) -> None:
        if self.is_target_publication(participant, publication):
            publication.set_subscribed(True)

    async def _consume_audio(self, track: rtc.Track) -> None:
        stream = rtc.AudioStream.from_track(
            track=track,
            sample_rate=self._settings.audio_sample_rate,
            num_channels=self._settings.audio_channels,
            frame_size_ms=self._settings.audio_frame_size_ms,
        )
        try:
            async for event in stream:
                await self._frame_handler(event.frame)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Child audio stream failed without raw audio logging")
        finally:
            await stream.aclose()
            if self._stream_end_handler is not None:
                await self._stream_end_handler()

    async def _close_audio_tasks(self) -> None:
        tasks = list(self._audio_tasks)
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
