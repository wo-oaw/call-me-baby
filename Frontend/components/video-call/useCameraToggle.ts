import { useLocalParticipant, useTracks } from "@livekit/components-react";
import { useCallback, useRef, useState } from "react";
import { Track } from "livekit-client";

import { withMediaToggleTimeout } from "./mediaToggleTimeout";

export type CameraTransition = "enabling" | "disabling" | null;

function readCameraState(
  localParticipant: ReturnType<typeof useLocalParticipant>["localParticipant"],
) {
  const publication = localParticipant.getTrackPublication(Track.Source.Camera);
  const trackExists = Boolean(publication?.track);
  const trackMuted = publication?.isMuted ?? true;
  const enabled =
    localParticipant.isCameraEnabled && trackExists && !trackMuted;

  return {
    enabled,
    publication,
    trackExists,
    trackMuted,
    trackSid: publication?.trackSid ?? null,
  };
}

export function useCameraToggle() {
  const { localParticipant } = useLocalParticipant();
  // Subscribe to LiveKit publication and mute events so UI state is derived from
  // the actual camera track instead of a separate boolean.
  useTracks([Track.Source.Camera], { onlySubscribed: false });
  const [transition, setTransition] = useState<CameraTransition>(null);
  const toggleInFlightRef = useRef(false);
  const cameraState = readCameraState(localParticipant);

  const toggle = useCallback(async (): Promise<boolean | null> => {
    if (toggleInFlightRef.current) return null;

    const before = readCameraState(localParticipant);
    const requestedEnabled = !before.enabled;
    const clickedAt = performance.now();

    console.log("[camera] toggle clicked", {
      requestedEnabled,
      currentEnabled: localParticipant.isCameraEnabled,
      timestamp: clickedAt,
    });

    toggleInFlightRef.current = true;
    setTransition(requestedEnabled ? "enabling" : "disabling");
    const startedAt = performance.now();

    console.log("[camera] setCameraEnabled started", {
      requestedEnabled,
      currentEnabled: localParticipant.isCameraEnabled,
      timestamp: startedAt,
      trackExists: before.trackExists,
      trackMuted: before.trackMuted,
      trackSid: before.trackSid,
    });

    try {
      await withMediaToggleTimeout(
        localParticipant.setCameraEnabled(requestedEnabled),
        "setCameraEnabled",
      );
      const after = readCameraState(localParticipant);
      const elapsedMs = performance.now() - startedAt;

      if (after.enabled !== requestedEnabled) {
        throw new Error("LiveKit 카메라 Track 상태가 요청한 상태와 일치하지 않습니다.");
      }

      console.log("[camera] setCameraEnabled completed", {
        requestedEnabled,
        actualEnabled: after.enabled,
        elapsedMs,
        errorOccurred: false,
        trackExists: after.trackExists,
        trackMuted: after.trackMuted,
        trackSid: after.trackSid,
      });

      return after.enabled;
    } catch (error) {
      const after = readCameraState(localParticipant);

      console.error("[camera] setCameraEnabled failed", {
        requestedEnabled,
        actualEnabled: after.enabled,
        elapsedMs: performance.now() - startedAt,
        errorOccurred: true,
        trackExists: after.trackExists,
        trackMuted: after.trackMuted,
        trackSid: after.trackSid,
        error,
      });
      throw error;
    } finally {
      toggleInFlightRef.current = false;
      setTransition(null);
    }
  }, [localParticipant]);

  return {
    enabled: cameraState.enabled,
    pending: transition !== null,
    toggle,
    transition,
  };
}
