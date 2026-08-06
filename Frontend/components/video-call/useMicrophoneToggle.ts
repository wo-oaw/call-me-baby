import { useLocalParticipant, useTracks } from "@livekit/components-react";
import { useCallback, useRef, useState } from "react";
import { Track } from "livekit-client";

import { withMediaToggleTimeout } from "./mediaToggleTimeout";

function readMicrophoneState(
  localParticipant: ReturnType<typeof useLocalParticipant>["localParticipant"],
) {
  const publication = localParticipant.getTrackPublication(
    Track.Source.Microphone,
  );
  const localTrack = publication?.track;
  const mediaStreamTrack = localTrack?.mediaStreamTrack;
  const trackExists = Boolean(localTrack);
  const trackMuted = publication?.isMuted ?? true;
  const readyState = mediaStreamTrack?.readyState ?? null;
  const enabled =
    localParticipant.isMicrophoneEnabled &&
    trackExists &&
    !trackMuted &&
    readyState !== "ended";

  return {
    enabled,
    localTrack,
    mediaStreamTrack,
    mediaTrackId: mediaStreamTrack?.id ?? null,
    readyState,
    trackExists,
    trackMuted,
    trackSid: publication?.trackSid ?? null,
  };
}

export function useMicrophoneToggle() {
  const { localParticipant } = useLocalParticipant();
  // Re-render from LiveKit publication/mute events instead of maintaining a
  // separate optimistic microphone state.
  useTracks([Track.Source.Microphone], { onlySubscribed: false });
  const [pending, setPending] = useState(false);
  const toggleInFlightRef = useRef(false);
  const lastStoppedMediaTrackIdRef = useRef<string | null>(null);
  const microphoneState = readMicrophoneState(localParticipant);

  const toggle = useCallback(async (): Promise<boolean | null> => {
    if (toggleInFlightRef.current) return null;

    const before = readMicrophoneState(localParticipant);
    const requestedEnabled = !before.enabled;
    const clickedAt = performance.now();

    console.log("[microphone] toggle clicked", {
      requestedEnabled,
      currentEnabled: before.enabled,
      timestamp: clickedAt,
      trackExists: before.trackExists,
      trackMuted: before.trackMuted,
      readyState: before.readyState,
    });

    toggleInFlightRef.current = true;
    setPending(true);
    const startedAt = performance.now();

    try {
      if (requestedEnabled) {
        console.log("[microphone] setMicrophoneEnabled started", {
          requestedEnabled,
          timestamp: startedAt,
        });

        await withMediaToggleTimeout(
          localParticipant.setMicrophoneEnabled(true),
          "setMicrophoneEnabled",
        );

        const after = readMicrophoneState(localParticipant);
        const elapsedMs = performance.now() - startedAt;
        const isNewTrack =
          lastStoppedMediaTrackIdRef.current === null ||
          after.mediaTrackId !== lastStoppedMediaTrackIdRef.current;

        if (!after.enabled || after.readyState !== "live") {
          throw new Error(
            "LiveKit microphone track was not newly created and published.",
          );
        }
        if (!isNewTrack) {
          // 일부 환경(특히 윈도우)은 직전에 중지한 트랙과 같은 id를 재사용할 수 있다.
          // 마이크가 실제로 켜졌다면 실패로 취급하지 않는다.
          console.warn("[microphone] toggle reused the previous media track id", {
            mediaTrackId: after.mediaTrackId,
          });
        }

        console.log("[microphone] setMicrophoneEnabled completed", {
          requestedEnabled,
          actualEnabled: after.enabled,
          elapsedMs,
          errorOccurred: false,
          isNewTrack,
          mediaTrackId: after.mediaTrackId,
          previousMediaTrackId: lastStoppedMediaTrackIdRef.current,
          readyState: after.readyState,
          trackExists: after.trackExists,
          trackMuted: after.trackMuted,
          trackSid: after.trackSid,
        });

        return after.enabled;
      }

      const trackToStop = before.localTrack;
      const mediaStreamTrackToStop = before.mediaStreamTrack;

      console.log("[microphone] unpublishTrack started", {
        requestedEnabled,
        timestamp: startedAt,
        mediaTrackId: before.mediaTrackId,
        readyState: before.readyState,
        trackSid: before.trackSid,
      });

      if (trackToStop) {
        await withMediaToggleTimeout(
          localParticipant.unpublishTrack(trackToStop, true),
          "unpublishTrack",
        );
      }

      const after = readMicrophoneState(localParticipant);
      const elapsedMs = performance.now() - startedAt;
      const stoppedReadyState = mediaStreamTrackToStop?.readyState ?? null;
      lastStoppedMediaTrackIdRef.current = before.mediaTrackId;

      if (after.enabled || stoppedReadyState !== "ended") {
        throw new Error(
          "LiveKit microphone track was not fully unpublished and stopped.",
        );
      }

      console.log("[microphone] unpublishTrack completed", {
        requestedEnabled,
        actualEnabled: after.enabled,
        elapsedMs,
        errorOccurred: false,
        mediaTrackId: before.mediaTrackId,
        readyState: stoppedReadyState,
        trackExists: after.trackExists,
        trackMuted: after.trackMuted,
        trackSid: after.trackSid,
      });

      return after.enabled;
    } catch (error) {
      const after = readMicrophoneState(localParticipant);

      console.error("[microphone] toggle failed", {
        requestedEnabled,
        actualEnabled: after.enabled,
        elapsedMs: performance.now() - startedAt,
        errorOccurred: true,
        mediaTrackId: after.mediaTrackId,
        readyState: after.readyState,
        trackExists: after.trackExists,
        trackMuted: after.trackMuted,
        trackSid: after.trackSid,
        error,
      });
      throw error;
    } finally {
      toggleInFlightRef.current = false;
      setPending(false);
    }
  }, [localParticipant]);

  return {
    enabled: microphoneState.enabled,
    pending,
    toggle,
  };
}

export function useRemoteMicrophoneEnabled(participantIdentity?: string) {
  const microphoneTracks = useTracks([Track.Source.Microphone], {
    onlySubscribed: false,
  });
  const microphoneTrack = microphoneTracks.find(
    ({ participant }) =>
      !participant.isLocal &&
      (!participantIdentity || participant.identity === participantIdentity),
  );

  return Boolean(
    microphoneTrack?.publication.track &&
      microphoneTrack.publication.track.mediaStreamTrack.readyState !== "ended" &&
      !microphoneTrack.publication.isMuted &&
      microphoneTrack.participant.isMicrophoneEnabled,
  );
}
