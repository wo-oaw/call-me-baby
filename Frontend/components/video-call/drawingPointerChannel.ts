export const DRAWING_POINTER_CHANNEL_NAME = "call-me-baby-drawing-pointer";

export type DrawingParticipant = "child" | "parent";

export type DrawingPointerMessage = {
  participant: DrawingParticipant;
  x: number;
  y: number;
  active: boolean;
  visible: boolean;
};

export function createDrawingPointerChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }

  try {
    return new BroadcastChannel(DRAWING_POINTER_CHANNEL_NAME);
  } catch {
    return null;
  }
}

export function clampPointerPercent(value: number) {
  return Math.min(100, Math.max(0, value));
}
