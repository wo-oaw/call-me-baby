import type { CSSProperties } from "react";
import cameraIcon from "../../assets/parent-video-call/camera.svg";
import microphoneIcon from "../../assets/parent-video-call/microphone.svg";
import { useParticipantMicrophoneLevel } from "../../hooks/useParticipantMicrophoneLevel";

type MediaStatusKind = "microphone" | "camera";

type MediaStatusBadgeProps = {
  enabled: boolean;
  isLocal?: boolean;
  kind: MediaStatusKind;
  label: string;
  className?: string;
};

const MEDIA_STATUS_ICONS: Record<MediaStatusKind, string> = {
  microphone: microphoneIcon,
  camera: cameraIcon,
};

export function MediaStatusBadge({
  enabled,
  isLocal = false,
  kind,
  label,
  className = "",
}: MediaStatusBadgeProps) {
  const microphoneLevel = useParticipantMicrophoneLevel(
    enabled && kind === "microphone",
    isLocal,
  );
  const isSpeaking = microphoneLevel > 0;
  const microphoneStyle = {
    "--call-microphone-level": microphoneLevel,
    "--call-microphone-mask": `url("${microphoneIcon}")`,
  } as CSSProperties;

  return (
    <span
      aria-label={`${label} ${enabled ? "켜짐" : "꺼짐"}`}
      className={`call-media-status-badge is-${kind}${enabled ? " is-on" : " is-off"}${isSpeaking ? " is-speaking" : ""}${className ? ` ${className}` : ""}`}
      role="status"
    >
      {kind === "microphone" ? (
        <span className="call-media-status-microphone" style={microphoneStyle}>
          <img alt="" src={microphoneIcon} />
          <span aria-hidden="true" className="call-media-status-microphone-fill" />
        </span>
      ) : (
        <img alt="" src={MEDIA_STATUS_ICONS[kind]} />
      )}
    </span>
  );
}

type CameraOffPlaceholderProps = {
  className?: string;
  label: string;
  message?: string;
  profileImage?: string | null;
};

export function CameraOffPlaceholder({
  className = "",
  label,
  message = "카메라가 꺼져 있어요",
  profileImage = null,
}: CameraOffPlaceholderProps) {
  return (
    <div className={`livekit-video-fallback call-camera-off-placeholder${className ? ` ${className}` : ""}`}>
      <div aria-hidden="true" className="call-camera-off-avatar">
        {profileImage ? (
          <img src={profileImage} alt="" />
        ) : (
          <span>{label === "나" ? "나" : label.slice(0, 1)}</span>
        )}
      </div>
      <strong>{message}</strong>
    </div>
  );
}
