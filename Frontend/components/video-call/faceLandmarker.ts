import type {
  FaceLandmarker,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";

export type FaceAnchorPoint = {
  x: number;
  y: number;
};

export type TrackedFace = {
  browScale: number;
  brows: FaceAnchorPoint;
  center: FaceAnchorPoint;
  cheek: FaceAnchorPoint;
  eyes: FaceAnchorPoint;
  faceHeight: number;
  faceWidth: number;
  forehead: FaceAnchorPoint;
  leftEye: FaceAnchorPoint;
  mouth: FaceAnchorPoint;
  mouthOpen: number;
  mouthRotation: number;
  mouthScale: number;
  nose: FaceAnchorPoint;
  rightEye: FaceAnchorPoint;
  rotation: number;
  scale: number;
};

const MEDIAPIPE_VERSION = "1.0.0";
const WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const FACE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

let faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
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
  }).catch(() =>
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
    }),
  );
}

export function getFaceLandmarker() {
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

export async function detectTrackedFace(
  video: HTMLVideoElement,
  container: HTMLElement,
): Promise<TrackedFace | null> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

  const landmarker = await getFaceLandmarker();
  const timestamp = Math.max(performance.now(), lastDetectionTimestamp + 1);
  lastDetectionTimestamp = timestamp;
  const landmarks = landmarker.detectForVideo(video, timestamp).faceLandmarks[0];
  if (!landmarks) return null;

  const leftEye = averageLandmarks(landmarks, [33, 133, 468]);
  const rightEye = averageLandmarks(landmarks, [263, 362, 473]);
  const leftBrow = averageLandmarks(landmarks, [70, 63, 105, 66, 107]);
  const rightBrow = averageLandmarks(landmarks, [336, 296, 334, 293, 300]);
  const leftMouth = averageLandmarks(landmarks, [61, 78]);
  const rightMouth = averageLandmarks(landmarks, [291, 308]);
  const upperLip = averageLandmarks(landmarks, [0, 13]);
  const lowerLip = averageLandmarks(landmarks, [14, 17]);
  const faceLeft = averageLandmarks(landmarks, [234, 93, 132]);
  const faceRight = averageLandmarks(landmarks, [454, 323, 361]);
  const faceTop = averageLandmarks(landmarks, [10, 109, 338]);
  const faceBottom = averageLandmarks(landmarks, [152, 175, 377]);
  const rawAnchors = {
    brows: {
      x: (leftBrow.x + rightBrow.x) / 2,
      y: (leftBrow.y + rightBrow.y) / 2,
    },
    cheek: averageLandmarks(landmarks, [50, 101, 118]),
    eyes: {
      x: (leftEye.x + rightEye.x) / 2,
      y: (leftEye.y + rightEye.y) / 2,
    },
    forehead: faceTop,
    mouth: {
      x: (leftMouth.x + rightMouth.x + upperLip.x + lowerLip.x) / 4,
      y: (leftMouth.y + rightMouth.y + upperLip.y + lowerLip.y) / 4,
    },
    nose: averageLandmarks(landmarks, [1, 4]),
  };
  const mapPointToCover = createCoverPointMapper(video, container);
  const mappedLeftEye = mapPointToCover(leftEye);
  const mappedRightEye = mapPointToCover(rightEye);
  const mappedFaceLeft = mapPointToCover(faceLeft);
  const mappedFaceRight = mapPointToCover(faceRight);
  const mappedFaceTop = mapPointToCover(faceTop);
  const mappedFaceBottom = mapPointToCover(faceBottom);
  const faceWidth = Math.hypot(
    mappedFaceRight.x - mappedFaceLeft.x,
    mappedFaceRight.y - mappedFaceLeft.y,
  );
  const faceHeight = Math.hypot(
    mappedFaceBottom.x - mappedFaceTop.x,
    mappedFaceBottom.y - mappedFaceTop.y,
  );
  const faceCenter = {
    x: (mappedFaceLeft.x + mappedFaceRight.x) / 2,
    y: (mappedFaceTop.y + mappedFaceBottom.y) / 2,
  };
  const mappedLeftMouth = mapPointToCover(leftMouth);
  const mappedRightMouth = mapPointToCover(rightMouth);
  const mappedLeftBrow = mapPointToCover(leftBrow);
  const mappedRightBrow = mapPointToCover(rightBrow);
  const mappedUpperLip = mapPointToCover(upperLip);
  const mappedLowerLip = mapPointToCover(lowerLip);
  const mouthWidth = Math.hypot(
    ((mappedRightMouth.x - mappedLeftMouth.x) / 100) * container.clientWidth,
    ((mappedRightMouth.y - mappedLeftMouth.y) / 100) * container.clientHeight,
  );
  const mouthHeight = Math.hypot(
    ((mappedLowerLip.x - mappedUpperLip.x) / 100) * container.clientWidth,
    ((mappedLowerLip.y - mappedUpperLip.y) / 100) * container.clientHeight,
  );
  const mouthOpen = Math.min(
    1,
    Math.max(0, (mouthHeight / Math.max(1, mouthWidth) - 0.08) / 0.34),
  );
  const eyeDistancePixels = Math.hypot(
    ((mappedRightEye.x - mappedLeftEye.x) / 100) * container.clientWidth,
    ((mappedRightEye.y - mappedLeftEye.y) / 100) * container.clientHeight,
  );
  const browDistancePixels = Math.hypot(
    ((mappedRightBrow.x - mappedLeftBrow.x) / 100) * container.clientWidth,
    ((mappedRightBrow.y - mappedLeftBrow.y) / 100) * container.clientHeight,
  );
  let rotation =
    Math.atan2(
      mappedRightEye.y - mappedLeftEye.y,
      mappedRightEye.x - mappedLeftEye.x,
    ) *
    (180 / Math.PI);
  if (rotation > 90) rotation -= 180;
  if (rotation < -90) rotation += 180;
  let mouthRotation =
    Math.atan2(
      mappedRightMouth.y - mappedLeftMouth.y,
      mappedRightMouth.x - mappedLeftMouth.x,
    ) *
    (180 / Math.PI);
  if (mouthRotation > 90) mouthRotation -= 180;
  if (mouthRotation < -90) mouthRotation += 180;

  return {
    browScale: Math.min(
      1.24,
      Math.max(0.84, browDistancePixels / Math.max(1, eyeDistancePixels)),
    ),
    brows: mapPointToCover(rawAnchors.brows),
    center: faceCenter,
    cheek: mapPointToCover(rawAnchors.cheek),
    eyes: mapPointToCover(rawAnchors.eyes),
    faceHeight,
    faceWidth,
    forehead: mapPointToCover(rawAnchors.forehead),
    leftEye: mappedLeftEye,
    mouth: mapPointToCover(rawAnchors.mouth),
    mouthOpen,
    mouthRotation,
    mouthScale: Math.min(
      1.32,
      Math.max(0.78, mouthWidth / Math.max(1, eyeDistancePixels * 0.72)),
    ),
    nose: mapPointToCover(rawAnchors.nose),
    rightEye: mappedRightEye,
    rotation,
    scale: Math.min(2, Math.max(0.6, faceWidth / 32)),
  };
}
