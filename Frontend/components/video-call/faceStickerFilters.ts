import type { TrackedFace } from "./faceLandmarker";

export type FaceFilterOptionId = "pig-nose" | "glasses";

type FaceFilterSticker = {
  offsetX: number;
  offsetY: number;
  optionId: string;
  size: number;
};

export type FaceFilterLayout = {
  rotation: number;
  size: number;
  x: number;
  y: number;
};

export function isFaceFilterOptionId(
  optionId: string,
): optionId is FaceFilterOptionId {
  return optionId === "pig-nose" || optionId === "glasses";
}

export function smoothTrackedFace(
  previous: TrackedFace | null,
  next: TrackedFace,
  alpha: number,
): TrackedFace {
  if (!previous) return next;

  const smoothPoint = (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => ({
    x: from.x + (to.x - from.x) * alpha,
    y: from.y + (to.y - from.y) * alpha,
  });

  return {
    cheek: smoothPoint(previous.cheek, next.cheek),
    eyeDistance:
      previous.eyeDistance + (next.eyeDistance - previous.eyeDistance) * alpha,
    eyes: smoothPoint(previous.eyes, next.eyes),
    forehead: smoothPoint(previous.forehead, next.forehead),
    nose: smoothPoint(previous.nose, next.nose),
    rotation: previous.rotation + (next.rotation - previous.rotation) * alpha,
  };
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function calculateFaceFilterLayout(
  sticker: FaceFilterSticker,
  face: TrackedFace,
  container: HTMLElement,
): FaceFilterLayout | null {
  if (!isFaceFilterOptionId(sticker.optionId)) return null;

  const containerWidth = container.clientWidth;
  const containerHeight = container.clientHeight;
  if (!containerWidth || !containerHeight || !face.eyeDistance) return null;

  const isGlasses = sticker.optionId === "glasses";
  const anchor = isGlasses ? face.eyes : face.nose;
  const sizeMultiplier = isGlasses ? 2.05 : 0.72;
  const maximumSize = Math.min(containerWidth, containerHeight) * 0.72;
  const size = clamp(
    face.eyeDistance * sizeMultiplier * sticker.size,
    28,
    maximumSize,
  );
  const rotation = isGlasses ? face.rotation : face.rotation * 0.35;
  const rotationInRadians = (rotation * Math.PI) / 180;
  const rotatedBounds =
    size *
    (Math.abs(Math.cos(rotationInRadians)) +
      Math.abs(Math.sin(rotationInRadians)));
  const halfWidthPercent = (rotatedBounds / 2 / containerWidth) * 100;
  const halfHeightPercent = (rotatedBounds / 2 / containerHeight) * 100;

  return {
    x: clamp(
      anchor.x + sticker.offsetX,
      halfWidthPercent,
      100 - halfWidthPercent,
    ),
    y: clamp(
      anchor.y + sticker.offsetY,
      halfHeightPercent,
      100 - halfHeightPercent,
    ),
    size,
    rotation,
  };
}
