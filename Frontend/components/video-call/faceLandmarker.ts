import type {
  FaceLandmarker,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";

export type FaceAnchorPoint = {
  x: number;
  y: number;
};

export type TrackedFace = {
  cheek: FaceAnchorPoint;
  eyes: FaceAnchorPoint;
  forehead: FaceAnchorPoint;
  nose: FaceAnchorPoint;
  rotation: number;
  scale: number;
};

export type FaceDetectionFrame = {
  completedAt: number;
  delegate: "CPU" | "GPU";
  face: TrackedFace | null;
  inferenceMs: number;
  videoTime: number;
};

const MEDIAPIPE_VERSION = "1.0.0";
const WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const FACE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

type FaceLandmarkerRuntime = {
  delegate: "CPU" | "GPU";
  landmarker: FaceLandmarker;
};

let faceLandmarkerPromise: Promise<FaceLandmarkerRuntime> | null = null;
let lastDetectionTimestamp = 0;

async function createFaceLandmarker() {
  const { FaceLandmarker, FilesetResolver } = await import(
    "@mediapipe/tasks-vision"
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

  return FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      delegate: "GPU",
      modelAssetPath: FACE_LANDMARKER_MODEL,
    },
    minFaceDetectionConfidence: 0.55,
    minFacePresenceConfidence: 0.55,
    minTrackingConfidence: 0.5,
    numFaces: 1,
    runningMode: "VIDEO",
  })
    .then((landmarker) => ({ delegate: "GPU" as const, landmarker }))
    .catch(() =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          delegate: "CPU",
          modelAssetPath: FACE_LANDMARKER_MODEL,
        },
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
        numFaces: 1,
        runningMode: "VIDEO",
      }).then((landmarker) => ({ delegate: "CPU" as const, landmarker })),
    );
}

export function getFaceLandmarker() {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = createFaceLandmarker().catch((error) => {
      faceLandmarkerPromise = null;
      throw error;
    });
  }
  return faceLandmarkerPromise.then(({ landmarker }) => landmarker);
}

function getFaceLandmarkerRuntime() {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = createFaceLandmarker().catch((error) => {
      faceLandmarkerPromise = null;
      throw error;
    });
  }
  return faceLandmarkerPromise;
}

function averageLandmarks(
  landmarks: NormalizedLandmark[],
  indexes: number[],
): FaceAnchorPoint {
  const points = indexes
    .map((index) => landmarks[index])
    .filter((point): point is NormalizedLandmark => Boolean(point));

  if (points.length === 0) return { x: 0.5, y: 0.5 };

  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

function isVideoMirrored(video: HTMLVideoElement) {
  const transform = window.getComputedStyle(video).transform;
  if (!transform || transform === "none") return false;

  try {
    return new DOMMatrixReadOnly(transform).a < 0;
  } catch {
    return transform.includes("scaleX(-1)");
  }
}

function createCoverPointMapper(
  video: HTMLVideoElement,
  container: HTMLElement,
): (point: FaceAnchorPoint) => FaceAnchorPoint {
  const videoWidth = video.videoWidth || container.clientWidth;
  const videoHeight = video.videoHeight || container.clientHeight;
  const containerWidth = container.clientWidth;
  const containerHeight = container.clientHeight;
  if (!videoWidth || !videoHeight || !containerWidth || !containerHeight) {
    return (point) => ({ x: point.x * 100, y: point.y * 100 });
  }

  const mirrored = isVideoMirrored(video);
  const coverScale = Math.max(
    containerWidth / videoWidth,
    containerHeight / videoHeight,
  );
  const renderedWidth = videoWidth * coverScale;
  const renderedHeight = videoHeight * coverScale;
  const cropX = (renderedWidth - containerWidth) / 2;
  const cropY = (renderedHeight - containerHeight) / 2;

  return (point) => {
    const sourceX = mirrored ? 1 - point.x : point.x;
    return {
      x: ((sourceX * renderedWidth - cropX) / containerWidth) * 100,
      y: ((point.y * renderedHeight - cropY) / containerHeight) * 100,
    };
  };
}

export async function detectTrackedFaceFrame(
  video: HTMLVideoElement,
  container: HTMLElement,
): Promise<FaceDetectionFrame | null> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

  const { delegate, landmarker } = await getFaceLandmarkerRuntime();
  const videoTime = video.currentTime;
  const startedAt = performance.now();
  const timestamp = Math.max(performance.now(), lastDetectionTimestamp + 1);
  lastDetectionTimestamp = timestamp;
  const landmarks = landmarker.detectForVideo(video, timestamp).faceLandmarks[0];
  const completedAt = performance.now();
  const frame = (face: TrackedFace | null): FaceDetectionFrame => ({
    completedAt,
    delegate,
    face,
    inferenceMs: completedAt - startedAt,
    videoTime,
  });
  if (!landmarks) return frame(null);

  const leftEye = averageLandmarks(landmarks, [33, 133, 468]);
  const rightEye = averageLandmarks(landmarks, [263, 362, 473]);
  const rawAnchors = {
    cheek: averageLandmarks(landmarks, [50, 101, 118]),
    eyes: {
      x: (leftEye.x + rightEye.x) / 2,
      y: (leftEye.y + rightEye.y) / 2,
    },
    forehead: averageLandmarks(landmarks, [10, 109, 338]),
    nose: averageLandmarks(landmarks, [1, 4]),
  };
  const mapPointToCover = createCoverPointMapper(video, container);
  const mappedLeftEye = mapPointToCover(leftEye);
  const mappedRightEye = mapPointToCover(rightEye);
  const eyeDistance = Math.hypot(
    mappedRightEye.x - mappedLeftEye.x,
    mappedRightEye.y - mappedLeftEye.y,
  );
  let rotation =
    Math.atan2(
      mappedRightEye.y - mappedLeftEye.y,
      mappedRightEye.x - mappedLeftEye.x,
    ) *
    (180 / Math.PI);
  if (rotation > 90) rotation -= 180;
  if (rotation < -90) rotation += 180;

  return frame({
    cheek: mapPointToCover(rawAnchors.cheek),
    eyes: mapPointToCover(rawAnchors.eyes),
    forehead: mapPointToCover(rawAnchors.forehead),
    nose: mapPointToCover(rawAnchors.nose),
    rotation,
    scale: Math.min(1.75, Math.max(0.68, eyeDistance / 20)),
  });
}

export async function detectTrackedFace(
  video: HTMLVideoElement,
  container: HTMLElement,
): Promise<TrackedFace | null> {
  return (await detectTrackedFaceFrame(video, container))?.face ?? null;
}
