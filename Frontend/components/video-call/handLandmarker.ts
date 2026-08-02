import type {
  HandLandmarker,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import {
  createCoverPointMapper,
  getOverlayGeometry,
  type FaceAnchorPoint,
  type OverlayGeometry,
} from "./faceLandmarker";

export type TrackedHandedness = "Left" | "Right" | "Unknown";

export type TrackedHand = {
  confidence: number;
  geometry: OverlayGeometry;
  handedness: TrackedHandedness;
  id: string;
  landmarks?: FaceAnchorPoint[];
  rotation: number;
  scale: number;
  trackingVisible: boolean;
  worldZ: number;
  x: number;
  y: number;
};

const MEDIAPIPE_VERSION = "1.0.0";
const WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const HAND_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

let handLandmarkerPromise: Promise<HandLandmarker> | null = null;
let lastHandDetectionTimestamp = 0;
let handLandmarkerConsumers = 0;

export const HAND_TRACKING_CONFIDENCE = {
  detection: 0.55,
  presence: 0.5,
  tracking: 0.5,
} as const;

async function createHandLandmarker() {
  const { FilesetResolver, HandLandmarker } = await import(
    "@mediapipe/tasks-vision"
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
  const options = {
    baseOptions: {
      delegate: "GPU" as const,
      modelAssetPath: HAND_LANDMARKER_MODEL,
    },
    minHandDetectionConfidence: HAND_TRACKING_CONFIDENCE.detection,
    minHandPresenceConfidence: HAND_TRACKING_CONFIDENCE.presence,
    minTrackingConfidence: HAND_TRACKING_CONFIDENCE.tracking,
    numHands: 2,
    runningMode: "VIDEO" as const,
  };

  return HandLandmarker.createFromOptions(vision, options).catch(() =>
    HandLandmarker.createFromOptions(vision, {
      ...options,
      baseOptions: { ...options.baseOptions, delegate: "CPU" },
    }),
  );
}

function getHandLandmarker() {
  if (!handLandmarkerPromise) {
    handLandmarkerPromise = createHandLandmarker().catch((error) => {
      handLandmarkerPromise = null;
      throw error;
    });
  }
  return handLandmarkerPromise;
}

export function retainHandLandmarker() {
  handLandmarkerConsumers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    handLandmarkerConsumers = Math.max(0, handLandmarkerConsumers - 1);
    const current = handLandmarkerPromise;
    if (!current || handLandmarkerConsumers > 0) return;
    void current.then((landmarker) => {
      if (handLandmarkerConsumers === 0 && handLandmarkerPromise === current) {
        landmarker.close();
        handLandmarkerPromise = null;
      }
    }).catch(() => undefined);
  };
}

function averagePoints(points: NormalizedLandmark[]) {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    z: points.reduce((sum, point) => sum + (point.z ?? 0), 0) / points.length,
  };
}

export async function detectTrackedHands(
  video: HTMLVideoElement,
  overlay: HTMLElement,
  includeDebugLandmarks = false,
): Promise<TrackedHand[]> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return [];

  const landmarker = await getHandLandmarker();
  const timestamp = Math.max(performance.now(), lastHandDetectionTimestamp + 1);
  lastHandDetectionTimestamp = timestamp;
  const result = landmarker.detectForVideo(video, timestamp);
  const geometry = getOverlayGeometry(video, overlay);
  const mapPointToCover = createCoverPointMapper(video, overlay);

  return result.landmarks.map((landmarks, index) => {
    const palmCenter = averagePoints(
      [0, 5, 9, 13, 17]
        .map((landmarkIndex) => landmarks[landmarkIndex])
        .filter((point): point is NormalizedLandmark => Boolean(point)),
    );
    const wrist = mapPointToCover(landmarks[0]);
    const middleMcp = mapPointToCover(landmarks[9]);
    const indexMcp = mapPointToCover(landmarks[5]);
    const pinkyMcp = mapPointToCover(landmarks[17]);
    const center = mapPointToCover(palmCenter);
    const palmWidthPixels = Math.hypot(
      ((pinkyMcp.x - indexMcp.x) / 100) * overlay.clientWidth,
      ((pinkyMcp.y - indexMcp.y) / 100) * overlay.clientHeight,
    );
    const handednessCategory = result.handedness[index]?.[0];
    const modelHandedness = handednessCategory?.categoryName;
    // HandLandmarker의 handedness는 selfie 입력을 가정합니다. 실제 video bitmap은
    // CSS mirror 전의 원본이므로 물리적인 왼손/오른손으로 한 번 교환합니다.
    const handedness: TrackedHandedness = modelHandedness === "Left"
      ? "Right"
      : modelHandedness === "Right"
        ? "Left"
        : "Unknown";
    const palmDepth = averagePoints(
      [0, 5, 9, 13, 17]
        .map((landmarkIndex) => landmarks[landmarkIndex])
        .filter((point): point is NormalizedLandmark => Boolean(point)),
    ).z ?? 0;
    const depthScale = Math.min(1.22, Math.max(0.9, 1 - palmDepth * 0.7));
    const worldLandmarks = result.worldLandmarks[index] ?? [];
    const worldZ = worldLandmarks.length > 0
      ? [0, 5, 9, 13, 17].reduce(
        (sum, landmarkIndex) => sum + (worldLandmarks[landmarkIndex]?.z ?? 0),
        0,
      ) / 5
      : 0;

    return {
      confidence: handednessCategory?.score ?? 1,
      geometry,
      handedness,
      id: `hand-${handedness.toLowerCase()}`,
      landmarks: includeDebugLandmarks
        ? landmarks.map(mapPointToCover)
        : undefined,
      rotation:
        Math.atan2(middleMcp.y - wrist.y, middleMcp.x - wrist.x) *
          (180 / Math.PI) +
        90,
      scale: Math.min(1.85, Math.max(0.58, (palmWidthPixels / 72) * depthScale)),
      trackingVisible: true,
      worldZ,
      x: center.x,
      y: center.y,
    };
  });
}
