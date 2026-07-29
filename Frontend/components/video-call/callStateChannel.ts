export const CALL_STATE_CHANNEL_NAME = "call-me-baby-call-state";

export type CallParticipant = "child" | "parent";

export type CallStateMessage =
  | {
      type: "request";
      participant: CallParticipant;
    }
  | {
      type: "state";
      participant: CallParticipant;
      microphoneOn: boolean;
    };

export function createCallStateChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }

  try {
    return new BroadcastChannel(CALL_STATE_CHANNEL_NAME);
  } catch {
    return null;
  }
}
