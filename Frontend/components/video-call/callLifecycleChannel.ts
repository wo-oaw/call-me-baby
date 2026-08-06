export const CALL_LIFECYCLE_DATA_TOPIC = "callmebaby-call-lifecycle";

type CallLifecycleMessage = {
  type: "call-ended" | "call-end-request";
  skipDiary?: boolean;
};

type CallEndOptions = {
  skipDiary?: boolean;
};

function parseCallLifecycleMessage(payload: Uint8Array) {
  try {
    return JSON.parse(
      new TextDecoder().decode(payload),
    ) as Partial<CallLifecycleMessage>;
  } catch {
    return null;
  }
}

export function createCallEndedPayload(options: CallEndOptions = {}) {
  return new TextEncoder().encode(JSON.stringify({
    type: "call-ended",
    ...(options.skipDiary === undefined
      ? {}
      : { skipDiary: options.skipDiary }),
  } satisfies CallLifecycleMessage));
}

/**
 * Sent by the child when the child presses the normal end-call button.
 * The parent owns the authenticated call-room end API, so it completes the
 * server-side transition after receiving this request.
 */
export function createCallEndRequestPayload(options: CallEndOptions = {}) {
  return new TextEncoder().encode(JSON.stringify({
    type: "call-end-request",
    ...(options.skipDiary === undefined
      ? {}
      : { skipDiary: options.skipDiary }),
  } satisfies CallLifecycleMessage));
}

export function isCallEndedPayload(payload: Uint8Array) {
  return parseCallLifecycleMessage(payload)?.type === "call-ended";
}

export function isCallEndRequestPayload(payload: Uint8Array) {
  return parseCallLifecycleMessage(payload)?.type === "call-end-request";
}

/**
 * New clients include the decision captured when the end-call dialog opened.
 * A null result keeps older payloads backwards-compatible with the receiver's
 * local duration fallback.
 */
export function getCallEndSkipDiary(payload: Uint8Array) {
  const message = parseCallLifecycleMessage(payload);
  if (
    (message?.type === "call-ended" || message?.type === "call-end-request") &&
    typeof message.skipDiary === "boolean"
  ) {
    return message.skipDiary;
  }
  return null;
}
