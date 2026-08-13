import { useRoomContext } from "@livekit/components-react";
import microphoneIcon from "../../assets/parent-video-call/microphone.svg";
import { useCameraToggle } from "./useCameraToggle";
import { useMicrophoneToggle } from "./useMicrophoneToggle";

export type CallMode = "call" | "drawing" | "stickers";

type CallControlsProps = {
  mode: CallMode;
  onModeChange: (mode: CallMode) => void;
  onBeforeEnd?: () => Promise<void>;
  onEnd: () => void;
};

function MicIcon() {
  return (
    <span
      aria-hidden="true"
      className="livekit-control-microphone-icon"
      style={{
        WebkitMaskImage: `url("${microphoneIcon}")`,
        maskImage: `url("${microphoneIcon}")`,
      }}
    />
  );
}

function CameraIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <rect height="12" rx="3" stroke="currentColor" strokeWidth="1.8" width="12" x="3" y="6" />
      <path d="m15 10 5-2v8l-5-2" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function CallControl({
  active,
  ariaDisabled = false,
  label,
  onClick,
  icon,
}: {
  active: boolean;
  ariaDisabled?: boolean;
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      aria-disabled={ariaDisabled}
      aria-label={`${label} ${active ? "끄기" : "켜기"}`}
      aria-pressed={active}
      className={`livekit-control${active ? " is-active" : " is-off"}${ariaDisabled ? " is-pending" : ""}`}
      onClick={onClick}
      type="button"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function CallControls({
  mode,
  onBeforeEnd,
  onModeChange,
  onEnd,
}: CallControlsProps) {
  const room = useRoomContext();
  const microphone = useMicrophoneToggle();
  const camera = useCameraToggle();

  const disconnect = async () => {
    await onBeforeEnd?.();
    await room.disconnect();
    onEnd();
  };

  return (
    <nav aria-label="통화 제어" className="livekit-controls">
      <CallControl
        active={microphone.enabled}
        ariaDisabled={microphone.pending}
        icon={<MicIcon />}
        label="마이크"
        onClick={() => void microphone.toggle().catch(() => undefined)}
      />
      <CallControl
        active={camera.enabled}
        ariaDisabled={camera.pending}
        icon={<CameraIcon />}
        label="카메라"
        onClick={() => void camera.toggle().catch(() => undefined)}
      />
      <button
        aria-pressed={mode === "drawing"}
        className={`livekit-control livekit-tool-control${mode === "drawing" ? " is-selected" : ""}`}
        onClick={() => onModeChange(mode === "drawing" ? "call" : "drawing")}
        type="button"
      >
        <span aria-hidden="true">✎</span>
        <span>그림판</span>
      </button>
      <button
        aria-pressed={mode === "stickers"}
        className={`livekit-control livekit-tool-control${mode === "stickers" ? " is-selected" : ""}`}
        onClick={() => onModeChange(mode === "stickers" ? "call" : "stickers")}
        type="button"
      >
        <span aria-hidden="true">✦</span>
        <span>스티커</span>
      </button>
      <button
        className="livekit-control livekit-end-control"
        onClick={() => void disconnect()}
        type="button"
      >
        <span aria-hidden="true">×</span>
        <span>통화 종료</span>
      </button>
    </nav>
  );
}
