import type { ConnectionStatus } from "./connectionStatus";

const CONNECTION_STATUS_DETAILS: Record<
  ConnectionStatus,
  { label: string; strength: 1 | 2 | 3 }
> = {
  excellent: { label: "쾌적", strength: 3 },
  good: { label: "양호", strength: 2 },
  poor: { label: "불량", strength: 1 },
  connecting: { label: "연결 중…", strength: 2 },
  disconnected: { label: "연결 끊김", strength: 1 },
  reconnecting: { label: "재연결 중…", strength: 2 },
  "remote-disconnected": { label: "상대방 연결 끊김", strength: 1 },
  restored: { label: "연결 복구", strength: 3 },
};

export function ConnectionIndicator({ status }: { status: ConnectionStatus }) {
  const { label, strength } = CONNECTION_STATUS_DETAILS[status];

  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className={`parent-call-connection-indicator is-${status}`}
      data-connection-status={status}
      role="status"
    >
      <span
        aria-hidden="true"
        className="parent-call-connection-icon"
        data-signal-strength={strength}
      >
        <svg focusable="false" viewBox="0 0 24 20">
          <path className="signal-wave signal-wave-outer" d="M2 6.5C7.7 1.3 16.3 1.3 22 6.5" />
          <path className="signal-wave signal-wave-middle" d="M5.8 10.7c3.5-3 8.9-3 12.4 0" />
          <path className="signal-wave signal-wave-inner" d="M9.4 14.7a4.1 4.1 0 0 1 5.2 0" />
          <circle className="signal-dot" cx="12" cy="18" r="1.5" />
        </svg>
      </span>
      <span className="parent-call-connection-label">{label}</span>
    </div>
  );
}
