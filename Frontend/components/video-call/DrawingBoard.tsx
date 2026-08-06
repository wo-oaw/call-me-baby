import {
  useRoomContext,
} from "@livekit/components-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ConnectionState, RoomEvent } from "livekit-client";
import { createPortal } from "react-dom";
import {
  CallRoomApiError,
  getCanvasSnapshot,
  saveCanvasSnapshot,
  saveDrawingToDiary,
  type CallRole,
  type DrawingSaveResult,
} from "../../api/callRooms";
import clearIcon from "../../assets/video-call/drawing/trash-kids.png";
import eraserIcon from "../../assets/video-call/drawing/eraser-kids.png";
import penIcon from "../../assets/video-call/drawing/pen-kids.png";
import redoIcon from "../../assets/video-call/drawing/redo.svg";
import undoIcon from "../../assets/video-call/drawing/undo.svg";
import { MediaStatusBadge } from "./ParentMediaStatus";
import { FloatingPanel } from "./FloatingPanel";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import type { CameraTransition } from "./useCameraToggle";
import {
  type DrawingParticipant,
  clampPointerPercent,
} from "./drawingPointerChannel";
import {
  CANVAS_SNAPSHOT_DEBOUNCE_MS,
  SerialCanvasSnapshotSaver,
  chooseLatestCanvasSnapshot,
  createRasterSnapshotObject,
  deleteLocalCanvasSnapshot,
  getLocalCanvasSnapshot,
  readRasterSnapshotObject,
  saveLocalCanvasSnapshot,
  type LocalCanvasSnapshot,
} from "./canvasSnapshot";

type DrawingBoardProps = {
  callRoomId?: number;
  childId?: number;
  cameraTransition?: CameraTransition;
  conversationPet?: ReactNode;
  conversationPetOpen?: boolean;
  finalizing?: boolean;
  hidden?: boolean;
  interactionAvailable?: boolean;
  localProfileImage?: string | null;
  microphoneOn: boolean;
  onSaved?: (result: DrawingSaveResult) => void;
  remoteName: string;
  remoteMicrophoneOn?: boolean;
  remoteProfileImage?: string | null;
  sessionOverlay?: ReactNode;
  toolbarHost?: HTMLElement | null;
  viewerRole?: CallRole;
};

export type DrawingBoardHandle = {
  flushTemporarySnapshot: () => Promise<void>;
  saveIfNeeded: () => Promise<DrawingSaveResult | null>;
};

type DrawingTool = "pen" | "eraser";
type DrawingPoint = { x: number; y: number };
type DrawingStrokeSegment = {
  color: string;
  from: DrawingPoint;
  strokeWidth: number;
  to: DrawingPoint;
  tool: DrawingTool;
};
type CompactDrawingStrokeSegment = [
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  strokeWidth: number,
  tool: DrawingTool,
];
type DrawingPointerState = DrawingPoint & {
  active: boolean;
  visible: boolean;
};
type DrawingMessage =
  | {
      type: "pointer";
      participant: DrawingParticipant;
      point: DrawingPoint;
      active: boolean;
      visible: boolean;
    }
  | {
      type: "stroke";
      participant: DrawingParticipant;
      from: DrawingPoint;
      to: DrawingPoint;
      color: string;
      strokeWidth: number;
      tool: DrawingTool;
    }
  | {
      type: "stroke-batch";
      participant: DrawingParticipant;
      strokes: DrawingStrokeSegment[];
    }
  | {
      type: "stroke-batch-v2";
      participant: DrawingParticipant;
      strokes: CompactDrawingStrokeSegment[];
    }
  | {
      type: "stroke-end";
      participant: DrawingParticipant;
    }
  | {
      type: "capabilities";
      participant: DrawingParticipant;
      strokeBatch: true;
      compactStrokeBatch?: true;
    }
  | {
      type: "drawing-state-request";
      participant: DrawingParticipant;
    }
  | {
      type: "drawing-state";
      participant: DrawingParticipant;
      image: null;
    }
  | {
      type: "drawing-image-chunk";
      participant: DrawingParticipant;
      transferId: string;
      index: number;
      total: number;
      data: string;
      replaceHistory: boolean;
    }
  | { type: "drawing"; image: string }
  | { type: "clear" };

const DRAWING_DATA_TOPIC = "callmebaby-drawing";
const LEGACY_DRAWING_DATA_TOPIC = "callmebaby-tools";
const DRAWING_IMAGE_CHUNK_SIZE = 10_000;
const DRAWING_STROKE_FLUSH_INTERVAL = 32;
const DRAWING_POINTER_BROADCAST_INTERVAL = 32;
const DRAWING_HISTORY_SETTLE_DELAY = 180;
const DRAWING_CANVAS_WIDTH = 1600;
const DRAWING_CANVAS_HEIGHT = 1200;
// pointermove/publish 핫패스에서 매번 URLSearchParams를 만들지 않도록 1회만 판정
const PERF_MEASUREMENT_ENABLED =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("perf") === "1";
type SaveStatus =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "save-failed"
  | "restoring";

const DRAWING_COLORS = [
  "#1f2124",
  "#ef4444",
  "#f97316",
  "#fbbf24",
  "#4f9f45",
  "#3478bd",
  "#ffffff",
] as const;

const DRAWING_COLOR_LABELS: Record<(typeof DRAWING_COLORS)[number], string> = {
  "#1f2124": "검정",
  "#ef4444": "빨강",
  "#f97316": "주황",
  "#fbbf24": "노랑",
  "#4f9f45": "초록",
  "#3478bd": "파랑",
  "#ffffff": "하양",
};

const EXTRA_DRAWING_COLORS = [
  "#ec4899",
  "#a855f7",
  "#6366f1",
  "#06b6d4",
  "#22c55e",
  "#84cc16",
  "#fde047",
  "#fb7185",
  "#be123c",
  "#c2410c",
  "#a16207",
  "#15803d",
  "#0e7490",
  "#1d4ed8",
  "#6d28d9",
  "#be185d",
] as const;

const STROKE_WIDTHS = [3, 7, 13] as const;

function drawImageContained(
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
) {
  if (sourceWidth < 1 || sourceHeight < 1) return;

  const scale = Math.min(
    context.canvas.width / sourceWidth,
    context.canvas.height / sourceHeight,
  );
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const x = (context.canvas.width - width) / 2;
  const y = (context.canvas.height - height) / 2;
  context.drawImage(image, x, y, width, height);
}

export const DrawingBoard = forwardRef<DrawingBoardHandle, DrawingBoardProps>(
  function DrawingBoard({
    callRoomId,
    childId,
    cameraTransition = null,
    conversationPet,
    conversationPetOpen = true,
    finalizing = false,
    hidden = false,
    interactionAvailable = true,
    localProfileImage = null,
    microphoneOn,
    onSaved,
    remoteMicrophoneOn = true,
    remoteName,
    remoteProfileImage = null,
    sessionOverlay = null,
    toolbarHost = null,
    viewerRole = "PARENT",
  }, ref) {
  const room = useRoomContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const canvasGeometryRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
    scaleX: number;
    scaleY: number;
  } | null>(null);
  const inputPaintStartedAtRef = useRef<number | null>(null);
  const inputPaintFrameRef = useRef<number | null>(null);
  const renderCountRef = useRef(0);
  renderCountRef.current += 1;
  const drawingRef = useRef(false);
  const strokeChangedRef = useRef(false);
  const hasDrawingRef = useRef(false);
  const hasUnsavedChangesRef = useRef(false);
  const drawingVersionRef = useRef(0);
  const snapshotVersionRef = useRef(0);
  const lastTemporarySavedVersionRef = useRef(0);
  const temporarySaveTimerRef = useRef<number | null>(null);
  const temporarySavePromiseRef = useRef<Promise<void> | null>(null);
  const temporarySaveSchedulerRef = useRef<() => void>(() => undefined);
  const restoreLatestSnapshotRef = useRef<() => Promise<void>>(
    () => Promise.resolve(),
  );
  const restorePromiseRef = useRef<Promise<void> | null>(null);
  const hasRestoredOnceRef = useRef(false);
  const snapshotSaverRef = useRef(new SerialCanvasSnapshotSaver());
  const restoringRef = useRef(Boolean(callRoomId && childId));
  const savePromiseRef = useRef<Promise<DrawingSaveResult> | null>(null);
  const lastSavedDrawingRef = useRef<DrawingSaveResult | null>(null);
  const lastPointRef = useRef({ x: 0, y: 0 });
  const lastPointPercentRef = useRef({ x: 0, y: 0 });
  const pendingStrokeSegmentsRef = useRef<DrawingStrokeSegment[]>([]);
  const remoteSupportsStrokeBatchRef = useRef(false);
  const remoteSupportsCompactStrokeBatchRef = useRef(false);
  const strokeFlushTimerRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<DrawingPointerState | null>(null);
  const pointerAnimationFrameRef = useRef<number | null>(null);
  const pendingPointerBroadcastRef = useRef<DrawingPointerState | null>(null);
  const pointerBroadcastTimerRef = useRef<number | null>(null);
  const lastPointerBroadcastAtRef = useRef(0);
  const localPointerElementRef = useRef<HTMLSpanElement>(null);
  const remotePointerElementRef = useRef<HTMLSpanElement>(null);
  const pendingSnapshotRef = useRef(false);
  const snapshotTimerRef = useRef<number | null>(null);
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);
  const imageTransfersRef = useRef(
    new Map<
      string,
      {
        chunks: Array<string | undefined>;
        replaceHistory: boolean;
        total: number;
      }
    >(),
  );
  const drawingStateTransferRef = useRef<Promise<void> | null>(null);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [historyLength, setHistoryLength] = useState(0);
  const [tool, setTool] = useState<DrawingTool>("pen");
  const [color, setColor] = useState<string>(DRAWING_COLORS[1]);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WIDTHS[1]);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [finalSaveFailed, setFinalSaveFailed] = useState(false);
  const [restoring, setRestoring] = useState(Boolean(callRoomId && childId));
  const [canvasConnectionState, setCanvasConnectionState] = useState(
    room.state,
  );
  const [savedDrawing, setSavedDrawing] = useState<DrawingSaveResult | null>(
    null,
  );
  const localDrawingParticipant: DrawingParticipant =
    viewerRole === "PARENT" ? "parent" : "child";
  const remoteDrawingParticipant: DrawingParticipant =
    localDrawingParticipant === "parent" ? "child" : "parent";
  const canvasInteractionLocked =
    restoring ||
    finalizing ||
    !interactionAvailable ||
    canvasConnectionState !== ConnectionState.Connected;
  const pointerStatesRef = useRef<Record<DrawingParticipant, DrawingPointerState>>({
    parent: { x: 78, y: 35, active: false, visible: true },
    child: { x: 48, y: 56, active: false, visible: true },
  });
  const sendDrawingMessage = useCallback(
    (message: DrawingMessage, reliable = true) => {
      const payload = new TextEncoder().encode(JSON.stringify(message));
      const canvas = canvasRef.current;
      if (canvas && PERF_MEASUREMENT_ENABLED) {
        canvas.dataset.perfMessages = String(
          Number(canvas.dataset.perfMessages ?? 0) + 1,
        );
        canvas.dataset.perfBytes = String(
          Number(canvas.dataset.perfBytes ?? 0) + payload.byteLength,
        );
      }
      return room.localParticipant
        .publishData(payload, {
          reliable,
          topic: DRAWING_DATA_TOPIC,
        })
        .catch(() => {
          // 연결 전 미리보기에서는 로컬 그림판만 유지합니다.
        });
    },
    [room],
  );

  const flushPendingStrokes = useCallback(() => {
    if (strokeFlushTimerRef.current !== null) {
      window.clearTimeout(strokeFlushTimerRef.current);
      strokeFlushTimerRef.current = null;
    }
    const strokes = pendingStrokeSegmentsRef.current;
    if (strokes.length === 0) return;
    pendingStrokeSegmentsRef.current = [];
    if (remoteSupportsStrokeBatchRef.current) {
      if (remoteSupportsCompactStrokeBatchRef.current) {
        sendDrawingMessage({
          type: "stroke-batch-v2",
          participant: localDrawingParticipant,
          strokes: strokes.map((stroke) => [
            stroke.from.x,
            stroke.from.y,
            stroke.to.x,
            stroke.to.y,
            stroke.color,
            stroke.strokeWidth,
            stroke.tool,
          ]),
        });
        return;
      }
      sendDrawingMessage({
        type: "stroke-batch",
        participant: localDrawingParticipant,
        strokes,
      });
      return;
    }

    strokes.forEach((stroke) => {
      sendDrawingMessage({
        type: "stroke",
        participant: localDrawingParticipant,
        ...stroke,
      });
    });
  }, [localDrawingParticipant, sendDrawingMessage]);

  const queueStrokeSegment = useCallback((segment: DrawingStrokeSegment) => {
    pendingStrokeSegmentsRef.current.push(segment);
    if (pendingStrokeSegmentsRef.current.length >= 64) {
      flushPendingStrokes();
      return;
    }
    if (strokeFlushTimerRef.current !== null) return;
    strokeFlushTimerRef.current = window.setTimeout(
      flushPendingStrokes,
      DRAWING_STROKE_FLUSH_INTERVAL,
    );
  }, [flushPendingStrokes]);

  const updateHistoryState = useCallback((index: number, length: number) => {
    historyIndexRef.current = index;
    setHistoryIndex(index);
    setHistoryLength(length);
  }, []);

  const markDrawingChanged = useCallback(() => {
    drawingVersionRef.current += 1;
    snapshotVersionRef.current += 1;
    hasUnsavedChangesRef.current = true;
    setFinalSaveFailed(false);
    temporarySaveSchedulerRef.current();
  }, []);

  const commitSnapshot = useCallback((markDirty = true) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const activeHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    activeHistory.push(canvas.toDataURL("image/png"));
    historyRef.current = activeHistory.slice(-30);
    updateHistoryState(historyRef.current.length - 1, historyRef.current.length);
    if (markDirty) markDrawingChanged();
  }, [markDrawingChanged, updateHistoryState]);

  const cancelScheduledSnapshot = useCallback(() => {
    if (snapshotTimerRef.current !== null) {
      window.clearTimeout(snapshotTimerRef.current);
      snapshotTimerRef.current = null;
    }
    pendingSnapshotRef.current = false;
  }, []);

  const flushScheduledSnapshot = useCallback(() => {
    if (!pendingSnapshotRef.current) return;
    cancelScheduledSnapshot();
    commitSnapshot(false);
  }, [cancelScheduledSnapshot, commitSnapshot]);

  const scheduleSnapshot = useCallback((markDirty = true) => {
    if (markDirty) markDrawingChanged();
    pendingSnapshotRef.current = true;
    if (snapshotTimerRef.current !== null) {
      window.clearTimeout(snapshotTimerRef.current);
    }
    snapshotTimerRef.current = window.setTimeout(() => {
      snapshotTimerRef.current = null;
      pendingSnapshotRef.current = false;
      commitSnapshot(false);
    }, DRAWING_HISTORY_SETTLE_DELAY);
  }, [commitSnapshot, markDrawingChanged]);

  const deferScheduledSnapshot = useCallback(() => {
    if (pendingSnapshotRef.current) scheduleSnapshot(false);
  }, [scheduleSnapshot]);

  const resetHistoryFromCanvas = useCallback((markDirty = false) => {
    cancelScheduledSnapshot();
    historyRef.current = [];
    updateHistoryState(-1, 0);
    commitSnapshot(markDirty);
  }, [cancelScheduledSnapshot, commitSnapshot, updateHistoryState]);

  const drawSegment = useCallback(
    (
      from: DrawingPoint,
      to: DrawingPoint,
      segmentColor: string,
      segmentStrokeWidth: number,
      segmentTool: DrawingTool,
      normalized = false,
    ) => {
      const canvas = canvasRef.current;
      const context = canvasContextRef.current ?? canvas?.getContext("2d") ?? null;
      if (!canvas || !context) return;
      canvasContextRef.current = context;

      const scale =
        canvasGeometryRef.current?.scaleX ??
        canvas.width / Math.max(1, canvas.clientWidth);
      const start = normalized
        ? { x: (from.x / 100) * canvas.width, y: (from.y / 100) * canvas.height }
        : from;
      const end = normalized
        ? { x: (to.x / 100) * canvas.width, y: (to.y / 100) * canvas.height }
        : to;

      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = segmentStrokeWidth * scale;
      context.strokeStyle = segmentColor;
      context.fillStyle = segmentColor;
      context.globalCompositeOperation =
        segmentTool === "eraser" ? "destination-out" : "source-over";
      context.beginPath();
      if (start.x === end.x && start.y === end.y) {
        context.arc(
          start.x,
          start.y,
          Math.max(1, (segmentStrokeWidth * scale) / 2),
          0,
          Math.PI * 2,
        );
        context.fill();
      } else {
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
      }
      context.globalCompositeOperation = "source-over";
    },
    [],
  );

  const refreshCanvasGeometry = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const geometry = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      scaleX: canvas.width / rect.width,
      scaleY: canvas.height / rect.height,
    };
    canvasGeometryRef.current = geometry;
    canvasContextRef.current ??= canvas.getContext("2d");
    return geometry;
  }, []);

  const applyPointerState = useCallback((
    participant: DrawingParticipant,
    pointer: DrawingPointerState,
  ) => {
    pointerStatesRef.current[participant] = pointer;
    const element = participant === localDrawingParticipant
      ? localPointerElementRef.current
      : remotePointerElementRef.current;
    const geometry = canvasGeometryRef.current;
    if (!element || !geometry) return;
    element.style.setProperty("--pointer-x", `${(pointer.x / 100) * geometry.width}px`);
    element.style.setProperty("--pointer-y", `${(pointer.y / 100) * geometry.height}px`);
    element.classList.toggle("is-visible", pointer.visible);
    element.classList.toggle("is-drawing", pointer.active);
  }, [localDrawingParticipant]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateGeometry = () => {
      if (!refreshCanvasGeometry()) return;
      applyPointerState("parent", pointerStatesRef.current.parent);
      applyPointerState("child", pointerStatesRef.current.child);
    };
    updateGeometry();
    const resizeObserver = new ResizeObserver(updateGeometry);
    resizeObserver.observe(canvas);
    window.addEventListener("scroll", updateGeometry, { passive: true });
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("scroll", updateGeometry);
    };
  }, [applyPointerState, refreshCanvasGeometry]);

  const sendDrawingImage = useCallback(async (
    image: string,
    replaceHistory = false,
  ) => {
    const transferId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${localDrawingParticipant}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const total = Math.ceil(image.length / DRAWING_IMAGE_CHUNK_SIZE);

    for (let index = 0; index < total; index += 1) {
      await sendDrawingMessage({
        type: "drawing-image-chunk",
        participant: localDrawingParticipant,
        transferId,
        index,
        total,
        data: image.slice(
          index * DRAWING_IMAGE_CHUNK_SIZE,
          (index + 1) * DRAWING_IMAGE_CHUNK_SIZE,
        ),
        replaceHistory,
      });
    }
  }, [localDrawingParticipant, sendDrawingMessage]);

  const sendCurrentDrawingState = useCallback(() => {
    if (restoringRef.current) return;
    const canvas = canvasRef.current;
    if (canvas && hasDrawingRef.current) {
      if (drawingStateTransferRef.current) return;
      const transfer = sendDrawingImage(canvas.toDataURL("image/png"), true);
      drawingStateTransferRef.current = transfer;
      void transfer.finally(() => {
        if (drawingStateTransferRef.current === transfer) {
          drawingStateTransferRef.current = null;
        }
      });
      return;
    }

    sendDrawingMessage({
      type: "drawing-state",
      participant: localDrawingParticipant,
      image: null,
    });
  }, [
    localDrawingParticipant,
    sendDrawingImage,
    sendDrawingMessage,
  ]);

  const captureTemporarySnapshot = useCallback((version?: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !callRoomId || !childId) return null;
    const savedAt = new Date().toISOString();
    return {
      callRoomId,
      childId,
      role: viewerRole,
      version: Math.max(1, version ?? snapshotVersionRef.current),
      width: canvas.width,
      height: canvas.height,
      objects: [
        createRasterSnapshotObject(
          canvas.toDataURL("image/png"),
          hasDrawingRef.current,
        ),
      ],
      savedAt,
    } satisfies Omit<
      LocalCanvasSnapshot,
      "schemaVersion" | "expiresAt"
    >;
  }, [callRoomId, childId, viewerRole]);

  const persistTemporarySnapshot = useCallback(async (
    captured: Omit<LocalCanvasSnapshot, "schemaVersion" | "expiresAt">,
  ) => {
    let effectiveSnapshot = captured;
    await saveLocalCanvasSnapshot(effectiveSnapshot);

    if (viewerRole === "PARENT") {
      try {
        await saveCanvasSnapshot(callRoomId!, effectiveSnapshot);
      } catch (error) {
        if (
          !(error instanceof CallRoomApiError) ||
          error.code !== "CANVAS_SNAPSHOT_VERSION_CONFLICT"
        ) {
          throw error;
        }

        const serverSnapshot = await getCanvasSnapshot(callRoomId!);
        const rebasedVersion = Math.max(
          snapshotVersionRef.current,
          serverSnapshot?.version ?? 0,
        ) + 1;
        snapshotVersionRef.current = rebasedVersion;
        effectiveSnapshot =
          captureTemporarySnapshot(rebasedVersion) ?? {
            ...effectiveSnapshot,
            version: rebasedVersion,
            savedAt: new Date().toISOString(),
          };
        await saveLocalCanvasSnapshot(effectiveSnapshot);
        await saveCanvasSnapshot(callRoomId!, effectiveSnapshot);
      }
    }

    lastTemporarySavedVersionRef.current = Math.max(
      lastTemporarySavedVersionRef.current,
      effectiveSnapshot.version,
    );
  }, [callRoomId, captureTemporarySnapshot, viewerRole]);

  const saveTemporarySnapshotNow = useCallback(() => {
    if (temporarySaveTimerRef.current !== null) {
      window.clearTimeout(temporarySaveTimerRef.current);
      temporarySaveTimerRef.current = null;
    }
    if (restoringRef.current) return Promise.resolve();
    const captured = captureTemporarySnapshot();
    if (!captured) return Promise.resolve();

    const task = snapshotSaverRef.current.enqueue(
      captured,
      () => persistTemporarySnapshot(captured),
    );
    temporarySavePromiseRef.current = task;
    void task.catch(() => undefined).finally(() => {
      if (temporarySavePromiseRef.current === task) {
        temporarySavePromiseRef.current = null;
      }
    });
    return task;
  }, [captureTemporarySnapshot, persistTemporarySnapshot]);

  const scheduleTemporarySnapshot = useCallback(() => {
    if (restoringRef.current) return;
    if (temporarySaveTimerRef.current !== null) {
      window.clearTimeout(temporarySaveTimerRef.current);
    }
    temporarySaveTimerRef.current = window.setTimeout(
      () => void saveTemporarySnapshotNow().catch(() => undefined),
      CANVAS_SNAPSHOT_DEBOUNCE_MS,
    );
  }, [saveTemporarySnapshotNow]);
  temporarySaveSchedulerRef.current = scheduleTemporarySnapshot;

  const flushTemporarySnapshot = useCallback(async () => {
    flushScheduledSnapshot();
    if (
      snapshotVersionRef.current > lastTemporarySavedVersionRef.current ||
      temporarySaveTimerRef.current !== null
    ) {
      await saveTemporarySnapshotNow();
    }
    await snapshotSaverRef.current.flush();
    if (snapshotVersionRef.current > lastTemporarySavedVersionRef.current) {
      await saveTemporarySnapshotNow();
      await snapshotSaverRef.current.flush();
    }
  }, [flushScheduledSnapshot, saveTemporarySnapshotNow]);

  const persistLocalSnapshotBestEffort = useCallback(() => {
    if (
      restoringRef.current ||
      snapshotVersionRef.current <= lastTemporarySavedVersionRef.current
    ) {
      return;
    }
    const captured = captureTemporarySnapshot();
    if (captured) void saveLocalCanvasSnapshot(captured).catch(() => undefined);
  }, [captureTemporarySnapshot]);

  useEffect(() => {
    const handleData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== DRAWING_DATA_TOPIC && topic !== LEGACY_DRAWING_DATA_TOPIC) return;
      if (restoringRef.current) return;

      try {
        const message = JSON.parse(new TextDecoder().decode(payload)) as DrawingMessage;
        if (
          "participant" in message &&
          message.participant !== remoteDrawingParticipant
        ) {
          return;
        }

        if (message.type === "capabilities") {
          remoteSupportsStrokeBatchRef.current = message.strokeBatch === true;
          remoteSupportsCompactStrokeBatchRef.current =
            message.compactStrokeBatch === true;
          return;
        }

        if (message.type === "drawing-state-request") {
          if (viewerRole === "PARENT") sendCurrentDrawingState();
          return;
        }

        if (message.type === "pointer") {
          // 그리기 중에는 신뢰 채널(stroke)이 커서 위치의 단일 소스.
          // 손실 채널의 pointer가 늦게 도착하면 커서가 뒤로 튀므로 무시한다.
          if (pointerStatesRef.current[remoteDrawingParticipant]?.active) {
            return;
          }
          applyPointerState(remoteDrawingParticipant, {
            x: clampPointerPercent(message.point.x),
            y: clampPointerPercent(message.point.y),
            active: message.active,
            visible: message.visible,
          });
          return;
        }

        if (message.type === "stroke-batch-v2") {
          remoteSupportsStrokeBatchRef.current = true;
          remoteSupportsCompactStrokeBatchRef.current = true;
          if (
            !Array.isArray(message.strokes) ||
            message.strokes.length === 0 ||
            message.strokes.length > 256
          ) {
            return;
          }
          deferScheduledSnapshot();
          let lastPoint: DrawingPoint | null = null;
          for (const stroke of message.strokes) {
            if (!Array.isArray(stroke) || stroke.length !== 7) return;
            const [fromX, fromY, toX, toY, strokeColor, width, strokeTool] = stroke;
            if (
              ![fromX, fromY, toX, toY, width].every(Number.isFinite) ||
              typeof strokeColor !== "string" ||
              (strokeTool !== "pen" && strokeTool !== "eraser")
            ) {
              return;
            }
            lastPoint = { x: toX, y: toY };
            drawSegment(
              { x: fromX, y: fromY },
              lastPoint,
              strokeColor,
              width,
              strokeTool,
              true,
            );
          }
          if (!lastPoint) return;
          hasDrawingRef.current = true;
          applyPointerState(remoteDrawingParticipant, {
            x: clampPointerPercent(lastPoint.x),
            y: clampPointerPercent(lastPoint.y),
            active: true,
            visible: true,
          });
          return;
        }

        if (message.type === "stroke-batch") {
          remoteSupportsStrokeBatchRef.current = true;
          if (
            !Array.isArray(message.strokes) ||
            message.strokes.length === 0 ||
            message.strokes.length > 256
          ) {
            return;
          }
          deferScheduledSnapshot();
          for (const stroke of message.strokes) {
            drawSegment(
              stroke.from,
              stroke.to,
              stroke.color,
              stroke.strokeWidth,
              stroke.tool,
              true,
            );
          }
          const lastStroke = message.strokes[message.strokes.length - 1];
          if (!lastStroke) return;
          hasDrawingRef.current = true;
          applyPointerState(remoteDrawingParticipant, {
            x: clampPointerPercent(lastStroke.to.x),
            y: clampPointerPercent(lastStroke.to.y),
            active: true,
            visible: true,
          });
          return;
        }

        if (message.type === "stroke") {
          deferScheduledSnapshot();
          drawSegment(
            message.from,
            message.to,
            message.color,
            message.strokeWidth,
            message.tool,
            true,
          );
          hasDrawingRef.current = true;
          applyPointerState(remoteDrawingParticipant, {
            x: clampPointerPercent(message.to.x),
            y: clampPointerPercent(message.to.y),
            active: true,
            visible: true,
          });
          return;
        }

        if (message.type === "stroke-end") {
          applyPointerState(remoteDrawingParticipant, {
            ...pointerStatesRef.current[remoteDrawingParticipant],
            active: false,
          });
          scheduleSnapshot();
          return;
        }

        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;

        if (message.type === "drawing-image-chunk") {
          if (
            typeof message.transferId !== "string" ||
            !Number.isInteger(message.index) ||
            !Number.isInteger(message.total) ||
            message.index < 0 ||
            message.total < 1 ||
            message.index >= message.total ||
            message.total > 200 ||
            typeof message.data !== "string" ||
            typeof message.replaceHistory !== "boolean" ||
            (message.replaceHistory && viewerRole === "PARENT")
          ) {
            return;
          }

          if (
            !imageTransfersRef.current.has(message.transferId) &&
            imageTransfersRef.current.size >= 4
          ) {
            const oldestTransferId =
              imageTransfersRef.current.keys().next().value;
            if (typeof oldestTransferId === "string") {
              imageTransfersRef.current.delete(oldestTransferId);
            }
          }

          const transfer =
            imageTransfersRef.current.get(message.transferId) ??
            {
              chunks: Array.from(
                { length: message.total },
                () => undefined,
              ),
              replaceHistory: message.replaceHistory,
              total: message.total,
            };
          if (
            transfer.total !== message.total ||
            transfer.replaceHistory !== message.replaceHistory
          ) {
            return;
          }
          transfer.chunks[message.index] = message.data;
          imageTransfersRef.current.set(message.transferId, transfer);
          if (transfer.chunks.some((chunk) => chunk === undefined)) {
            return;
          }

          imageTransfersRef.current.delete(message.transferId);
          const imageSource = transfer.chunks.join("");
          if (canvas.toDataURL("image/png") === imageSource) return;

          const image = new Image();
          image.onload = () => {
            context.clearRect(0, 0, canvas.width, canvas.height);
            drawImageContained(
              context,
              image,
              image.naturalWidth,
              image.naturalHeight,
            );
            hasDrawingRef.current = true;
            if (message.replaceHistory) {
              resetHistoryFromCanvas(false);
              markDrawingChanged();
            } else {
              commitSnapshot(viewerRole === "PARENT");
            }
          };
          image.src = imageSource;
        } else if (message.type === "drawing-state") {
          if (viewerRole === "PARENT") return;
          context.clearRect(0, 0, canvas.width, canvas.height);
          hasDrawingRef.current = false;
          resetHistoryFromCanvas(false);
        } else if (message.type === "clear") {
          flushScheduledSnapshot();
          context.clearRect(0, 0, canvas.width, canvas.height);
          hasDrawingRef.current = false;
          commitSnapshot();
        } else if (message.type === "drawing" && message.image) {
          const image = new Image();
          image.onload = () => {
            context.clearRect(0, 0, canvas.width, canvas.height);
            drawImageContained(
              context,
              image,
              image.naturalWidth,
              image.naturalHeight,
            );
            hasDrawingRef.current = true;
            commitSnapshot();
          };
          image.src = message.image;
        }
      } catch {
        // 다른 버전의 클라이언트가 보낸 패킷은 무시합니다.
      }
    };

    const synchronizeDrawing = () => {
      if (restoringRef.current) return;
      void sendDrawingMessage({
        type: "capabilities",
        participant: localDrawingParticipant,
        strokeBatch: true,
        compactStrokeBatch: true,
      });
      if (viewerRole === "PARENT") {
        sendCurrentDrawingState();
      } else {
        sendDrawingMessage({
          type: "drawing-state-request",
          participant: localDrawingParticipant,
        });
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    room.on(RoomEvent.Connected, synchronizeDrawing);
    room.on(RoomEvent.ParticipantConnected, synchronizeDrawing);
    room.on(RoomEvent.Reconnected, synchronizeDrawing);
    const retryTimers = [0, 450, 1500].map((delay) =>
      window.setTimeout(synchronizeDrawing, delay),
    );
    return () => {
      retryTimers.forEach((timer) => window.clearTimeout(timer));
      room.off(RoomEvent.DataReceived, handleData);
      room.off(RoomEvent.Connected, synchronizeDrawing);
      room.off(RoomEvent.ParticipantConnected, synchronizeDrawing);
      room.off(RoomEvent.Reconnected, synchronizeDrawing);
    };
  }, [
    applyPointerState,
    commitSnapshot,
    deferScheduledSnapshot,
    drawSegment,
    flushScheduledSnapshot,
    localDrawingParticipant,
    remoteDrawingParticipant,
    resetHistoryFromCanvas,
    room,
    sendCurrentDrawingState,
    sendDrawingImage,
    sendDrawingMessage,
    scheduleSnapshot,
    viewerRole,
  ]);

  const restoreSnapshot = useCallback((index: number) => {
    const canvas = canvasRef.current;
    const snapshot = historyRef.current[index];
    if (!canvas || !snapshot) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const image = new Image();
    image.onload = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      drawImageContained(
        context,
        image,
        image.naturalWidth,
        image.naturalHeight,
      );
      sendDrawingImage(snapshot);
    };
    image.src = snapshot;
    hasDrawingRef.current = index > 0;
    updateHistoryState(index, historyRef.current.length);
    markDrawingChanged();
  }, [markDrawingChanged, sendDrawingImage, updateHistoryState]);

  const applyPersistedSnapshot = useCallback(async (
    snapshot: LocalCanvasSnapshot | Awaited<ReturnType<typeof getCanvasSnapshot>>,
  ) => {
    if (!snapshot) return false;
    const raster = readRasterSnapshotObject(snapshot.objects);
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!raster || !canvas || !context) return false;

    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("임시 저장된 그림을 불러오지 못했어요."));
      image.src = raster.dataUrl;
    });
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawImageContained(
      context,
      image,
      snapshot.width,
      snapshot.height,
    );
    hasDrawingRef.current = raster.hasDrawing;
    snapshotVersionRef.current = Math.max(
      snapshotVersionRef.current,
      snapshot.version,
    );
    drawingVersionRef.current = Math.max(
      drawingVersionRef.current,
      snapshot.version,
    );
    resetHistoryFromCanvas(false);
    return true;
  }, [resetHistoryFromCanvas]);

  const restoreLatestSnapshot = useCallback(() => {
    if (restorePromiseRef.current) return restorePromiseRef.current;
    if (!callRoomId || !childId) {
      restoringRef.current = false;
      setRestoring(false);
      return Promise.resolve();
    }

    const task = (async () => {
      restoringRef.current = true;
      setRestoring(true);
      setSaveStatus("restoring");
      setSaveMessage("임시 저장된 그림을 복구하고 있어요.");

      let serverSnapshot: Awaited<ReturnType<typeof getCanvasSnapshot>> = null;
      let serverError: unknown = null;
      const localSnapshotPromise = getLocalCanvasSnapshot({
        callRoomId,
        childId,
        role: viewerRole,
      }).catch(() => null);
      const inMemorySnapshot =
        hasRestoredOnceRef.current && snapshotVersionRef.current > 0
          ? captureTemporarySnapshot()
          : null;
      if (viewerRole === "PARENT") {
        try {
          serverSnapshot = await getCanvasSnapshot(callRoomId);
        } catch (error) {
          serverError = error;
        }
      }
      const localSnapshot = await localSnapshotPromise;
      const latestPersistedSnapshot = chooseLatestCanvasSnapshot(
        serverSnapshot,
        localSnapshot,
      );
      const latestSnapshot = chooseLatestCanvasSnapshot(
        latestPersistedSnapshot,
        inMemorySnapshot,
      );
      const restored = await applyPersistedSnapshot(latestSnapshot);

      lastTemporarySavedVersionRef.current = viewerRole === "PARENT"
        ? serverSnapshot?.version ?? 0
        : localSnapshot?.version ?? 0;
      if (!restored && serverError) throw serverError;

      if (restored) {
        setSaveStatus(
          snapshotVersionRef.current > lastTemporarySavedVersionRef.current
            ? "dirty"
            : "saved",
        );
        setSaveMessage("임시 저장된 그림을 복구했어요.");
      } else {
        setSaveStatus("idle");
        setSaveMessage("");
      }
    })()
      .catch((error) => {
        setSaveStatus("save-failed");
        setSaveMessage(
          error instanceof Error
            ? error.message
            : "임시 저장된 그림을 복구하지 못했어요.",
        );
      })
      .finally(() => {
        hasRestoredOnceRef.current = true;
        restoringRef.current = false;
        setRestoring(false);
        if (
          viewerRole === "PARENT" &&
          snapshotVersionRef.current > lastTemporarySavedVersionRef.current
        ) {
          scheduleTemporarySnapshot();
        }
        if (viewerRole === "PARENT") {
          sendCurrentDrawingState();
        } else {
          void sendDrawingMessage({
            type: "drawing-state-request",
            participant: localDrawingParticipant,
          });
        }
      });
    restorePromiseRef.current = task;
    void task.finally(() => {
      if (restorePromiseRef.current === task) restorePromiseRef.current = null;
    });
    return task;
  }, [
    applyPersistedSnapshot,
    callRoomId,
    captureTemporarySnapshot,
    childId,
    localDrawingParticipant,
    markDrawingChanged,
    scheduleTemporarySnapshot,
    sendCurrentDrawingState,
    sendDrawingMessage,
    viewerRole,
  ]);
  restoreLatestSnapshotRef.current = restoreLatestSnapshot;

  useEffect(() => {
    void restoreLatestSnapshot();
  }, [restoreLatestSnapshot]);

  useEffect(() => {
    const handleConnectionStateChanged = (state: ConnectionState) => {
      setCanvasConnectionState(state);
      if (
        state === ConnectionState.Reconnecting ||
        state === ConnectionState.Disconnected
      ) {
        persistLocalSnapshotBestEffort();
      }
    };
    const handleReconnected = () => {
      void restoreLatestSnapshotRef.current();
    };
    setCanvasConnectionState(room.state);
    room.on(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
    room.on(RoomEvent.Reconnected, handleReconnected);
    return () => {
      room.off(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
      room.off(RoomEvent.Reconnected, handleReconnected);
    };
  }, [persistLocalSnapshotBestEffort, room]);

  useEffect(() => {
    const persistWhenHidden = () => persistLocalSnapshotBestEffort();
    const persistOnVisibilityChange = () => {
      if (document.visibilityState === "hidden") persistWhenHidden();
    };
    window.addEventListener("pagehide", persistWhenHidden);
    document.addEventListener("visibilitychange", persistOnVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", persistWhenHidden);
      document.removeEventListener("visibilitychange", persistOnVisibilityChange);
      persistWhenHidden();
    };
  }, [persistLocalSnapshotBestEffort]);

  useEffect(() => {
    if (!interactionAvailable) persistLocalSnapshotBestEffort();
  }, [interactionAvailable, persistLocalSnapshotBestEffort]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.length > 0) return;
    commitSnapshot(false);
  }, [commitSnapshot]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && PERF_MEASUREMENT_ENABLED) {
      canvas.dataset.perfRenders = String(renderCountRef.current);
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !PERF_MEASUREMENT_ENABLED) {
      return;
    }

    let active = true;
    let animationFrame = 0;
    let sampleStartedAt = performance.now();
    let previousFrameAt = sampleStartedAt;
    let frameDurations: number[] = [];

    const measureFrame = (now: number) => {
      if (!active) return;
      frameDurations.push(now - previousFrameAt);
      previousFrameAt = now;
      const elapsed = now - sampleStartedAt;
      if (elapsed >= 1_000) {
        const sorted = [...frameDurations].sort((a, b) => a - b);
        const p95Index = Math.min(
          sorted.length - 1,
          Math.floor(sorted.length * 0.95),
        );
        canvas.dataset.perfFps = (
          frameDurations.length / (elapsed / 1_000)
        ).toFixed(1);
        canvas.dataset.perfFrameP95 = (sorted[p95Index] ?? 0).toFixed(1);
        canvas.dataset.perfDroppedFrames = String(
          frameDurations.filter((duration) => duration > 20).length,
        );
        sampleStartedAt = now;
        frameDurations = [];
      }
      animationFrame = window.requestAnimationFrame(measureFrame);
    };

    animationFrame = window.requestAnimationFrame(measureFrame);
    return () => {
      active = false;
      window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  const measureInputToPaint = () => {
    const canvas = canvasRef.current;
    if (!canvas || !PERF_MEASUREMENT_ENABLED) {
      return;
    }
    inputPaintStartedAtRef.current ??= performance.now();
    if (inputPaintFrameRef.current !== null) return;
    inputPaintFrameRef.current = window.requestAnimationFrame(() => {
      inputPaintFrameRef.current = null;
      const startedAt = inputPaintStartedAtRef.current;
      inputPaintStartedAtRef.current = null;
      if (startedAt !== null) {
        canvas.dataset.perfInputToPaint = (
          performance.now() - startedAt
        ).toFixed(1);
      }
    });
  };

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const timeout = window.setTimeout(() => setSaveStatus("idle"), 3000);
    return () => window.clearTimeout(timeout);
  }, [saveStatus]);

  useEffect(() => () => {
    if (strokeFlushTimerRef.current !== null) {
      window.clearTimeout(strokeFlushTimerRef.current);
    }
    if (snapshotTimerRef.current !== null) {
      window.clearTimeout(snapshotTimerRef.current);
    }
    if (temporarySaveTimerRef.current !== null) {
      window.clearTimeout(temporarySaveTimerRef.current);
    }
    if (pointerAnimationFrameRef.current !== null) {
      window.cancelAnimationFrame(pointerAnimationFrameRef.current);
    }
    if (pointerBroadcastTimerRef.current !== null) {
      window.clearTimeout(pointerBroadcastTimerRef.current);
    }
    if (inputPaintFrameRef.current !== null) {
      window.cancelAnimationFrame(inputPaintFrameRef.current);
    }
  }, []);

  const getPointCoordinates = (clientX: number, clientY: number) => {
    const geometry = canvasGeometryRef.current ?? refreshCanvasGeometry();
    if (!geometry) {
      return {
        canvas: { x: 0, y: 0 },
        percent: { x: 0, y: 0 },
      };
    }
    const relativeX = clientX - geometry.left;
    const relativeY = clientY - geometry.top;
    return {
      canvas: {
        x: relativeX * geometry.scaleX,
        y: relativeY * geometry.scaleY,
      },
      percent: {
        x: Math.round(clampPointerPercent((relativeX / geometry.width) * 100) * 100) / 100,
        y: Math.round(clampPointerPercent((relativeY / geometry.height) * 100) * 100) / 100,
      },
    };
  };

  const publishPendingPointer = () => {
    if (pointerBroadcastTimerRef.current !== null) {
      window.clearTimeout(pointerBroadcastTimerRef.current);
      pointerBroadcastTimerRef.current = null;
    }
    const pointer = pendingPointerBroadcastRef.current;
    if (!pointer) return;
    pendingPointerBroadcastRef.current = null;
    lastPointerBroadcastAtRef.current = performance.now();
    void sendDrawingMessage({
      type: "pointer",
      active: pointer.active,
      participant: localDrawingParticipant,
      point: pointer,
      visible: pointer.visible,
    }, false);
  };

  const queuePointerBroadcast = (
    pointer: DrawingPointerState,
    immediate = false,
  ) => {
    pendingPointerBroadcastRef.current = pointer;
    const elapsed = performance.now() - lastPointerBroadcastAtRef.current;
    if (immediate || elapsed >= DRAWING_POINTER_BROADCAST_INTERVAL) {
      publishPendingPointer();
      return;
    }
    if (pointerBroadcastTimerRef.current !== null) return;
    pointerBroadcastTimerRef.current = window.setTimeout(
      publishPendingPointer,
      DRAWING_POINTER_BROADCAST_INTERVAL - elapsed,
    );
  };

  const flushLocalPointer = (broadcastImmediately = false) => {
    if (pointerAnimationFrameRef.current !== null) {
      window.cancelAnimationFrame(pointerAnimationFrameRef.current);
      pointerAnimationFrameRef.current = null;
    }
    const pointer = pendingPointerRef.current;
    if (!pointer) return;
    pendingPointerRef.current = null;
    applyPointerState(localDrawingParticipant, pointer);
    queuePointerBroadcast(pointer, broadcastImmediately);
  };

  const queueLocalPointer = (pointer: DrawingPointerState) => {
    pendingPointerRef.current = pointer;
    if (pointerAnimationFrameRef.current !== null) return;
    pointerAnimationFrameRef.current = window.requestAnimationFrame(() => {
      pointerAnimationFrameRef.current = null;
      flushLocalPointer();
    });
  };

  const updateLocalPointer = (clientX: number, clientY: number, active: boolean) => {
    queueLocalPointer({
      ...getPointCoordinates(clientX, clientY).percent,
      active,
      visible: true,
    });
  };

  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (canvasInteractionLocked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    event.preventDefault();
    measureInputToPaint();
    refreshCanvasGeometry();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateLocalPointer(event.clientX, event.clientY, true);
    drawingRef.current = true;
    const { canvas: point, percent: pointPercent } = getPointCoordinates(
      event.clientX,
      event.clientY,
    );
    lastPointRef.current = point;
    lastPointPercentRef.current = pointPercent;
    const changesCanvas = tool === "pen" || hasDrawingRef.current;
    strokeChangedRef.current = changesCanvas;
    if (changesCanvas) {
      drawSegment(point, point, color, strokeWidth, tool);
      queueStrokeSegment({
        color,
        from: pointPercent,
        strokeWidth,
        to: pointPercent,
        tool,
      });
    }
  };

  const draw = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (canvasInteractionLocked) return;
    measureInputToPaint();
    const canvas = canvasRef.current;
    if (!canvas || !drawingRef.current) {
      updateLocalPointer(event.clientX, event.clientY, false);
      return;
    }

    deferScheduledSnapshot();
    const changesCanvas = tool === "pen" || hasDrawingRef.current;
    const coalescedEvents = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    for (const pointerEvent of coalescedEvents) {
      const { canvas: nextPoint, percent: nextPointPercent } = getPointCoordinates(
        pointerEvent.clientX,
        pointerEvent.clientY,
      );
      drawSegment(lastPointRef.current, nextPoint, color, strokeWidth, tool);
      if (changesCanvas) {
        strokeChangedRef.current = true;
        queueStrokeSegment({
          color,
          from: lastPointPercentRef.current,
          strokeWidth,
          to: nextPointPercent,
          tool,
        });
      }
      lastPointRef.current = nextPoint;
      lastPointPercentRef.current = nextPointPercent;
    }
    queueLocalPointer({
      ...lastPointPercentRef.current,
      active: true,
      visible: true,
    });
  };

  const finishDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (canvasInteractionLocked) return;
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    updateLocalPointer(event.clientX, event.clientY, false);
    flushLocalPointer(true);
    flushPendingStrokes();
    if (strokeChangedRef.current) {
      if (tool === "pen") hasDrawingRef.current = true;
      scheduleSnapshot();
      sendDrawingMessage({
        type: "stroke-end",
        participant: localDrawingParticipant,
      });
    }
    strokeChangedRef.current = false;
  };

  useEffect(() => {
    if (!canvasInteractionLocked || !drawingRef.current) return;
    drawingRef.current = false;
    flushPendingStrokes();
    if (strokeChangedRef.current) {
      if (tool === "pen") hasDrawingRef.current = true;
      scheduleSnapshot();
    }
    strokeChangedRef.current = false;
  }, [
    canvasInteractionLocked,
    flushPendingStrokes,
    scheduleSnapshot,
    tool,
  ]);

  const hideLocalPointer = () => {
    const localPointer =
      pendingPointerRef.current ?? pointerStatesRef.current[localDrawingParticipant];
    queueLocalPointer({
      x: localPointer.x,
      y: localPointer.y,
      active: false,
      visible: false,
    });
  };

  const undo = () => {
    if (canvasInteractionLocked) return;
    flushScheduledSnapshot();
    if (historyIndexRef.current <= 0) return;
    restoreSnapshot(historyIndexRef.current - 1);
  };

  const redo = () => {
    if (canvasInteractionLocked) return;
    flushScheduledSnapshot();
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    restoreSnapshot(historyIndexRef.current + 1);
  };

  const clearCanvas = () => {
    if (canvasInteractionLocked) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    flushScheduledSnapshot();
    context.clearRect(0, 0, canvas.width, canvas.height);
    hasDrawingRef.current = false;
    commitSnapshot();
    sendDrawingMessage({ type: "clear" });
  };

  const createPngBlob = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return Promise.reject(new Error("그림판을 확인하지 못했습니다."));
    }

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const context = exportCanvas.getContext("2d");
    if (!context) {
      return Promise.reject(new Error("그림 파일을 만들지 못했습니다."));
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    context.drawImage(canvas, 0, 0);

    return new Promise<Blob>((resolve, reject) => {
      exportCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("그림 파일을 만들지 못했습니다."));
      }, "image/png");
    });
  }, []);

  const saveDrawing = useCallback(async () => {
    if (savePromiseRef.current) return savePromiseRef.current;
    if (viewerRole !== "PARENT") return null;
    if (!callRoomId) {
      const error = new Error("통화방 정보를 확인하지 못했습니다.");
      setFinalSaveFailed(true);
      setSaveStatus("save-failed");
      setSaveMessage(error.message);
      throw error;
    }
    if (!hasDrawingRef.current) {
      setSaveStatus("idle");
      setSaveMessage("");
      return null;
    }
    if (
      !hasUnsavedChangesRef.current &&
      lastSavedDrawingRef.current
    ) {
      return lastSavedDrawingRef.current;
    }

    const savingVersion = drawingVersionRef.current;
    setFinalSaveFailed(false);
    setSaveStatus("saving");
    setSaveMessage("최종 그림을 그림일기에 저장하는 중이에요.");

    const savePromise = (async () => {
      const blob = await createPngBlob();
      const result = await saveDrawingToDiary(callRoomId, blob);

      if (childId) {
        await deleteLocalCanvasSnapshot({
          callRoomId,
          childId,
          role: viewerRole,
        }).catch(() => undefined);
      }

      lastSavedDrawingRef.current = result;
      setSavedDrawing(result);
      if (drawingVersionRef.current === savingVersion) {
        hasUnsavedChangesRef.current = false;
      }
      setSaveStatus("saved");
      setSaveMessage(`그림일기 #${result.diaryId}에 저장했어요.`);
      onSaved?.(result);
      return result;
    })();

    savePromiseRef.current = savePromise;
    try {
      return await savePromise;
    } catch (error) {
      setFinalSaveFailed(true);
      setSaveStatus("save-failed");
      setSaveMessage(
        error instanceof Error
          ? error.message
          : "그림을 저장하지 못했습니다. 다시 시도해 주세요.",
      );
      throw error;
    } finally {
      savePromiseRef.current = null;
    }
  }, [callRoomId, childId, createPngBlob, onSaved, viewerRole]);

  const saveIfNeeded = useCallback(async () => {
    if (viewerRole !== "PARENT") return null;
    let result = lastSavedDrawingRef.current;

    try {
      await flushTemporarySnapshot();
    } catch {
      // The local fallback is kept. The final PNG remains authoritative and
      // must still be attempted before the call can finish.
    }

    if (savePromiseRef.current) {
      result = await savePromiseRef.current;
    }
    while (hasDrawingRef.current && hasUnsavedChangesRef.current) {
      result = await saveDrawing();
    }

    return result;
  }, [flushTemporarySnapshot, saveDrawing, viewerRole]);

  useImperativeHandle(
    ref,
    () => ({ flushTemporarySnapshot, saveIfNeeded }),
    [flushTemporarySnapshot, saveIfNeeded],
  );

  return (
    <div
      className={`call-drawing-layout is-${viewerRole.toLowerCase()}-viewer${conversationPetOpen ? " is-pet-open" : " is-pet-closed"}`}
      hidden={hidden}
    >
      <aside aria-label="통화 참가자와 그림판 작업" className="call-drawing-sidebar">
        <div className="call-drawing-participants">
          <MiniVideoTile
            isLocal={false}
            label={remoteName}
            microphoneOn={remoteMicrophoneOn}
            profileImage={remoteProfileImage}
          />
          <MiniVideoTile
            cameraTransition={cameraTransition}
            isLocal
            label="나"
            microphoneOn={microphoneOn}
            profileImage={localProfileImage}
            sessionOverlay={sessionOverlay}
          />
        </div>

      </aside>

      <section
        aria-label="함께 그리는 그림판"
        className="call-drawing-board"
      >
        {toolbarHost && !hidden && createPortal(
          <FloatingPanel
            className="call-drawing-toolbar"
            contained
            defaultSize={{ height: 148, width: 1040 }}
            label="그림 팔레트"
            storageKey="callmebaby-drawing-palette"
          >
          <div aria-label="그림 도구" className="call-drawing-toolbar-content" role="toolbar">
            <div aria-label="색상" className="call-drawing-tool-group is-color-group" role="group">
              <div className="call-drawing-colors">
                {DRAWING_COLORS.map((drawingColor) => (
                  <button
                    aria-label={`${DRAWING_COLOR_LABELS[drawingColor]} 색상`}
                    aria-pressed={color === drawingColor && !colorPickerOpen}
                    className={color === drawingColor && !colorPickerOpen ? "is-active" : ""}
                    disabled={canvasInteractionLocked}
                    key={drawingColor}
                    onClick={() => {
                      setColor(drawingColor);
                      setTool("pen");
                      setColorPickerOpen(false);
                    }}
                    style={{ "--drawing-color": drawingColor } as React.CSSProperties}
                    title={DRAWING_COLOR_LABELS[drawingColor]}
                    type="button"
                  >
                    <span aria-hidden="true" className="call-drawing-color-swatch" />
                  </button>
                ))}
                <div className="call-drawing-color-picker">
                  <button
                    aria-controls="drawing-color-popover"
                    aria-expanded={colorPickerOpen}
                    aria-label="더 많은 색상 고르기"
                    aria-pressed={colorPickerOpen || !DRAWING_COLORS.includes(color as (typeof DRAWING_COLORS)[number])}
                    className={`call-drawing-gradient-color${colorPickerOpen || !DRAWING_COLORS.includes(color as (typeof DRAWING_COLORS)[number]) ? " is-active" : ""}`}
                    disabled={canvasInteractionLocked}
                    onClick={() => setColorPickerOpen((open) => !open)}
                    title="더 많은 색상"
                    type="button"
                  >
                    <span aria-hidden="true" className="call-drawing-color-grid-icon">
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  </button>
                  {colorPickerOpen && (
                    <div
                      aria-label="더 많은 색상"
                      className="call-drawing-color-popover"
                      data-floating-no-drag
                      id="drawing-color-popover"
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setColorPickerOpen(false);
                      }}
                      role="group"
                    >
                      <div className="call-drawing-extra-colors">
                        {EXTRA_DRAWING_COLORS.map((extraColor) => (
                          <button
                            aria-label={`${extraColor} 색상`}
                            aria-pressed={color === extraColor}
                            className={color === extraColor ? "is-active" : ""}
                            key={extraColor}
                            onClick={() => {
                              setColor(extraColor);
                              setTool("pen");
                              setColorPickerOpen(false);
                            }}
                            style={{ "--drawing-color": extraColor } as React.CSSProperties}
                            type="button"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div aria-label="도구와 굵기" className="call-drawing-tool-group is-tool-group" role="group">
              <div className="call-drawing-tool-row">
                <ToolButton
                  active={tool === "pen"}
                  disabled={canvasInteractionLocked}
                  icon={penIcon}
                  label="펜"
                  onClick={() => setTool("pen")}
                />
                <ToolButton
                  active={tool === "eraser"}
                  disabled={canvasInteractionLocked}
                  icon={eraserIcon}
                  label="지우개"
                  onClick={() => setTool("eraser")}
                />
                <div aria-label="선 굵기" className="call-drawing-widths">
                  {STROKE_WIDTHS.map((width, index) => {
                    const widthLabel = ["얇게", "보통", "굵게"][index];
                    const dotSize = [10, 18, 28][index];
                    return (
                      <button
                        aria-label={`선 굵기 ${widthLabel}`}
                        aria-pressed={strokeWidth === width}
                        className={strokeWidth === width ? "is-active" : ""}
                        disabled={canvasInteractionLocked}
                        key={width}
                        onClick={() => setStrokeWidth(width)}
                        title={`선 굵기 ${widthLabel}`}
                        type="button"
                      >
                        <span
                          aria-hidden="true"
                          className="call-drawing-width-preview"
                          style={{ height: dotSize, width: dotSize }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div aria-label="실행 기능" className="call-drawing-tool-group is-action-group" role="group">
              <div className="call-drawing-actions">
                <ToolButton
                  disabled={canvasInteractionLocked || historyIndex <= 0}
                  icon={undoIcon}
                  label="실행 취소"
                  onClick={undo}
                />
                <ToolButton
                  disabled={canvasInteractionLocked || historyIndex >= historyLength - 1}
                  icon={redoIcon}
                  label="다시 실행"
                  onClick={redo}
                />
                <ToolButton
                  disabled={canvasInteractionLocked}
                  icon={clearIcon}
                  label="전체 지우기"
                  onClick={clearCanvas}
                  tone="danger"
                />
              </div>
            </div>
          </div>
          </FloatingPanel>,
          toolbarHost,
        )}

        <div className="call-drawing-canvas-stage">
          <div
            aria-busy={restoring || undefined}
            className={`call-drawing-canvas-wrap${canvasInteractionLocked ? " is-locked" : ""}`}
          >
            <canvas
              aria-disabled={canvasInteractionLocked}
              aria-label="그림을 그리는 캔버스"
              className={`call-drawing-canvas is-${tool}`}
              data-livekit-data-channel="collaborative-drawing"
              height={DRAWING_CANVAS_HEIGHT}
              onPointerCancel={finishDrawing}
              onPointerDown={startDrawing}
              onPointerMove={draw}
              onPointerLeave={hideLocalPointer}
              onPointerUp={finishDrawing}
              ref={canvasRef}
              width={DRAWING_CANVAS_WIDTH}
            />
            {canvasInteractionLocked && (
              <div className="call-drawing-lock" role="status">
                <strong>
                  {restoring
                    ? "그림을 복구하고 있어요"
                    : finalizing
                      ? "최종 그림을 저장하고 있어요"
                      : "연결을 복구하고 있어요"}
                </strong>
                <span>복구가 끝나면 이어서 그릴 수 있어요.</span>
              </div>
            )}
            <span
              aria-hidden="true"
              className={`call-collab-pointer is-${remoteDrawingParticipant} is-visible`}
              ref={remotePointerElementRef}
            >
              {remoteName}
            </span>
            <span
              aria-hidden="true"
              className={`call-collab-pointer is-${localDrawingParticipant} is-visible`}
              ref={localPointerElementRef}
            >
              나
            </span>
            <div
              aria-live="polite"
              className={`call-drawing-save-toast${saveStatus !== "idle" ? " is-visible" : ""}${saveStatus === "save-failed" ? " is-error" : ""}`}
              data-diary-id={savedDrawing?.diaryId}
              data-drawing-url={savedDrawing?.drawingUrl}
            >
              <span aria-hidden="true">
                {saveStatus === "save-failed"
                  ? "!"
                  : saveStatus === "saving" || saveStatus === "restoring"
                    ? "…"
                    : saveStatus === "dirty"
                      ? "•"
                      : "✓"}
              </span>
              {saveMessage}
              {saveStatus === "save-failed" && (
                <button
                  onClick={() => {
                    const retry = finalSaveFailed
                      ? saveIfNeeded().then(() => undefined)
                      : flushTemporarySnapshot();
                    void retry.catch(() => undefined);
                  }}
                  type="button"
                >
                  다시 시도
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <aside
        aria-hidden={!conversationPetOpen}
        aria-label="대화 주제 추천"
        className="call-drawing-pet-rail"
      >
        <div className="call-mode-pet-overlay">{conversationPet}</div>
      </aside>
    </div>
  );
  },
);

type MiniVideoTileProps = {
  cameraTransition?: CameraTransition;
  isLocal: boolean;
  label: string;
  microphoneOn: boolean;
  profileImage?: string | null;
  sessionOverlay?: ReactNode;
};

function MiniVideoTile({
  cameraTransition = null,
  isLocal,
  label,
  microphoneOn,
  profileImage = null,
  sessionOverlay = null,
}: MiniVideoTileProps) {
  return (
    <div className="call-drawing-mini-video" data-livekit-video-slot={isLocal ? "local" : "remote"}>
      {isLocal ? (
        <LocalVideo
          cameraTransition={cameraTransition}
          label={label}
          profileImage={profileImage}
        />
      ) : (
        <RemoteVideo label={label} profileImage={profileImage} />
      )}
      <span>{label}</span>
      {isLocal && sessionOverlay}
      <MediaStatusBadge
        enabled={microphoneOn}
        isLocal={isLocal}
        kind="microphone"
        label={`${label} 마이크`}
      />
    </div>
  );
}

type ToolButtonProps = {
  active?: boolean;
  disabled?: boolean;
  icon: string;
  label: string;
  onClick: () => void;
  tone?: "default" | "danger";
};

function ToolButton({
  active = false,
  disabled = false,
  icon,
  label,
  onClick,
  tone = "default",
}: ToolButtonProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={active || undefined}
      className={`call-drawing-tool${active ? " is-active" : ""}${tone === "danger" ? " is-danger" : ""}`}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      <img alt="" src={icon} />
    </button>
  );
}
