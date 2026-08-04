import { LoadingDots } from "../common/LoadingDots";
import {
  getCallConnectionPresentation,
  type CallConnectionAction,
  type CallConnectionState,
} from "./callConnectionState";
import "../../styles/call-connection-overlay.css";

type CallConnectionOverlayProps = {
  state: CallConnectionState;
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

export function CallConnectionOverlay({
  state,
  homeLabel = ACTION_LABELS.home,
  onHome,
  onLogin,
  onRecheckInvite,
  onRetry,
}: CallConnectionOverlayProps) {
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
    (state === "network-error" || state === "unrecoverable-error") &&
    Boolean(onHome);

  return (
    <section
      aria-describedby="call-connection-overlay-description"
      aria-labelledby="call-connection-overlay-title"
      aria-live={presentation.busy ? "polite" : "assertive"}
      aria-modal={!presentation.busy || undefined}
      className={`call-connection-overlay is-${state}`}
      data-connection-state={state}
      role={presentation.busy ? "status" : "alertdialog"}
    >
      <div className="call-connection-overlay-card">
        {presentation.busy && (
          <span className="call-connection-overlay-loader">
            <LoadingDots />
            <span className="sr-only">연결 상태 확인 중</span>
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
