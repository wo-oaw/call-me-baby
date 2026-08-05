export const CALL_LIFECYCLE_DATA_TOPIC = "callmebaby-call-lifecycle";

type CallLifecycleMessage = {
  type: "call-ended" | "call-end-request";
};

export function createCallEndedPayload() {
  return new TextEncoder().encode(JSON.stringify({
    type: "call-ended",
  } satisfies CallLifecycleMessage));
}

/**
 * Sent by the child when the child presses the normal end-call button.
 * The parent owns the authenticated call-room end API, so it completes the
 * server-side transition after receiving this request.
 */
export function createCallEndRequestPayload() {
  return new TextEncoder().encode(JSON.stringify({
    type: "call-end-request",
  } satisfies CallLifecycleMessage));
}

export function isCallEndedPayload(payload: Uint8Array) {
  try {
    const message = JSON.parse(
      new TextDecoder().decode(payload),
    ) as Partial<CallLifecycleMessage>;
    return message.type === "call-ended";
  } catch {
    return false;
  }
}

export function isCallEndRequestPayload(payload: Uint8Array) {
  try {
    const message = JSON.parse(
      new TextDecoder().decode(payload),
    ) as Partial<CallLifecycleMessage>;
    return message.type === "call-end-request";
  } catch {
    return false;
  }
}
