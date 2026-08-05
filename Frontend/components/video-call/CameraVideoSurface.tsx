import {
  VideoTrack,
  type TrackReference,
} from "@livekit/components-react";
import { useEffect, useRef, useState } from "react";
import { CameraOffPlaceholder } from "./ParentMediaStatus";
import type { CameraTransition } from "./useCameraToggle";

type CameraVideoSurfaceProps = {
  cameraEnabled: boolean;
  label: string;
  participantType: "local" | "remote";
  profileImage?: string | null;
  trackRef?: TrackReference;
  transition?: CameraTransition;
};

export function CameraVideoSurface({
  cameraEnabled,
  label,
  participantType,
  profileImage = null,
  trackRef,
  transition = null,
}: CameraVideoSurfaceProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [frameReady, setFrameReady] = useState(false);
  const trackSid = trackRef?.publication.trackSid;

  useEffect(() => {
    if (!cameraEnabled) {
      setFrameReady(false);
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    setFrameReady(false);
    const frameCallbackVideo = video as HTMLVideoElement & {
      requestVideoFrameCallback?: HTMLVideoElement["requestVideoFrameCallback"];
      cancelVideoFrameCallback?: HTMLVideoElement["cancelVideoFrameCallback"];
    };
    if (typeof frameCallbackVideo.requestVideoFrameCallback === "function") {
      const callbackId = frameCallbackVideo.requestVideoFrameCallback(() => {
        setFrameReady(true);
      });
      return () => frameCallbackVideo.cancelVideoFrameCallback?.(callbackId);
    }

    if (
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      !video.paused
    ) {
      setFrameReady(true);
    }
  }, [cameraEnabled, trackSid]);

  const logVideoEvent = (
    eventName: "loadedmetadata" | "playing",
    video: HTMLVideoElement,
  ) => {
    // Hidden call modes also retain their video element. Log only the visible
    // surface to avoid duplicate diagnostics for a single camera transition.
    if (video.getClientRects().length === 0) return;

    console.log(`[camera] video ${eventName}`, {
      participant: participantType,
      timestamp: performance.now(),
      trackExists: Boolean(trackRef?.publication.track),
      trackMuted: trackRef?.publication.isMuted ?? true,
      trackSid: trackRef?.publication.trackSid ?? null,
      readyState: video.readyState,
    });
  };

  const overlayMessage =
    transition === "enabling"
      ? "카메라 켜는 중..."
      : transition === "disabling" || !cameraEnabled
        ? "카메라가 꺼져 있어요"
        : !frameReady
          ? "카메라 켜는 중..."
          : null;

  return (
    <div
      className="livekit-video-surface"
      data-participant-identity={trackRef?.participant.identity}
      data-livekit-video-slot={participantType}
    >
      {trackRef && (
        <VideoTrack
          className="camera-video--mirrored"
          onLoadedMetadata={(event) => {
            logVideoEvent("loadedmetadata", event.currentTarget);
          }}
          onPlaying={(event) => {
            setFrameReady(true);
            logVideoEvent("playing", event.currentTarget);
          }}
          ref={videoRef}
          trackRef={trackRef}
        />
      )}
      {overlayMessage && (
        <CameraOffPlaceholder
          className="livekit-video-overlay"
          label={label}
          message={overlayMessage}
          profileImage={profileImage}
        />
      )}
    </div>
  );
}
