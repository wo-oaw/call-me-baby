import { ConnectionError } from "livekit-client";

export const GUEST_RECONNECT_MAX_ATTEMPTS = 3;
export const GUEST_RECONNECT_DELAYS_MS = [0, 1_000, 3_000] as const;

export type GuestCallRecoveryFailure =
  | "GUEST_SESSION_EXPIRED"
  | "ROOM_ENDED"
  | "SESSION_MISMATCH"
  | "TRANSIENT";

type ApiFailure = {
  status?: unknown;
  code?: unknown;
};

export function classifyGuestCallRecoveryFailure(
  error: unknown,
): GuestCallRecoveryFailure {
  if (typeof error !== "object" || error === null) return "TRANSIENT";

  const { status, code } = error as ApiFailure;
  if (code === "INVALID_STATUS_TRANSITION") return "ROOM_ENDED";
  if (code === "INVALID_GUEST_SESSION" || status === 401) {
    return "GUEST_SESSION_EXPIRED";
  }
  if (
    code === "INVALID_GUEST_CALL_SESSION" ||
    code === "INVALID_GUEST_SESSION_RESPONSE" ||
    (typeof status === "number" && status >= 400 && status < 500)
  ) {
    return "SESSION_MISMATCH";
  }
  return "TRANSIENT";
}

export function guestCallRecoveryMessage(failure: GuestCallRecoveryFailure) {
  switch (failure) {
    case "GUEST_SESSION_EXPIRED":
      return "아이 통화 세션이 만료되었어요. 보호자에게 새 초대 링크를 부탁해 주세요.";
    case "ROOM_ENDED":
      return "통화가 종료되었어요.";
    case "SESSION_MISMATCH":
      return "이 초대 링크와 저장된 아이 통화 정보가 일치하지 않아요.";
    case "TRANSIENT":
      return "연결이 일시적으로 끊겼어요. 잠시 후 다시 시도해 주세요.";
  }
}

export function isRecoverableGuestLiveKitError(error: Error) {
  return (
    error instanceof ConnectionError ||
    /token.*expired|expired.*token|invalid.*token|unauthorized/i.test(
      error.message,
    )
  );
}
