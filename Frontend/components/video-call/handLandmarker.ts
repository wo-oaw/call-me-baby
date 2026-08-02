import type {
  HandLandmarker,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import { createCoverPointMapper } from "./faceLandmarker";

export type TrackedHand = {
  id: string;
  rotation: number;
  scale: number;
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
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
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

function averagePoints(points: NormalizedLandmark[]) {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

export async function detectTrackedHands(
  video: HTMLVideoElement,
  container: HTMLElement,
): Promise<TrackedHand[]> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return [];

  const landmarker = await getHandLandmarker();
  const timestamp = Math.max(performance.now(), lastHandDetectionTimestamp + 1);
  lastHandDetectionTimestamp = timestamp;
  const result = landmarker.detectForVideo(video, timestamp);
  const mapPointToCover = createCoverPointMapper(video, container);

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
      ((pinkyMcp.x - indexMcp.x) / 100) * container.clientWidth,
      ((pinkyMcp.y - indexMcp.y) / 100) * container.clientHeight,
    );
    const handedness = result.handedness[index]?.[0]?.categoryName ?? "hand";

    return {
      id: `${handedness}-${index}`,
      rotation:
        Math.atan2(middleMcp.y - wrist.y, middleMcp.x - wrist.x) *
          (180 / Math.PI) +
        90,
      scale: Math.min(1.75, Math.max(0.62, palmWidthPixels / 72)),
      x: center.x,
      y: center.y,
    };
  });
}
