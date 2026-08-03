import type { CSSProperties } from "react";
import microphoneIcon from "../../assets/parent-video-call/microphone.svg";
import "../../styles/microphone-level-icon.css";

type MicrophoneLevelIconProps = {
  className?: string;
  level: number;
};

type MicrophoneLevelStyle = CSSProperties & {
  "--microphone-level": number;
  "--microphone-mask": string;
};

export function MicrophoneLevelIcon({
  className = "",
  level,
}: MicrophoneLevelIconProps) {
  const style: MicrophoneLevelStyle = {
    "--microphone-level": level,
    "--microphone-mask": `url("${microphoneIcon}")`,
  };

  return (
    <span
      aria-hidden="true"
      className={`microphone-level-icon${className ? ` ${className}` : ""}`}
      style={style}
    >
      <img
        alt=""
        className="microphone-level-icon-base"
        src={microphoneIcon}
      />
      <span className="microphone-level-icon-fill" />
    </span>
  );
}
