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
import { RoomEvent } from "livekit-client";
import {
  CallRoomApiError,
  saveDrawingToDiary,
  type CallRole,
  type DrawingSaveResult,
} from "../../api/callRooms";
import clearIcon from "../../assets/video-call/drawing/clear.svg";
import eraserIcon from "../../assets/video-call/drawing/eraser.svg";
import penIcon from "../../assets/video-call/drawing/pen.svg";
import redoIcon from "../../assets/video-call/drawing/redo.svg";
import saveIcon from "../../assets/video-call/drawing/save.svg";
import undoIcon from "../../assets/video-call/drawing/undo.svg";
import {
  CameraOffPlaceholder,
  MediaStatusBadge,
} from "./ParentMediaStatus";
import { FloatingPanel } from "./FloatingPanel";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import {
  type DrawingParticipant,
  clampPointerPercent,
} from "./drawingPointerChannel";

type DrawingBoardProps = {
  callRoomId?: number;
  cameraOn: boolean;
  conversationPet?: ReactNode;
  conversationPetOpen?: boolean;
  hidden?: boolean;
  localProfileImage?: string | null;
  microphoneOn: boolean;
  onSaved?: (result: DrawingSaveResult) => void;
  remoteName: string;
  remoteMicrophoneOn?: boolean;
  remoteProfileImage?: string | null;
  viewerRole?: CallRole;
};

export type DrawingBoardHandle = {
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
type SaveStatus = "idle" | "saving" | "saved" | "error";

const DRAWING_COLORS = [
  "#1f2124",
  "#ef4444",
  "#f97316",
  "#fbbf24",
  "#4f9f45",
  "#3478bd",
  "#67412b",
  "#ffffff",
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
    cameraOn,
    conversationPet,
    conversationPetOpen = true,
    hidden = false,
    localProfileImage = null,
    microphoneOn,
    onSaved,
    remoteMicrophoneOn = true,
    remoteName,
    remoteProfileImage = null,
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
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [savedDrawing, setSavedDrawing] = useState<DrawingSaveResult | null>(
    null,
  );
  const localDrawingParticipant: DrawingParticipant =
    viewerRole === "PARENT" ? "parent" : "child";
  const remoteDrawingParticipant: DrawingParticipant =
    localDrawingParticipant === "parent" ? "child" : "parent";
  const pointerStatesRef = useRef<Record<DrawingParticipant, DrawingPointerState>>({
    parent: { x: 78, y: 35, active: false, visible: true },
    child: { x: 48, y: 56, active: false, visible: true },
  });
  const sendDrawingMessage = useCallback(
    (message: DrawingMessage, reliable = true) => {
      const payload = new TextEncoder().encode(JSON.stringify(message));
      const canvas = canvasRef.current;
      if (
        canvas &&
        new URLSearchParams(window.location.search).get("perf") === "1"
      ) {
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
    hasUnsavedChangesRef.current = true;
    setSaveStatus((current) => current === "saving" ? current : "idle");
  }, []);

  const commitSnapshot = useCallback((markDirty = true) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const activeHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    const snapshot = canvas.toDataURL("image/png");
    activeHistory.push(snapshot);
    setPreviewImage(snapshot);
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

  useEffect(() => {
    const handleData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== DRAWING_DATA_TOPIC && topic !== LEGACY_DRAWING_DATA_TOPIC) return;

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
    setPreviewImage(snapshot);
    hasDrawingRef.current = index > 0;
    updateHistoryState(index, historyRef.current.length);
    markDrawingChanged();
  }, [markDrawingChanged, sendDrawingImage, updateHistoryState]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.length > 0) return;
    commitSnapshot(false);
  }, [commitSnapshot]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (
      canvas &&
      new URLSearchParams(window.location.search).get("perf") === "1"
    ) {
      canvas.dataset.perfRenders = String(renderCountRef.current);
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || new URLSearchParams(window.location.search).get("perf") !== "1") {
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
    if (
      !canvas ||
      new URLSearchParams(window.location.search).get("perf") !== "1"
    ) {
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
    flushScheduledSnapshot();
    if (historyIndexRef.current <= 0) return;
    restoreSnapshot(historyIndexRef.current - 1);
  };

  const redo = () => {
    flushScheduledSnapshot();
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    restoreSnapshot(historyIndexRef.current + 1);
  };

  const clearCanvas = () => {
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
      setSaveStatus("error");
      setSaveMessage(error.message);
      throw error;
    }
    if (!hasDrawingRef.current) {
      setSaveStatus("error");
      setSaveMessage("먼저 그림을 그려 주세요.");
      return null;
    }
    if (
      !hasUnsavedChangesRef.current &&
      lastSavedDrawingRef.current
    ) {
      return lastSavedDrawingRef.current;
    }

    const savingVersion = drawingVersionRef.current;
    setSaveStatus("saving");
    setSaveMessage("그림일기에 저장하는 중이에요.");

    const savePromise = (async () => {
      const blob = await createPngBlob();
      const result = await saveDrawingToDiary(callRoomId, blob);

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
      setSaveStatus("error");
      setSaveMessage(
        error instanceof Error
          ? error.message
          : "그림을 저장하지 못했습니다. 다시 시도해 주세요.",
      );
      throw error;
    } finally {
      savePromiseRef.current = null;
    }
  }, [callRoomId, createPngBlob, onSaved, viewerRole]);

  const saveIfNeeded = useCallback(async () => {
    if (viewerRole !== "PARENT") return null;
    let result = lastSavedDrawingRef.current;

    if (savePromiseRef.current) {
      result = await savePromiseRef.current;
    }
    while (hasDrawingRef.current && hasUnsavedChangesRef.current) {
      result = await saveDrawing();
    }

    return result;
  }, [saveDrawing, viewerRole]);

  useImperativeHandle(ref, () => ({ saveIfNeeded }), [saveIfNeeded]);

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
            cameraOn={cameraOn}
            isLocal
            label="나"
            microphoneOn={microphoneOn}
            profileImage={localProfileImage}
          />
        </div>

      </aside>

      <section
        aria-label="함께 그리는 그림판"
        className="call-drawing-board"
      >
        <FloatingPanel
          className="call-drawing-toolbar"
          contained
          defaultSize={{ height: 48, width: 640 }}
          label="그림 팔레트"
          storageKey="callmebaby-drawing-palette"
        >
          <div aria-label="그림 도구" className="call-drawing-toolbar-content" role="toolbar">
            <div aria-label="색상" className="call-drawing-colors">
              {DRAWING_COLORS.map((drawingColor) => (
                <button
                  aria-label={`색상 ${drawingColor}`}
                  aria-pressed={color === drawingColor}
                  className={color === drawingColor ? "is-active" : ""}
                  key={drawingColor}
                  onClick={() => {
                    setColor(drawingColor);
                    setTool("pen");
                  }}
                  style={{ "--drawing-color": drawingColor } as React.CSSProperties}
                  title={`색상 ${drawingColor}`}
                  type="button"
                />
              ))}
            </div>

            <div className="call-drawing-bottom-controls">
              <div aria-label="선 굵기" className="call-drawing-widths">
                {STROKE_WIDTHS.map((width) => (
                  <button
                    aria-label={`선 굵기 ${width}`}
                    aria-pressed={strokeWidth === width}
                    className={strokeWidth === width ? "is-active" : ""}
                    key={width}
                    onClick={() => setStrokeWidth(width)}
                    title={`선 굵기 ${width}`}
                    type="button"
                  >
                    <span style={{ width: Math.max(5, width + 2), height: Math.max(5, width + 2) }} />
                  </button>
                ))}
              </div>

              <span aria-hidden="true" className="call-drawing-toolbar-divider" />

              <div className="call-drawing-actions">
                <ToolButton
                  active={tool === "pen"}
                  icon={penIcon}
                  label="펜"
                  onClick={() => setTool("pen")}
                />
                <ToolButton
                  active={tool === "eraser"}
                  icon={eraserIcon}
                  label="지우개"
                  onClick={() => setTool("eraser")}
                />
                <ToolButton
                  disabled={historyIndex <= 0}
                  icon={undoIcon}
                  label="실행 취소"
                  onClick={undo}
                />
                <ToolButton
                  disabled={historyIndex >= historyLength - 1}
                  icon={redoIcon}
                  label="다시 실행"
                  onClick={redo}
                />
                <ToolButton icon={clearIcon} label="전체 지우기" onClick={clearCanvas} />
                {viewerRole === "PARENT" && (
                  <button
                    aria-label={saveStatus === "saving" ? "그림 저장 중" : "그림 저장"}
                    className="call-drawing-tool call-drawing-save-tool"
                    disabled={saveStatus === "saving"}
                    onClick={() => {
                      void saveDrawing().catch(() => undefined);
                    }}
                    title={saveStatus === "saving" ? "그림 저장 중" : "그림 저장"}
                    type="button"
                  >
                    <img alt="" src={saveIcon} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </FloatingPanel>

        <div className="call-drawing-canvas-stage">
          <div className="call-drawing-canvas-wrap">
            <canvas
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
              className={`call-drawing-save-toast${saveStatus !== "idle" ? " is-visible" : ""}${saveStatus === "error" ? " is-error" : ""}`}
              data-diary-id={savedDrawing?.diaryId}
              data-drawing-url={savedDrawing?.drawingUrl}
            >
              <span aria-hidden="true">
                {saveStatus === "error" ? "!" : saveStatus === "saving" ? "…" : "✓"}
              </span>
              {saveMessage}
            </div>
          </div>
        </div>
      </section>

      {viewerRole === "CHILD" && (
        <aside aria-label="아이 그림 도구" className="call-drawing-child-tools">
          <section className="call-drawing-topic-card">
            <span>오늘의 그림 주제</span>
            <h2>오늘은 어떤 공룡을 그려볼까?</h2>
            <p>가장 멋진 공룡을 상상해서 그려 보세요.</p>
          </section>

          <section aria-labelledby="child-drawing-tools-title" className="call-drawing-child-tool-card">
            <h2 id="child-drawing-tools-title">그림 도구</h2>
            <div aria-label="대표 색상" className="call-drawing-child-colors">
              {DRAWING_COLORS.slice(0, 6).map((drawingColor) => (
                <button
                  aria-label={`색상 ${drawingColor}`}
                  aria-pressed={color === drawingColor}
                  className={color === drawingColor ? "is-active" : ""}
                  key={drawingColor}
                  onClick={() => {
                    setColor(drawingColor);
                    setTool("pen");
                  }}
                  style={{ "--drawing-color": drawingColor } as React.CSSProperties}
                  type="button"
                />
              ))}
            </div>

            <div aria-label="선 굵기" className="call-drawing-child-widths">
              {STROKE_WIDTHS.map((width, index) => (
                <button
                  aria-label={`선 굵기 ${width}`}
                  aria-pressed={strokeWidth === width}
                  className={strokeWidth === width ? "is-active" : ""}
                  key={width}
                  onClick={() => setStrokeWidth(width)}
                  type="button"
                >
                  <span style={{ width: Math.max(7, width + 4), height: Math.max(7, width + 4) }} />
                  <small>{["얇게", "보통", "굵게"][index]}</small>
                </button>
              ))}
            </div>

            <div className="call-drawing-child-actions">
              <button
                aria-pressed={tool === "pen"}
                className={tool === "pen" ? "is-active" : ""}
                onClick={() => setTool("pen")}
                type="button"
              >
                <img alt="" src={penIcon} />
                <span>펜</span>
              </button>
              <button
                aria-pressed={tool === "eraser"}
                className={tool === "eraser" ? "is-active" : ""}
                onClick={() => setTool("eraser")}
                type="button"
              >
                <img alt="" src={eraserIcon} />
                <span>지우개</span>
              </button>
              <button disabled={historyIndex <= 0} onClick={undo} type="button">
                <img alt="" src={undoIcon} />
                <span>되돌리기</span>
              </button>
              <button onClick={clearCanvas} type="button">
                <img alt="" src={clearIcon} />
                <span>모두 지우기</span>
              </button>
            </div>
          </section>

          <section className="call-drawing-preview-card">
            <div className="call-drawing-preview-paper">
              {previewImage && <img alt="현재 그림 미리보기" src={previewImage} />}
            </div>
            <div>
              <strong>그림일기 미리보기</strong>
              <p>완성된 그림일기에서는 이렇게 보여요.</p>
            </div>
          </section>
        </aside>
      )}

      {viewerRole === "PARENT" && (
        <aside
          aria-hidden={!conversationPetOpen}
          aria-label="대화 주제 추천"
          className="call-drawing-pet-rail"
        >
          <div className="call-mode-pet-overlay">{conversationPet}</div>
        </aside>
      )}
    </div>
  );
  },
);

type MiniVideoTileProps = {
  cameraOn?: boolean;
  isLocal: boolean;
  label: string;
  microphoneOn: boolean;
  profileImage?: string | null;
};

function MiniVideoTile({
  cameraOn = true,
  isLocal,
  label,
  microphoneOn,
  profileImage = null,
}: MiniVideoTileProps) {
  return (
    <div className="call-drawing-mini-video" data-livekit-video-slot={isLocal ? "local" : "remote"}>
      {isLocal ? (
        cameraOn ? (
          <LocalVideo label={label} profileImage={profileImage} />
        ) : (
          <CameraOffPlaceholder label={label} profileImage={profileImage} />
        )
      ) : (
        <RemoteVideo label={label} profileImage={profileImage} />
      )}
      <span>{label}</span>
      <MediaStatusBadge enabled={microphoneOn} kind="microphone" label={`${label} 마이크`} />
    </div>
  );
}

type ToolButtonProps = {
  active?: boolean;
  disabled?: boolean;
  icon: string;
  label: string;
  onClick: () => void;
};

function ToolButton({
  active = false,
  disabled = false,
  icon,
  label,
  onClick,
}: ToolButtonProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={active || undefined}
      className={`call-drawing-tool${active ? " is-active" : ""}`}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      <img alt="" src={icon} />
    </button>
  );
}
