import connectionExcellentIcon from "../../assets/video-call/connection/green.png";
import connectionGoodIcon from "../../assets/video-call/connection/yellow.png";
import connectionPoorIcon from "../../assets/video-call/connection/red.png";
import type { ConnectionStatus } from "./connectionStatus";

const CONNECTION_STATUS_DETAILS: Record<
  ConnectionStatus,
  { icon: string; label: string }
> = {
  excellent: { icon: connectionExcellentIcon, label: "쾌적" },
  good: { icon: connectionGoodIcon, label: "양호" },
  poor: { icon: connectionPoorIcon, label: "불량" },
  connecting: { icon: connectionGoodIcon, label: "연결 중…" },
  disconnected: { icon: connectionPoorIcon, label: "연결 끊김" },
  reconnecting: {
    icon: connectionGoodIcon,
    label: "재연결 중…",
  },
  "remote-disconnected": {
    icon: connectionPoorIcon,
    label: "상대방 연결 끊김",
  },
  restored: { icon: connectionExcellentIcon, label: "연결 복구" },
};

export function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const { icon, label } = CONNECTION_STATUS_DETAILS[status];

  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className={`parent-call-connection-indicator is-${status}`}
      data-connection-status={status}
      role="status"
    >
      <img alt="" aria-hidden="true" src={icon} />
      <span className="parent-call-connection-label">{label}</span>
    </div>
  );
}
