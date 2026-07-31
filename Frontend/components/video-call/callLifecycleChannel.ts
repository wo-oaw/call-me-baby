export const CALL_LIFECYCLE_DATA_TOPIC = "callmebaby-call-lifecycle";

type CallLifecycleMessage = {
  type: "call-ended";
};

export function createCallEndedPayload() {
  return new TextEncoder().encode(JSON.stringify({
    type: "call-ended",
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
