import type {
  FaceLandmarker,
  NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import {
  PERF_MEASUREMENT_ENABLED,
  recordFaceInferencePerfSample,
} from "./performanceMeasurement";

export type FaceAnchorPoint = {
  x: number;
  y: number;
};

export type OverlayGeometry = {
  cropOffsetX: number;
  cropOffsetY: number;
  devicePixelRatio: number;
  mirrored: boolean;
  objectFit: string;
  overlayHeight: number;
  overlayWidth: number;
  renderedHeight: number;
  renderedWidth: number;
};

export type FacePose = {
  centerX: number;
  centerY: number;
  confidence: number;
  height: number;
  pitch: number;
  roll: number;
  scale: number;
  width: number;
  yaw: number;
};

export type TrackedFace = FacePose & {
  browScale: number;
  brows: FaceAnchorPoint;
  center: FaceAnchorPoint;
  cheek: FaceAnchorPoint;
  eyes: FaceAnchorPoint;
  faceHeight: number;
  faceWidth: number;
  faceWidthPixels: number;
  forehead: FaceAnchorPoint;
  leftCheek: FaceAnchorPoint;
  leftEye: FaceAnchorPoint;
  leftFaceEdge: FaceAnchorPoint;
  leftTemple: FaceAnchorPoint;
  mouth: FaceAnchorPoint;
  lowerLip: FaceAnchorPoint;
  mouthOpen: number;
  mouthPucker: number;
  mouthRotation: number;
  mouthScale: number;
  mouthShift: number;
  mouthYawScale: number;
  nose: FaceAnchorPoint;
  rightEye: FaceAnchorPoint;
  rightCheek: FaceAnchorPoint;
  rightFaceEdge: FaceAnchorPoint;
  rightTemple: FaceAnchorPoint;
  rotation: number;
  scale: number;
  upperLip: FaceAnchorPoint;
  debugLandmarks?: FaceAnchorPoint[];
  geometry: OverlayGeometry;
};

const MEDIAPIPE_VERSION = "1.0.0";
const WASM_ROOT =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const FACE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

type FaceInferenceInputMode = "downscaled" | "original";

const FACE_INFERENCE_INPUT_MODE = "downscaled" as FaceInferenceInputMode;
const FACE_INFERENCE_MAX_WIDTH = 480;
const FACE_INFERENCE_MAX_HEIGHT = 270;

// MediaPipe FaceLandmarker는 VIDEO 모드에서 단일 영상의 시간축 추적을 전제하므로,
// 로컬/원격처럼 서로 다른 영상을 하나의 인스턴스로 번갈아 추론하면 추적이 손상됩니다.
// 영상 소스(poolKey)별로 인스턴스를 분리해 유지합니다.
type FaceLandmarkerPoolEntry = {
  consumers: number;
  lastDetectionTimestamp: number;
  promise: Promise<FaceLandmarker> | null;
};

export const DEFAULT_FACE_LANDMARKER_POOL_KEY = "default";
const faceLandmarkerPool = new Map<string, FaceLandmarkerPoolEntry>();
let faceInferenceCanvas: HTMLCanvasElement | null = null;
let faceInferenceContext: CanvasRenderingContext2D | null = null;
let faceInferenceDownscaleDisabled = false;

function getFaceLandmarkerPoolEntry(poolKey: string) {
  const existing = faceLandmarkerPool.get(poolKey);
  if (existing) return existing;

  const created: FaceLandmarkerPoolEntry = {
    consumers: 0,
    lastDetectionTimestamp: 0,
    promise: null,
  };
  faceLandmarkerPool.set(poolKey, created);
  return created;
}

function hasActiveFaceLandmarker() {
  return [...faceLandmarkerPool.values()].some((entry) => entry.promise !== null);
}

export type FaceLandmarkerDelegate = "GPU" | "CPU" | "unknown";
let faceLandmarkerDelegate: FaceLandmarkerDelegate = "unknown";

export const FACE_TRACKING_CONFIDENCE = {
  detection: 0.55,
  presence: 0.55,
  tracking: 0.5,
} as const;

async function createFaceLandmarker() {
  const { FaceLandmarker, FilesetResolver } = await import(
    "@mediapipe/tasks-vision"
  );
  const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

  try {
    const landmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        delegate: "GPU",
        modelAssetPath: FACE_LANDMARKER_MODEL,
      },
      minFaceDetectionConfidence: FACE_TRACKING_CONFIDENCE.detection,
      minFacePresenceConfidence: FACE_TRACKING_CONFIDENCE.presence,
      minTrackingConfidence: FACE_TRACKING_CONFIDENCE.tracking,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      runningMode: "VIDEO",
    });
    faceLandmarkerDelegate = "GPU";
    return landmarker;
  } catch {
    const landmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        delegate: "CPU",
        modelAssetPath: FACE_LANDMARKER_MODEL,
      },
      minFaceDetectionConfidence: FACE_TRACKING_CONFIDENCE.detection,
      minFacePresenceConfidence: FACE_TRACKING_CONFIDENCE.presence,
      minTrackingConfidence: FACE_TRACKING_CONFIDENCE.tracking,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      runningMode: "VIDEO",
    });
    faceLandmarkerDelegate = "CPU";
    return landmarker;
  }
}

export function getFaceLandmarkerDelegate() {
  return faceLandmarkerDelegate;
}

export function getFaceLandmarker(
  poolKey = DEFAULT_FACE_LANDMARKER_POOL_KEY,
) {
  const entry = getFaceLandmarkerPoolEntry(poolKey);
  if (!entry.promise) {
    entry.promise = createFaceLandmarker().catch((error) => {
      entry.promise = null;
      if (!hasActiveFaceLandmarker()) faceLandmarkerDelegate = "unknown";
      throw error;
    });
  }
  return entry.promise;
}

export function retainFaceLandmarker(
  poolKey = DEFAULT_FACE_LANDMARKER_POOL_KEY,
) {
  const entry = getFaceLandmarkerPoolEntry(poolKey);
  entry.consumers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.consumers = Math.max(0, entry.consumers - 1);
    const current = entry.promise;
    if (!current || entry.consumers > 0) return;
    void current.then((landmarker) => {
      if (entry.consumers === 0 && entry.promise === current) {
        landmarker.close();
        entry.promise = null;
        entry.lastDetectionTimestamp = 0;
        if (!hasActiveFaceLandmarker()) faceLandmarkerDelegate = "unknown";
      }
    }).catch(() => undefined);
  };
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

export function isVideoMirrored(video: HTMLVideoElement) {
  const transform = window.getComputedStyle(video).transform;
  if (!transform || transform === "none") return false;

  try {
    return new DOMMatrixReadOnly(transform).a < 0;
  } catch {
    return transform.includes("scaleX(-1)");
  }
}

export function getOverlayGeometry(
  video: HTMLVideoElement,
  overlay: HTMLElement,
): OverlayGeometry {
  const overlayRect = overlay.getBoundingClientRect();
  const videoRect = video.getBoundingClientRect();
  const overlayWidth = overlayRect.width || overlay.clientWidth;
  const overlayHeight = overlayRect.height || overlay.clientHeight;
  const videoBoxWidth = videoRect.width || overlayWidth;
  const videoBoxHeight = videoRect.height || overlayHeight;
  const sourceWidth = video.videoWidth || videoBoxWidth;
  const sourceHeight = video.videoHeight || videoBoxHeight;
  const objectFit = window.getComputedStyle(video).objectFit || "cover";
  const fitScale = objectFit === "contain"
    ? Math.min(videoBoxWidth / sourceWidth, videoBoxHeight / sourceHeight)
    : objectFit === "fill"
      ? 1
      : Math.max(videoBoxWidth / sourceWidth, videoBoxHeight / sourceHeight);
  const renderedWidth = objectFit === "fill" ? videoBoxWidth : sourceWidth * fitScale;
  const renderedHeight = objectFit === "fill" ? videoBoxHeight : sourceHeight * fitScale;
  const cropOffsetX =
    videoRect.left - overlayRect.left + (videoBoxWidth - renderedWidth) / 2;
  const cropOffsetY =
    videoRect.top - overlayRect.top + (videoBoxHeight - renderedHeight) / 2;

  return {
    cropOffsetX,
    cropOffsetY,
    devicePixelRatio: window.devicePixelRatio || 1,
    mirrored: isVideoMirrored(video),
    objectFit,
    overlayHeight,
    overlayWidth,
    renderedHeight,
    renderedWidth,
  };
}

function mapWithGeometry(
  point: FaceAnchorPoint,
  geometry: OverlayGeometry,
): FaceAnchorPoint {
  if (!geometry.overlayWidth || !geometry.overlayHeight) {
    return { x: point.x * 100, y: point.y * 100 };
  }
  const sourceX = geometry.mirrored ? 1 - point.x : point.x;
  return {
    x: ((sourceX * geometry.renderedWidth + geometry.cropOffsetX) / geometry.overlayWidth) * 100,
    y: ((point.y * geometry.renderedHeight + geometry.cropOffsetY) / geometry.overlayHeight) * 100,
  };
}

export function mapNormalizedLandmarkToOverlay(
  landmark: FaceAnchorPoint,
  video: HTMLVideoElement,
  overlay: HTMLElement,
  mirrored = isVideoMirrored(video),
) {
  return mapWithGeometry(landmark, {
    ...getOverlayGeometry(video, overlay),
    mirrored,
  });
}

export function createCoverPointMapper(
  video: HTMLVideoElement,
  overlay: HTMLElement,
): (point: FaceAnchorPoint) => FaceAnchorPoint {
  const geometry = getOverlayGeometry(video, overlay);

  return (point) => mapWithGeometry(point, geometry);
}

function resolveFaceInferenceSource(
  video: HTMLVideoElement,
): HTMLVideoElement | HTMLCanvasElement {
  if (
    FACE_INFERENCE_INPUT_MODE === "original" ||
    faceInferenceDownscaleDisabled
  ) {
    return video;
  }

  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (sourceWidth <= 0 || sourceHeight <= 0) return video;

  const scale = Math.min(
    1,
    FACE_INFERENCE_MAX_WIDTH / sourceWidth,
    FACE_INFERENCE_MAX_HEIGHT / sourceHeight,
  );
  if (scale >= 1) return video;

  const targetWidth = Math.max(1, Math.floor(sourceWidth * scale));
  const targetHeight = Math.max(1, Math.floor(sourceHeight * scale));

  try {
    if (!faceInferenceCanvas) {
      faceInferenceCanvas = document.createElement("canvas");
    }
    if (!faceInferenceContext) {
      faceInferenceContext = faceInferenceCanvas.getContext("2d");
    }
    if (!faceInferenceContext) {
      throw new Error("Unable to create the face inference canvas context.");
    }

    if (
      faceInferenceCanvas.width !== targetWidth ||
      faceInferenceCanvas.height !== targetHeight
    ) {
      faceInferenceCanvas.width = targetWidth;
      faceInferenceCanvas.height = targetHeight;
    }

    faceInferenceContext.drawImage(
      video,
      0,
      0,
      targetWidth,
      targetHeight,
    );
    return faceInferenceCanvas;
  } catch {
    faceInferenceDownscaleDisabled = true;
    return video;
  }
}

export async function detectTrackedFace(
  video: HTMLVideoElement,
  overlay: HTMLElement,
  includeDebugLandmarks = false,
  poolKey = DEFAULT_FACE_LANDMARKER_POOL_KEY,
): Promise<TrackedFace | null> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

  const entry = getFaceLandmarkerPoolEntry(poolKey);
  const landmarker = await getFaceLandmarker(poolKey);
  const timestamp = Math.max(
    performance.now(),
    entry.lastDetectionTimestamp + 1,
  );
  entry.lastDetectionTimestamp = timestamp;
  const inferenceStartedAt = PERF_MEASUREMENT_ENABLED ? performance.now() : 0;
  const inferenceSource = resolveFaceInferenceSource(video);
  let result: ReturnType<FaceLandmarker["detectForVideo"]>;
  try {
    try {
      result = landmarker.detectForVideo(inferenceSource, timestamp);
    } catch (error) {
      if (inferenceSource === video) throw error;

      faceInferenceDownscaleDisabled = true;
      const fallbackTimestamp = Math.max(
        performance.now(),
        entry.lastDetectionTimestamp + 1,
      );
      entry.lastDetectionTimestamp = fallbackTimestamp;
      result = landmarker.detectForVideo(video, fallbackTimestamp);
    }
  } catch (error) {
    if (PERF_MEASUREMENT_ENABLED) {
      recordFaceInferencePerfSample({
        startedAt: inferenceStartedAt,
        endedAt: performance.now(),
        hasLandmarks: false,
        overlay,
        video,
      });
    }
    throw error;
  }
  const landmarks = result.faceLandmarks[0];
  if (PERF_MEASUREMENT_ENABLED) {
    recordFaceInferencePerfSample({
      startedAt: inferenceStartedAt,
      endedAt: performance.now(),
      hasLandmarks: Boolean(landmarks),
      overlay,
      video,
    });
  }
  if (!landmarks) return null;

  const leftEye = averageLandmarks(landmarks, [33, 133, 468]);
  const rightEye = averageLandmarks(landmarks, [263, 362, 473]);
  const leftBrow = averageLandmarks(landmarks, [70, 63, 105, 66, 107]);
  const rightBrow = averageLandmarks(landmarks, [336, 296, 334, 293, 300]);
  // FaceLandmarker.FACE_LANDMARKS_LIPS의 입꼬리/중앙 연결점입니다.
  const leftMouth = averageLandmarks(landmarks, [61]);
  const rightMouth = averageLandmarks(landmarks, [291]);
  const upperLip = averageLandmarks(landmarks, [0, 13]);
  const lowerLip = averageLandmarks(landmarks, [14, 17]);
  const faceLeft = averageLandmarks(landmarks, [234, 93, 132]);
  const faceRight = averageLandmarks(landmarks, [454, 323, 361]);
  const cheekLeft = averageLandmarks(landmarks, [50, 101, 118]);
  const cheekRight = averageLandmarks(landmarks, [280, 330, 347]);
  const templeLeft = averageLandmarks(landmarks, [127, 162, 21, 54]);
  const templeRight = averageLandmarks(landmarks, [356, 389, 251, 284]);
  const faceTop = averageLandmarks(landmarks, [10, 109, 338]);
  const faceBottom = averageLandmarks(landmarks, [152, 175, 377]);
  const rawAnchors = {
    brows: {
      x: (leftBrow.x + rightBrow.x) / 2,
      y: (leftBrow.y + rightBrow.y) / 2,
    },
    cheek: cheekLeft,
    eyes: {
      x: (leftEye.x + rightEye.x) / 2,
      y: (leftEye.y + rightEye.y) / 2,
    },
    forehead: faceTop,
    mouth: {
      x: (leftMouth.x + rightMouth.x) / 2,
      y: (leftMouth.y + rightMouth.y) / 2,
    },
    nose: averageLandmarks(landmarks, [1, 4]),
  };
  const geometry = getOverlayGeometry(video, overlay);
  const mapPointToCover = createCoverPointMapper(video, overlay);
  const mappedLeftEye = mapPointToCover(leftEye);
  const mappedRightEye = mapPointToCover(rightEye);
  const mappedFaceLeft = mapPointToCover(faceLeft);
  const mappedFaceRight = mapPointToCover(faceRight);
  const mappedFaceTop = mapPointToCover(faceTop);
  const mappedFaceBottom = mapPointToCover(faceBottom);
  const [mappedLeftFaceEdge, mappedRightFaceEdge] = [mappedFaceLeft, mappedFaceRight]
    .sort((a, b) => a.x - b.x);
  const [mappedLeftCheek, mappedRightCheek] = [
    mapPointToCover(cheekLeft),
    mapPointToCover(cheekRight),
  ].sort((a, b) => a.x - b.x);
  const [mappedLeftTemple, mappedRightTemple] = [
    mapPointToCover(templeLeft),
    mapPointToCover(templeRight),
  ].sort((a, b) => a.x - b.x);
  const faceWidth = Math.hypot(
    mappedFaceRight.x - mappedFaceLeft.x,
    mappedFaceRight.y - mappedFaceLeft.y,
  );
  const faceHeight = Math.hypot(
    mappedFaceBottom.x - mappedFaceTop.x,
    mappedFaceBottom.y - mappedFaceTop.y,
  );
  const faceWidthPixels = Math.hypot(
    ((mappedFaceRight.x - mappedFaceLeft.x) / 100) * overlay.clientWidth,
    ((mappedFaceRight.y - mappedFaceLeft.y) / 100) * overlay.clientHeight,
  );
  const faceHeightPixels = Math.hypot(
    ((mappedFaceBottom.x - mappedFaceTop.x) / 100) * overlay.clientWidth,
    ((mappedFaceBottom.y - mappedFaceTop.y) / 100) * overlay.clientHeight,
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
    ((mappedRightMouth.x - mappedLeftMouth.x) / 100) * overlay.clientWidth,
    ((mappedRightMouth.y - mappedLeftMouth.y) / 100) * overlay.clientHeight,
  );
  const mouthHeight = Math.hypot(
    ((mappedLowerLip.x - mappedUpperLip.x) / 100) * overlay.clientWidth,
    ((mappedLowerLip.y - mappedUpperLip.y) / 100) * overlay.clientHeight,
  );
  const landmarkMouthOpen = Math.min(
    1,
    Math.max(0, (mouthHeight / Math.max(1, mouthWidth) - 0.08) / 0.34),
  );
  const blendshapeCategories = result.faceBlendshapes[0]?.categories ?? [];
  const blendshapeScore = (name: string) =>
    blendshapeCategories.find((category) => category.categoryName === name)
      ?.score ?? 0;
  const jawOpen = blendshapeScore("jawOpen");
  const mouthClose = blendshapeScore("mouthClose");
  const mouthPucker = Math.max(
    blendshapeScore("mouthPucker"),
    blendshapeScore("mouthFunnel") * 0.85,
  );
  const mouthOpen = Math.min(
    1,
    Math.max(landmarkMouthOpen, jawOpen * 0.92) * (1 - mouthClose * 0.2),
  );
  const eyeDistancePixels = Math.hypot(
    ((mappedRightEye.x - mappedLeftEye.x) / 100) * overlay.clientWidth,
    ((mappedRightEye.y - mappedLeftEye.y) / 100) * overlay.clientHeight,
  );
  const browDistancePixels = Math.hypot(
    ((mappedRightBrow.x - mappedLeftBrow.x) / 100) * overlay.clientWidth,
    ((mappedRightBrow.y - mappedLeftBrow.y) / 100) * overlay.clientHeight,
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
  const matrix = result.facialTransformationMatrixes[0]?.data;
  const rawYawRadians = matrix && matrix.length >= 11
    ? Math.atan2(matrix[8], matrix[10])
    : 0;
  const rawPitchRadians = matrix && matrix.length >= 11
    ? Math.atan2(-matrix[9], Math.hypot(matrix[8], matrix[10]))
    : 0;
  // 화면이 mirror면 좌표와 yaw 부호를 함께 한 번만 반전합니다.
  const yaw = rawYawRadians * (180 / Math.PI) * (geometry.mirrored ? -1 : 1);
  const pitch = rawPitchRadians * (180 / Math.PI);
  const mouthYawScale = Math.min(1, Math.max(0.74, Math.cos(rawYawRadians)));
  const mouthShift = Math.min(4, Math.max(-4, (yaw / 35) * 3.4));
  const faceScale = Math.min(
    2,
    Math.max(0.55, (faceWidthPixels / 165 + faceHeightPixels / 215) / 2),
  );

  return {
    browScale: Math.min(
      1.24,
      Math.max(0.84, browDistancePixels / Math.max(1, eyeDistancePixels)),
    ),
    brows: mapPointToCover(rawAnchors.brows),
    center: faceCenter,
    centerX: faceCenter.x,
    centerY: faceCenter.y,
    cheek: mapPointToCover(rawAnchors.cheek),
    confidence: 1,
    debugLandmarks: includeDebugLandmarks
      ? landmarks.map(mapPointToCover)
      : undefined,
    eyes: mapPointToCover(rawAnchors.eyes),
    faceHeight,
    faceWidth,
    faceWidthPixels,
    forehead: mapPointToCover(rawAnchors.forehead),
    geometry,
    height: faceHeight,
    leftCheek: mappedLeftCheek,
    leftEye: mappedLeftEye,
    leftFaceEdge: mappedLeftFaceEdge,
    leftTemple: mappedLeftTemple,
    lowerLip: mappedLowerLip,
    mouth: mapPointToCover(rawAnchors.mouth),
    mouthOpen,
    mouthPucker,
    mouthRotation,
    mouthScale: Math.min(
      1.32,
      Math.max(0.78, mouthWidth / Math.max(1, eyeDistancePixels * 0.72)),
    ),
    mouthShift,
    mouthYawScale,
    nose: mapPointToCover(rawAnchors.nose),
    pitch,
    rightEye: mappedRightEye,
    rightCheek: mappedRightCheek,
    rightFaceEdge: mappedRightFaceEdge,
    rightTemple: mappedRightTemple,
    roll: rotation,
    rotation,
    scale: faceScale,
    upperLip: mappedUpperLip,
    width: faceWidth,
    yaw,
  };
}
