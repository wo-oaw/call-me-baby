import cameraIcon from "../../assets/parent-video-call/camera.svg";
import microphoneIcon from "../../assets/parent-video-call/microphone.svg";

type MediaStatusKind = "microphone" | "camera";

type MediaStatusBadgeProps = {
  enabled: boolean;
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
  kind,
  label,
  className = "",
}: MediaStatusBadgeProps) {
  return (
    <span
      aria-label={`${label} ${enabled ? "켜짐" : "꺼짐"}`}
      className={`call-media-status-badge is-${kind}${enabled ? " is-on" : " is-off"}${className ? ` ${className}` : ""}`}
      role="status"
    >
      <img alt="" src={MEDIA_STATUS_ICONS[kind]} />
    </span>
  );
}

type CameraOffPlaceholderProps = {
  label: string;
  profileImage?: string | null;
};

export function CameraOffPlaceholder({
  label,
  profileImage = null,
}: CameraOffPlaceholderProps) {
  return (
    <div className="livekit-video-fallback call-camera-off-placeholder">
      <div aria-hidden="true" className="call-camera-off-avatar">
        {profileImage ? (
          <img src={profileImage} alt="" />
        ) : (
          <span>{label === "나" ? "나" : label.slice(0, 1)}</span>
        )}
      </div>
      <strong>카메라가 꺼져 있어요</strong>
    </div>
  );
}
