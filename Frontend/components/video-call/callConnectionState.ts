export type CallConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "livekit-token-refreshing"
  | "reconnected"
  | "disconnected"
  | "auth-expired"
  | "guest-session-expired"
  | "room-ended"
  | "forbidden"
  | "network-error"
  | "unrecoverable-error";

export type CallConnectionAction =
  | "retry"
  | "login"
  | "recheck-invite"
  | "home"
  | null;

export type CallConnectionPresentation = {
  visible: boolean;
  busy: boolean;
  title: string;
  description: string;
  primaryAction: CallConnectionAction;
};

type ErrorLike = {
  status?: unknown;
  code?: unknown;
  message?: unknown;
};

type RecoveryGuard = {
  connected: boolean;
  explicitLeave: boolean;
  inFlight: boolean;
  roomEnded: boolean;
};

type FinalizeGuard = {
  backendRoomEnded?: boolean;
  explicitLeave?: boolean;
  forbidden?: boolean;
};

const HIDDEN_PRESENTATION: CallConnectionPresentation = {
  visible: false,
  busy: false,
  title: "",
  description: "",
  primaryAction: null,
};

export function getCallConnectionPresentation(
  state: CallConnectionState,
): CallConnectionPresentation {
  switch (state) {
    case "connecting":
      return {
        visible: true,
        busy: true,
        title: "통화에 연결하고 있어요",
        description: "잠시만 기다려 주세요.",
        primaryAction: null,
      };
    case "reconnecting":
    case "disconnected":
      return {
        visible: true,
        busy: true,
        title: "통화에 다시 연결하고 있어요",
        description: "잠시만 기다려 주세요.",
        primaryAction: null,
      };
    case "livekit-token-refreshing":
      return {
        visible: true,
        busy: true,
        title: "통화 연결 정보를 새로 확인하고 있어요",
        description: "잠시만 기다려 주세요.",
        primaryAction: null,
      };
    case "auth-expired":
      return {
        visible: true,
        busy: false,
        title: "로그인 정보가 만료되었습니다",
        description: "다시 로그인한 뒤 통화를 이용해 주세요.",
        primaryAction: "login",
      };
    case "guest-session-expired":
      return {
        visible: true,
        busy: false,
        title: "통화 연결 정보가 만료되었어요",
        description: "부모님께 새로운 초대 링크를 요청해 주세요.",
        primaryAction: "recheck-invite",
      };
    case "room-ended":
      return {
        visible: true,
        busy: false,
        title: "이미 종료된 통화입니다",
        description: "새로운 통화를 시작하려면 홈으로 이동해 주세요.",
        primaryAction: "home",
      };
    case "forbidden":
      return {
        visible: true,
        busy: false,
        title: "이 통화방에 입장할 수 없어요",
        description: "계정이나 초대 링크를 다시 확인해 주세요.",
        primaryAction: "home",
      };
    case "network-error":
      return {
        visible: true,
        busy: false,
        title: "인터넷 연결이 원활하지 않아요",
        description: "연결 상태를 확인한 뒤 다시 시도해 주세요.",
        primaryAction: "retry",
      };
    case "unrecoverable-error":
      return {
        visible: true,
        busy: false,
        title: "통화 연결을 복구하지 못했어요",
        description: "잠시 후 다시 시도해 주세요.",
        primaryAction: "retry",
      };
    case "connected":
    case "reconnected":
      return HIDDEN_PRESENTATION;
  }
}

function errorDetails(error: unknown): ErrorLike {
  return typeof error === "object" && error !== null
    ? (error as ErrorLike)
    : {};
}

export function isTransientCallConnectionError(error: unknown) {
  const { status, code, message } = errorDetails(error);
  if (
    code === "INTERNAL_SERVER_ERROR" ||
    code === "AI_SERVICE_UNAVAILABLE" ||
    code === "TOO_MANY_REQUESTS"
  ) {
    return true;
  }
  if (
    typeof status === "number" &&
    (status === 408 || status === 429 || status >= 500)
  ) {
    return true;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  return (
    status === undefined &&
    typeof message === "string" &&
    /failed to fetch|network|offline|timeout|timed out|connection/i.test(
      message,
    )
  );
}

export function isRecoverableLiveKitConnectionError(error: Error) {
  return (
    error.name === "ConnectionError" ||
    /token.*expired|expired.*token|invalid.*token|unauthorized|authentication/i.test(
      error.message,
    )
  );
}

export function connectionStateFromParentRecoveryFailure(error: unknown) {
  const { status, code } = errorDetails(error);
  if (code === "INVALID_STATUS_TRANSITION") return "room-ended" as const;
  if (
    code === "AUTH_REFRESH_FAILED" ||
    code === "INVALID_REFRESH_TOKEN" ||
    code === "REFRESH_TOKEN_REUSED" ||
    status === 401
  ) {
    return "auth-expired" as const;
  }
  if (
    status === 403 ||
    status === 404 ||
    code === "FORBIDDEN" ||
    code === "RESOURCE_NOT_FOUND" ||
    code === "ACCOUNT_INACTIVE"
  ) {
    return "forbidden" as const;
  }
  return isTransientCallConnectionError(error)
    ? ("network-error" as const)
    : ("unrecoverable-error" as const);
}

export function connectionStateFromGuestRecoveryFailure(error: unknown) {
  const { status, code } = errorDetails(error);
  if (code === "INVALID_STATUS_TRANSITION") return "room-ended" as const;
  if (code === "INVALID_GUEST_SESSION" || status === 401) {
    return "guest-session-expired" as const;
  }
  if (
    status === 403 ||
    status === 404 ||
    code === "FORBIDDEN" ||
    code === "RESOURCE_NOT_FOUND" ||
    code === "INVALID_GUEST_CALL_SESSION" ||
    code === "INVALID_GUEST_SESSION_RESPONSE"
  ) {
    return "forbidden" as const;
  }
  return isTransientCallConnectionError(error)
    ? ("network-error" as const)
    : ("unrecoverable-error" as const);
}

export function shouldStartCallRecovery({
  connected,
  explicitLeave,
  inFlight,
  roomEnded,
}: RecoveryGuard) {
  return !connected && !explicitLeave && !inFlight && !roomEnded;
}

export function shouldFinalizeCall({
  backendRoomEnded = false,
  explicitLeave = false,
  forbidden = false,
}: FinalizeGuard) {
  return backendRoomEnded || explicitLeave || forbidden;
}
