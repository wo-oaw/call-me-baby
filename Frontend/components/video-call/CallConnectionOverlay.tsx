import type { ReactNode } from "react";
import {
  getCallConnectionPresentation,
  type CallConnectionAction,
  type CallConnectionState,
} from "./callConnectionState";
import "../../styles/call-connection-overlay.css";

type CallConnectionOverlayProps = {
  state: CallConnectionState | null;
  homeLabel?: string;
  onHome?: () => void;
  onLogin?: () => void;
  onRecheckInvite?: () => void;
  onRetry?: () => void;
};

const ACTION_LABELS: Record<Exclude<CallConnectionAction, null>, string> = {
  home: "홈으로 이동",
  login: "다시 로그인",
  "recheck-invite": "초대 링크 다시 확인",
  retry: "다시 연결",
};

function StatusIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      {children}
    </svg>
  );
}

// 상태마다 무엇이 문제인지 아이콘으로 먼저 보여준다. 문구와 함께 읽히는
// 보조 신호이므로 장식용 도형은 두지 않는다.
const MIC_ICON = (
  <StatusIcon>
    <rect height="10" rx="3" width="6" x="9" y="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </StatusIcon>
);

const CAMERA_ICON = (
  <StatusIcon>
    <rect height="14" rx="3" width="14" x="2" y="5" />
    <path d="m16 10 5-3v10l-5-3" />
  </StatusIcon>
);

const STATE_ICONS: Partial<Record<CallConnectionState, ReactNode>> = {
  "mic-permission-denied": MIC_ICON,
  "camera-permission-denied": CAMERA_ICON,
  "media-permission-denied": MIC_ICON,
  "network-error": (
    <StatusIcon>
      <path d="M5 12.5a10 10 0 0 1 14 0" />
      <path d="M8.5 15.8a5.5 5.5 0 0 1 7 0" />
      <path d="M12 19h.01" />
    </StatusIcon>
  ),
  "unrecoverable-error": (
    <StatusIcon>
      <path d="M21 2v6h-6" />
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M3 22v-6h6" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
    </StatusIcon>
  ),
  "room-ended": (
    <StatusIcon>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z" />
    </StatusIcon>
  ),
  "auth-expired": (
    <StatusIcon>
      <path d="M13.4 11.6a5 5 0 1 1-7 7 5 5 0 0 1 7-7z" />
      <path d="M13.4 11.6 21 4" />
      <path d="M17.5 7.5 20 10" />
    </StatusIcon>
  ),
  "guest-session-expired": (
    <StatusIcon>
      <path d="M13.4 11.6a5 5 0 1 1-7 7 5 5 0 0 1 7-7z" />
      <path d="M13.4 11.6 21 4" />
      <path d="M17.5 7.5 20 10" />
    </StatusIcon>
  ),
  forbidden: (
    <StatusIcon>
      <rect height="10" rx="2" width="16" x="4" y="11" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </StatusIcon>
  ),
};

export function CallConnectionOverlay({
  state,
  homeLabel = ACTION_LABELS.home,
  onHome,
  onLogin,
  onRecheckInvite,
  onRetry,
}: CallConnectionOverlayProps) {
  if (!state) return null;
  const presentation = getCallConnectionPresentation(state);
  if (!presentation.visible) return null;

  const actionHandlers: Record<
    Exclude<CallConnectionAction, null>,
    (() => void) | undefined
  > = {
    home: onHome,
    login: onLogin,
    "recheck-invite": onRecheckInvite,
    retry: onRetry,
  };
  const action = presentation.primaryAction;
  const actionHandler = action ? actionHandlers[action] : undefined;
  const showSecondaryHome =
    (state === "network-error" ||
      state === "unrecoverable-error" ||
      state === "media-permission-denied" ||
      state === "mic-permission-denied" ||
      state === "camera-permission-denied") &&
    Boolean(onHome);
  const statusIcon = STATE_ICONS[state];

  return (
    <section
      aria-describedby="call-connection-overlay-description"
      aria-labelledby="call-connection-overlay-title"
      aria-live="assertive"
      aria-modal="true"
      className={`call-connection-overlay is-${state}`}
      data-connection-state={state}
      role="alertdialog"
    >
      <div className="call-connection-overlay-card">
        {statusIcon && (
          <span aria-hidden="true" className="call-connection-overlay-badge">
            {statusIcon}
          </span>
        )}
        <h2 id="call-connection-overlay-title">{presentation.title}</h2>
        <p id="call-connection-overlay-description">
          {presentation.description}
        </p>
        {(actionHandler || showSecondaryHome) && (
          <div className="call-connection-overlay-actions">
            {action && actionHandler && (
              <button
                autoFocus
                className="call-connection-overlay-action"
                onClick={actionHandler}
                type="button"
              >
                {action === "home" ? homeLabel : ACTION_LABELS[action]}
              </button>
            )}
            {showSecondaryHome && (
              <button
                className="call-connection-overlay-action is-secondary"
                onClick={onHome}
                type="button"
              >
                {homeLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
