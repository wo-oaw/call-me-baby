import {
  getFaceInferenceSchedulerDiagnostics,
  resetFaceInferenceSchedulerDiagnostics,
} from "./faceInferenceScheduler";

export const PERF_STORAGE_KEY = "callmebaby-perf-baseline";
export const PERF_WARMUP_DURATION_MS = 5_000;
export const PERF_MEASUREMENT_DURATION_MS = 30_000;

export const PERF_MEASUREMENT_ENABLED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("perf") === "1";

type NotAvailable = "N/A";
type PerfPhase = "idle" | "warmup" | "measuring" | "complete";

type HeapMemory = {
  usedJSHeapSize: number;
};

type PerformanceWithMemory = Performance & {
  memory?: HeapMemory;
};

type VideoMeasurement = {
  source: string;
  originalWidth: number;
  originalHeight: number;
  displayedWidth: number;
  displayedHeight: number;
};

export type PerformanceBaselineResult = {
  schemaVersion: 1;
  storageKey: typeof PERF_STORAGE_KEY;
  measuredAt: string;
  warmupSeconds: 5;
  measurementSeconds: 30;
  rendering: {
    averageFps: number;
    minimumFps: number;
    p95FrameTimeMs: number;
    totalFrames: number;
  };
  inference: {
    averageFps: number;
    totalCount: number;
    averageTimeMs: number;
    p95TimeMs: number;
    maximumTimeMs: number;
  };
  tracking: {
    missingLandmarkCount: number;
    failureRatePercent: number;
    recoveryCount: number;
    averageRecoveryTimeMs: number;
    maximumRecoveryTimeMs: number;
  };
  longTasks: {
    supported: boolean;
    count: number | NotAvailable;
    totalTimeMs: number | NotAvailable;
    averageTimeMs: number | NotAvailable;
    maximumTimeMs: number | NotAvailable;
  };
  heap: {
    supported: boolean;
    startMb: number | NotAvailable;
    endMb: number | NotAvailable;
    maximumMb: number | NotAvailable;
    increaseMb: number | NotAvailable;
  };
  settings: {
    faceInferenceIntervalMs: number | NotAvailable;
    pointerMode: "coarse" | "fine";
    videos: VideoMeasurement[];
    selectedStickerId: string;
    browser: string;
    screen: string;
  };
};

export type PerformancePanelSnapshot = {
  phase: PerfPhase;
  remainingMs: number;
  result: PerformanceBaselineResult | null;
};

export type FaceInferencePerfSample = {
  startedAt: number;
  endedAt: number;
  hasLandmarks: boolean;
  inferenceIntervalMs?: number;
  overlay: HTMLElement;
  video: HTMLVideoElement;
};

type TrackingState = {
  facePresent: boolean | null;
  hasObservedFace: boolean;
  lostAt: number | null;
};

type RuntimeMeasurement = {
  active: boolean;
  wallClockStartedAt: number;
  warmupEndsAt: number;
  measurementEndsAt: number;
  measurementWindowStarted: boolean;
  rafId: number | null;
  updateTimerId: number | null;
  completionTimerId: number | null;
  previousFrameAt: number | null;
  frameCount: number;
  frameTimes: number[];
  inferenceDurations: number[];
  missingLandmarkCount: number;
  recoveryDurations: number[];
  trackingBySource: Map<string, TrackingState>;
  longTaskObserver: PerformanceObserver | null;
  longTaskSupported: boolean;
  longTaskDurations: number[];
  heapSupported: boolean;
  heapStartBytes: number | null;
  heapEndBytes: number | null;
  heapMaximumBytes: number | null;
  inferenceIntervalMs: number | null;
  videos: Map<string, VideoMeasurement>;
};

const listeners = new Set<() => void>();
let latestInferenceIntervalMs: number | null = null;

function readStoredResult(): PerformanceBaselineResult | null {
  if (!PERF_MEASUREMENT_ENABLED) return null;

  try {
    const stored = window.localStorage.getItem(PERF_STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as Partial<PerformanceBaselineResult>;
    return parsed.schemaVersion === 1 ? (parsed as PerformanceBaselineResult) : null;
  } catch {
    return null;
  }
}

const storedResult = readStoredResult();
let snapshot: PerformancePanelSnapshot = {
  phase: storedResult ? "complete" : "idle",
  remainingMs: 0,
  result: storedResult,
};
let runtime: RuntimeMeasurement | null = null;

function round(value: number, digits = 2) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function average(values: number[]) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function percentile(values: number[], percentileValue: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(
    0,
    Math.min(sorted.length - 1, Math.ceil(percentileValue * sorted.length) - 1),
  );
  return sorted[index];
}

function bytesToMb(bytes: number) {
  return round(bytes / (1024 * 1024));
}

function readHeapBytes() {
  const memory = (performance as PerformanceWithMemory).memory;
  return typeof memory?.usedJSHeapSize === "number"
    ? memory.usedJSHeapSize
    : null;
}

function publish(next: PerformancePanelSnapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function publishProgress(now = performance.now()) {
  const current = runtime;
  if (!current?.active) return;

  if (now < current.warmupEndsAt) {
    publish({
      phase: "warmup",
      remainingMs: Math.max(0, current.warmupEndsAt - now),
      result: null,
    });
    return;
  }

  publish({
    phase: "measuring",
    remainingMs: Math.max(0, current.measurementEndsAt - now),
    result: null,
  });
}

function beginMeasurementWindow(current: RuntimeMeasurement) {
  if (current.measurementWindowStarted) return;
  current.measurementWindowStarted = true;

  const heapBytes = readHeapBytes();
  current.heapSupported = heapBytes !== null;
  current.heapStartBytes = heapBytes;
  current.heapMaximumBytes = heapBytes;
}

function sampleHeap(current: RuntimeMeasurement) {
  if (!current.measurementWindowStarted || !current.heapSupported) return;
  const heapBytes = readHeapBytes();
  if (heapBytes === null) return;
  current.heapMaximumBytes = Math.max(current.heapMaximumBytes ?? heapBytes, heapBytes);
}

function processLongTaskEntries(
  current: RuntimeMeasurement,
  entries: PerformanceEntry[],
) {
  entries.forEach((entry) => {
    const entryEnd = entry.startTime + entry.duration;
    if (
      entry.startTime < current.warmupEndsAt ||
      entry.startTime >= current.measurementEndsAt
    ) {
      return;
    }

    const clippedEnd = Math.min(entryEnd, current.measurementEndsAt);
    const duration = clippedEnd - entry.startTime;
    if (duration > 0) current.longTaskDurations.push(duration);
  });
}

function startLongTaskObserver(current: RuntimeMeasurement) {
  if (typeof PerformanceObserver === "undefined") return;

  try {
    const observer = new PerformanceObserver((list) => {
      if (!current.active) return;
      processLongTaskEntries(current, list.getEntries());
    });
    observer.observe({ entryTypes: ["longtask"] });
    current.longTaskObserver = observer;
    current.longTaskSupported = true;
  } catch {
    current.longTaskObserver = null;
    current.longTaskSupported = false;
  }
}

function stopRuntime(current: RuntimeMeasurement) {
  current.active = false;
  if (current.rafId !== null) window.cancelAnimationFrame(current.rafId);
  if (current.updateTimerId !== null) window.clearInterval(current.updateTimerId);
  if (current.completionTimerId !== null) {
    window.clearTimeout(current.completionTimerId);
  }
  if (current.longTaskObserver) {
    processLongTaskEntries(current, current.longTaskObserver.takeRecords());
    current.longTaskObserver.disconnect();
  }
}

function resolveSelectedStickerId() {
  const selectedOption = document.querySelector<HTMLElement>(
    "[data-sticker-option][aria-pressed='true']",
  );
  if (selectedOption?.dataset.stickerOption) {
    return selectedOption.dataset.stickerOption;
  }

  const placedEffects = document.querySelectorAll<HTMLElement>(
    "[data-sticker-effect]",
  );
  return placedEffects.item(placedEffects.length - 1)?.dataset.stickerEffect ?? "none";
}

function buildResult(current: RuntimeMeasurement): PerformanceBaselineResult {
  const frameTimes = current.frameTimes.filter((duration) => duration > 0);
  const maximumFrameTime = frameTimes.length > 0 ? Math.max(...frameTimes) : 0;
  const inferenceCount = current.inferenceDurations.length;
  const recoveryCount = current.recoveryDurations.length;
  const longTaskCount = current.longTaskDurations.length;

  const heapEndBytes = current.heapSupported ? readHeapBytes() : null;
  current.heapEndBytes = heapEndBytes;
  if (heapEndBytes !== null) {
    current.heapMaximumBytes = Math.max(
      current.heapMaximumBytes ?? heapEndBytes,
      heapEndBytes,
    );
  }

  return {
    schemaVersion: 1,
    storageKey: PERF_STORAGE_KEY,
    measuredAt: new Date(
      current.wallClockStartedAt + PERF_WARMUP_DURATION_MS,
    ).toISOString(),
    warmupSeconds: 5,
    measurementSeconds: 30,
    rendering: {
      averageFps: round(
        (current.frameCount * 1000) / PERF_MEASUREMENT_DURATION_MS,
      ),
      minimumFps: maximumFrameTime > 0 ? round(1000 / maximumFrameTime) : 0,
      p95FrameTimeMs: round(percentile(frameTimes, 0.95)),
      totalFrames: current.frameCount,
    },
    inference: {
      averageFps: round(
        (inferenceCount * 1000) / PERF_MEASUREMENT_DURATION_MS,
      ),
      totalCount: inferenceCount,
      averageTimeMs: round(average(current.inferenceDurations)),
      p95TimeMs: round(percentile(current.inferenceDurations, 0.95)),
      maximumTimeMs:
        inferenceCount > 0 ? round(Math.max(...current.inferenceDurations)) : 0,
    },
    tracking: {
      missingLandmarkCount: current.missingLandmarkCount,
      failureRatePercent:
        inferenceCount > 0
          ? round((current.missingLandmarkCount / inferenceCount) * 100)
          : 0,
      recoveryCount,
      averageRecoveryTimeMs: round(average(current.recoveryDurations)),
      maximumRecoveryTimeMs:
        recoveryCount > 0 ? round(Math.max(...current.recoveryDurations)) : 0,
    },
    longTasks: current.longTaskSupported
      ? {
          supported: true,
          count: longTaskCount,
          totalTimeMs: round(
            current.longTaskDurations.reduce((sum, value) => sum + value, 0),
          ),
          averageTimeMs: round(average(current.longTaskDurations)),
          maximumTimeMs:
            longTaskCount > 0
              ? round(Math.max(...current.longTaskDurations))
              : 0,
        }
      : {
          supported: false,
          count: "N/A",
          totalTimeMs: "N/A",
          averageTimeMs: "N/A",
          maximumTimeMs: "N/A",
        },
    heap:
      current.heapSupported &&
      current.heapStartBytes !== null &&
      current.heapEndBytes !== null &&
      current.heapMaximumBytes !== null
        ? {
            supported: true,
            startMb: bytesToMb(current.heapStartBytes),
            endMb: bytesToMb(current.heapEndBytes),
            maximumMb: bytesToMb(current.heapMaximumBytes),
            increaseMb: bytesToMb(
              current.heapEndBytes - current.heapStartBytes,
            ),
          }
        : {
            supported: false,
            startMb: "N/A",
            endMb: "N/A",
            maximumMb: "N/A",
            increaseMb: "N/A",
          },
    settings: {
      faceInferenceIntervalMs:
        current.inferenceIntervalMs ?? latestInferenceIntervalMs ?? "N/A",
      pointerMode: window.matchMedia("(pointer: coarse)").matches
        ? "coarse"
        : "fine",
      videos: [...current.videos.values()],
      selectedStickerId: resolveSelectedStickerId(),
      browser: navigator.userAgent,
      screen: `${window.screen.width}x${window.screen.height} @ ${window.devicePixelRatio}x DPR`,
    },
  };
}

function finishMeasurement(current: RuntimeMeasurement) {
  if (!current.active || runtime !== current) return;
  beginMeasurementWindow(current);
  sampleHeap(current);
  stopRuntime(current);

  const result = buildResult(current);
  runtime = null;

  try {
    window.localStorage.setItem(PERF_STORAGE_KEY, JSON.stringify(result));
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }

  console.info("[CallMeBaby performance baseline]", result);
  if (import.meta.env.DEV) {
    console.info(
      "[CallMeBaby face inference scheduler]",
      getFaceInferenceSchedulerDiagnostics(),
    );
  }
  publish({ phase: "complete", remainingMs: 0, result });
}

function measureAnimationFrame(now: number, current: RuntimeMeasurement) {
  if (!current.active || runtime !== current) return;

  if (now >= current.warmupEndsAt) beginMeasurementWindow(current);

  if (now >= current.warmupEndsAt && now <= current.measurementEndsAt) {
    current.frameCount += 1;
    if (
      current.previousFrameAt !== null &&
      current.previousFrameAt >= current.warmupEndsAt
    ) {
      current.frameTimes.push(now - current.previousFrameAt);
    }
  }
  current.previousFrameAt = now;

  if (now < current.measurementEndsAt) {
    current.rafId = window.requestAnimationFrame((nextNow) =>
      measureAnimationFrame(nextNow, current),
    );
  }
}

export function getPerformancePanelSnapshot() {
  return snapshot;
}

export function subscribeToPerformancePanel(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function registerFaceInferenceInterval(intervalMs: number) {
  if (!PERF_MEASUREMENT_ENABLED) return;
  latestInferenceIntervalMs = intervalMs;
}

export function recordFaceInferencePerfSample(sample: FaceInferencePerfSample) {
  const current = runtime;
  if (
    !PERF_MEASUREMENT_ENABLED ||
    !current?.active ||
    sample.startedAt < current.warmupEndsAt ||
    sample.endedAt > current.measurementEndsAt
  ) {
    return;
  }

  beginMeasurementWindow(current);
  current.inferenceIntervalMs =
    sample.inferenceIntervalMs ?? latestInferenceIntervalMs;
  current.inferenceDurations.push(sample.endedAt - sample.startedAt);

  const source =
    sample.overlay.closest<HTMLElement>("[data-livekit-video-slot]")?.dataset
      .livekitVideoSlot ??
    sample.overlay.closest<HTMLElement>("[data-mediapipe-overlay]")?.dataset
      .mediapipeOverlay ??
    "unknown";

  if (!current.videos.has(source)) {
    const displayedRect = sample.video.getBoundingClientRect();
    current.videos.set(source, {
      source,
      originalWidth: sample.video.videoWidth,
      originalHeight: sample.video.videoHeight,
      displayedWidth: round(displayedRect.width),
      displayedHeight: round(displayedRect.height),
    });
  }

  if (!sample.hasLandmarks) current.missingLandmarkCount += 1;

  const trackingState = current.trackingBySource.get(source) ?? {
    facePresent: null,
    hasObservedFace: false,
    lostAt: null,
  };

  if (trackingState.facePresent === null) {
    trackingState.facePresent = sample.hasLandmarks;
    trackingState.hasObservedFace = sample.hasLandmarks;
  } else if (!sample.hasLandmarks) {
    if (trackingState.facePresent && trackingState.hasObservedFace) {
      trackingState.lostAt = sample.endedAt;
    }
    trackingState.facePresent = false;
  } else {
    if (
      !trackingState.facePresent &&
      trackingState.hasObservedFace &&
      trackingState.lostAt !== null
    ) {
      current.recoveryDurations.push(sample.endedAt - trackingState.lostAt);
    }
    trackingState.facePresent = true;
    trackingState.hasObservedFace = true;
    trackingState.lostAt = null;
  }

  current.trackingBySource.set(source, trackingState);
}

export function startPerformanceMeasurement() {
  if (!PERF_MEASUREMENT_ENABLED || runtime?.active) return;

  resetFaceInferenceSchedulerDiagnostics();
  const startedAt = performance.now();
  const current: RuntimeMeasurement = {
    active: true,
    wallClockStartedAt: Date.now(),
    warmupEndsAt: startedAt + PERF_WARMUP_DURATION_MS,
    measurementEndsAt:
      startedAt + PERF_WARMUP_DURATION_MS + PERF_MEASUREMENT_DURATION_MS,
    measurementWindowStarted: false,
    rafId: null,
    updateTimerId: null,
    completionTimerId: null,
    previousFrameAt: null,
    frameCount: 0,
    frameTimes: [],
    inferenceDurations: [],
    missingLandmarkCount: 0,
    recoveryDurations: [],
    trackingBySource: new Map(),
    longTaskObserver: null,
    longTaskSupported: false,
    longTaskDurations: [],
    heapSupported: false,
    heapStartBytes: null,
    heapEndBytes: null,
    heapMaximumBytes: null,
    inferenceIntervalMs: latestInferenceIntervalMs,
    videos: new Map(),
  };
  runtime = current;

  startLongTaskObserver(current);
  publishProgress(startedAt);

  current.rafId = window.requestAnimationFrame((now) =>
    measureAnimationFrame(now, current),
  );
  current.updateTimerId = window.setInterval(() => {
    if (!current.active) return;
    const now = performance.now();
    if (now >= current.measurementEndsAt) {
      finishMeasurement(current);
      return;
    }
    if (now >= current.warmupEndsAt) {
      beginMeasurementWindow(current);
      sampleHeap(current);
    }
    publishProgress(now);
  }, 500);
  current.completionTimerId = window.setTimeout(
    () => finishMeasurement(current),
    PERF_WARMUP_DURATION_MS + PERF_MEASUREMENT_DURATION_MS,
  );
}

export function cancelActivePerformanceMeasurement() {
  const current = runtime;
  if (!current) return;
  stopRuntime(current);
  runtime = null;
  publish({
    phase: snapshot.result ? "complete" : "idle",
    remainingMs: 0,
    result: snapshot.result,
  });
}

export function resetPerformanceMeasurement() {
  cancelActivePerformanceMeasurement();
  try {
    window.localStorage.removeItem(PERF_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
  publish({ phase: "idle", remainingMs: 0, result: null });
}

export function serializePerformanceResult(result: PerformanceBaselineResult) {
  return JSON.stringify(result, null, 2);
}
