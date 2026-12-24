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
  | "media-permission-denied"
  | "mic-permission-denied"
  | "camera-permission-denied"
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
  title: "",
  description: "",
  primaryAction: null,
};

export function getCallConnectionPresentation(
  state: CallConnectionState,
): CallConnectionPresentation {
  switch (state) {
    case "connecting":
    case "reconnecting":
    case "disconnected":
    case "livekit-token-refreshing":
    case "connected":
    case "reconnected":
      return HIDDEN_PRESENTATION;
    case "auth-expired":
      return {
        visible: true,
        title: "로그인 정보가 만료되었습니다",
        description: "다시 로그인한 뒤 통화를 이용해 주세요.",
        primaryAction: "login",
      };
    case "guest-session-expired":
      return {
        visible: true,
        title: "통화 연결 정보가 만료되었어요",
        description: "부모님께 새로운 초대 링크를 요청해 주세요.",
        primaryAction: "recheck-invite",
      };
    case "room-ended":
      return {
        visible: true,
        title: "이미 종료된 통화입니다",
        description: "새로운 통화를 시작하려면 홈으로 이동해 주세요.",
        primaryAction: "home",
      };
    case "forbidden":
      return {
        visible: true,
        title: "이 통화방에 입장할 수 없어요",
        description: "계정이나 초대 링크를 다시 확인해 주세요.",
        primaryAction: "home",
      };
    case "mic-permission-denied":
      return {
        visible: true,
        title: "마이크 권한이 필요해요",
        description: "브라우저 설정에서 마이크 사용을 허용해 주세요.",
        primaryAction: "retry",
      };
    case "camera-permission-denied":
      return {
        visible: true,
        title: "카메라 권한이 필요해요",
        description: "브라우저 설정에서 카메라 사용을 허용해 주세요.",
        primaryAction: "retry",
      };
    case "media-permission-denied":
      return {
        visible: true,
        title: "마이크와 카메라 권한이 필요해요",
        description: "브라우저 설정에서 마이크와 카메라 사용을 허용해 주세요.",
        primaryAction: "retry",
      };
    case "network-error":
      return {
        visible: true,
        title: "인터넷 연결이 원활하지 않아요",
        description: "연결 상태를 확인한 뒤 다시 시도해 주세요.",
        primaryAction: "retry",
      };
    case "unrecoverable-error":
      return {
        visible: true,
        title: "통화 연결을 복구하지 못했어요",
        description: "잠시 후 다시 시도해 주세요.",
        primaryAction: "retry",
      };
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

// LiveKit은 방 연결이 성공해도 마이크·카메라 publish 실패(권한 거부)를 같은
// onError 콜백으로 전달한다. 이 경우 재연결 실패 문구("통화 연결을 복구하지
// 못했어요") 대신 권한 안내 문구를 같은 팝업에 보여줘야 한다.
// 장치가 아예 없는 데스크탑(NotFoundError 계열)도 재연결로는 해결되지
// 않으므로 같은 권한 안내 팝업으로 유도한다.
const MEDIA_PERMISSION_ERROR_NAMES = new Set([
  "NotAllowedError",
  "PermissionDeniedError",
  "SecurityError",
  "NotFoundError",
  "DevicesNotFoundError",
]);

export function isMediaPermissionError(error: Error) {
  return MEDIA_PERMISSION_ERROR_NAMES.has(error.name);
}

// LiveKit onMediaDeviceFailure가 알려준 거부 장치(kind) 목록으로
// 마이크/카메라/둘 다 중 어떤 안내를 보여줄지 고른다. 장치를 특정하지
// 못했으면 둘 다를 안내하는 쪽이 안전하다.
export function mediaPermissionConnectionState(
  deniedKinds: Iterable<string>,
): Extract<
  CallConnectionState,
  "mic-permission-denied" | "camera-permission-denied" | "media-permission-denied"
> {
  const kinds = new Set(deniedKinds);
  const micDenied = kinds.has("audioinput");
  const cameraDenied = kinds.has("videoinput");
  if (micDenied && !cameraDenied) return "mic-permission-denied";
  if (cameraDenied && !micDenied) return "camera-permission-denied";
  return "media-permission-denied";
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
