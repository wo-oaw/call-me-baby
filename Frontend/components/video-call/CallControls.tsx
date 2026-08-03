import {
  useRoomContext,
  useTrackToggle,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { MicrophoneLevelIcon } from "../common/MicrophoneLevelIcon";
import { useLocalMicrophoneLevel } from "../../hooks/useLocalMicrophoneLevel";

export type CallMode = "call" | "drawing" | "stickers";

type CallControlsProps = {
  mode: CallMode;
  onModeChange: (mode: CallMode) => void;
  onBeforeEnd?: () => Promise<void>;
  onEnd: () => void;
};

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
  label,
  onClick,
  icon,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      aria-label={`${label} ${active ? "끄기" : "켜기"}`}
      aria-pressed={active}
      className={`livekit-control${active ? " is-active" : " is-off"}`}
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
  const microphone = useTrackToggle({ source: Track.Source.Microphone });
  const camera = useTrackToggle({ source: Track.Source.Camera });
  const microphoneLevel = useLocalMicrophoneLevel(microphone.enabled);

  const disconnect = async () => {
    await onBeforeEnd?.();
    await room.disconnect();
    onEnd();
  };

  return (
    <nav aria-label="통화 제어" className="livekit-controls">
      <CallControl
        active={microphone.enabled}
        icon={
          <MicrophoneLevelIcon
            className="livekit-control-microphone-icon"
            level={microphoneLevel}
          />
        }
        label="마이크"
        onClick={() => void microphone.toggle()}
      />
      <CallControl
        active={camera.enabled}
        icon={<CameraIcon />}
        label="카메라"
        onClick={() => void camera.toggle()}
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
