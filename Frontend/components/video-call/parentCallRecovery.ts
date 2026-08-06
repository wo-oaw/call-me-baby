import type { CallConnectionState } from "./callConnectionState";

export const PARENT_RECONNECT_MAX_ATTEMPTS = 3;
export const PARENT_RECONNECT_DELAYS_MS = [0, 1_000, 3_000] as const;

export type ParentCallSessionClearTrigger =
  | "PAGE_HIDE"
  | "REACT_CLEANUP"
  | "EXPLICIT_LEAVE"
  | "EXPLICIT_END"
  | "ROOM_ENDED";

export type ParentCallRecoveryFailure =
  | "ROOM_ENDED"
  | "ACCESS_DENIED"
  | "AUTH_REFRESH_FAILED"
  | "TOKEN_REISSUE_FAILED"
  | "TRANSIENT";

type ApiFailure = {
  status?: unknown;
  code?: unknown;
};

export function shouldClearParentCallSession(
  trigger: ParentCallSessionClearTrigger,
) {
  return (
    trigger === "EXPLICIT_LEAVE" ||
    trigger === "EXPLICIT_END" ||
    trigger === "ROOM_ENDED"
  );
}

export function shouldShowParentConnectionOverlay(
  state: CallConnectionState | null,
) {
  return (
    state === "auth-expired" ||
    state === "room-ended" ||
    state === "forbidden" ||
    state === "media-permission-denied" ||
    state === "mic-permission-denied" ||
    state === "camera-permission-denied" ||
    state === "network-error" ||
    state === "unrecoverable-error"
  );
}

export function classifyParentCallRecoveryFailure(
  error: unknown,
): ParentCallRecoveryFailure {
  if (typeof error !== "object" || error === null) return "TRANSIENT";

  const { status, code } = error as ApiFailure;
  if (code === "INVALID_STATUS_TRANSITION") return "ROOM_ENDED";
  if (status === 401) return "AUTH_REFRESH_FAILED";
  if (
    status === 403 ||
    code === "FORBIDDEN" ||
    code === "RESOURCE_NOT_FOUND" ||
    code === "ACCOUNT_INACTIVE"
  ) {
    return "ACCESS_DENIED";
  }
  if (typeof status === "number" && status >= 400 && status < 500) {
    return "TOKEN_REISSUE_FAILED";
  }
  return "TRANSIENT";
}

export function parentCallRecoveryMessage(failure: ParentCallRecoveryFailure) {
  switch (failure) {
    case "ACCESS_DENIED":
      return "이 통화방에 다시 연결할 권한을 확인하지 못했어요.";
    case "AUTH_REFRESH_FAILED":
      return "로그인 세션을 갱신하지 못했어요. 다시 로그인해 주세요.";
    case "TOKEN_REISSUE_FAILED":
      return "통화 연결 정보를 다시 발급받지 못했어요.";
    case "TRANSIENT":
      return "연결이 일시적으로 끊겼어요. 잠시 후 다시 시도해 주세요.";
    case "ROOM_ENDED":
      return "통화가 종료되었어요.";
  }
}
