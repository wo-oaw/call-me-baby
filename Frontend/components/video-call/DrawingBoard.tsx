import {
  useRoomContext,
} from "@livekit/components-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { RoomEvent } from "livekit-client";
import type { CallRole } from "../../api/callRooms";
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
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import {
  type DrawingParticipant,
  clampPointerPercent,
} from "./drawingPointerChannel";

type DrawingBoardProps = {
  cameraOn: boolean;
  conversationPet?: ReactNode;
  conversationPetOpen?: boolean;
  localProfileImage?: string | null;
  microphoneOn: boolean;
  remoteName: string;
  remoteMicrophoneOn?: boolean;
  remoteProfileImage?: string | null;
  viewerRole?: CallRole;
};

type DrawingTool = "pen" | "eraser";
type DrawingPoint = { x: number; y: number };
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
      type: "stroke-end";
      participant: DrawingParticipant;
    }
  | { type: "drawing"; image: string }
  | { type: "clear" };

const DRAWING_DATA_TOPIC = "callmebaby-drawing";
const LEGACY_DRAWING_DATA_TOPIC = "callmebaby-tools";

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

export function DrawingBoard({
  cameraOn,
  conversationPet,
  conversationPetOpen = true,
  localProfileImage = null,
  microphoneOn,
  remoteName,
  remoteMicrophoneOn = true,
  remoteProfileImage = null,
  viewerRole = "PARENT",
}: DrawingBoardProps) {
  const room = useRoomContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });
  const lastPointPercentRef = useRef({ x: 0, y: 0 });
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [historyLength, setHistoryLength] = useState(0);
  const [tool, setTool] = useState<DrawingTool>("pen");
  const [color, setColor] = useState<string>(DRAWING_COLORS[1]);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WIDTHS[1]);
  const [saved, setSaved] = useState(false);
  const localDrawingParticipant: DrawingParticipant =
    viewerRole === "PARENT" ? "parent" : "child";
  const remoteDrawingParticipant: DrawingParticipant =
    localDrawingParticipant === "parent" ? "child" : "parent";
  const [pointers, setPointers] = useState<
    Record<DrawingParticipant, {
      x: number;
      y: number;
      active: boolean;
      visible: boolean;
    }>
  >({
    parent: { x: 78, y: 35, active: false, visible: true },
    child: { x: 48, y: 56, active: false, visible: true },
  });
  const sendDrawingMessage = useCallback(
    (message: DrawingMessage, reliable = true) => {
      const payload = new TextEncoder().encode(JSON.stringify(message));
      void room.localParticipant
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

  const updateHistoryState = useCallback((index: number, length: number) => {
    historyIndexRef.current = index;
    setHistoryIndex(index);
    setHistoryLength(length);
  }, []);

  const commitSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const activeHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    activeHistory.push(canvas.toDataURL("image/png"));
    historyRef.current = activeHistory.slice(-30);
    updateHistoryState(historyRef.current.length - 1, historyRef.current.length);
    setSaved(false);
  }, [updateHistoryState]);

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
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;

      const scale = canvas.width / canvas.getBoundingClientRect().width;
      const start = normalized
        ? { x: (from.x / 100) * canvas.width, y: (from.y / 100) * canvas.height }
        : from;
      const end = normalized
        ? { x: (to.x / 100) * canvas.width, y: (to.y / 100) * canvas.height }
        : to;

      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = segmentStrokeWidth * scale;
      context.strokeStyle = segmentColor;
      context.globalCompositeOperation =
        segmentTool === "eraser" ? "destination-out" : "source-over";
      context.stroke();
      context.globalCompositeOperation = "source-over";
    },
    [],
  );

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

        if (message.type === "pointer") {
          setPointers((current) => ({
            ...current,
            [remoteDrawingParticipant]: {
              x: clampPointerPercent(message.point.x),
              y: clampPointerPercent(message.point.y),
              active: message.active,
              visible: message.visible,
            },
          }));
          return;
        }

        if (message.type === "stroke") {
          drawSegment(
            message.from,
            message.to,
            message.color,
            message.strokeWidth,
            message.tool,
            true,
          );
          setPointers((current) => ({
            ...current,
            [remoteDrawingParticipant]: {
              x: clampPointerPercent(message.to.x),
              y: clampPointerPercent(message.to.y),
              active: true,
              visible: true,
            },
          }));
          return;
        }

        if (message.type === "stroke-end") {
          setPointers((current) => ({
            ...current,
            [remoteDrawingParticipant]: {
              ...current[remoteDrawingParticipant],
              active: false,
            },
          }));
          commitSnapshot();
          return;
        }

        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;

        if (message.type === "clear") {
          context.clearRect(0, 0, canvas.width, canvas.height);
          commitSnapshot();
        } else if (message.type === "drawing" && message.image) {
          const image = new Image();
          image.onload = () => {
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            commitSnapshot();
          };
          image.src = message.image;
        }
      } catch {
        // 다른 버전의 클라이언트가 보낸 패킷은 무시합니다.
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [commitSnapshot, drawSegment, remoteDrawingParticipant, room]);

  const restoreSnapshot = useCallback((index: number) => {
    const canvas = canvasRef.current;
    const snapshot = historyRef.current[index];
    if (!canvas || !snapshot) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    const image = new Image();
    image.onload = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = snapshot;
    updateHistoryState(index, historyRef.current.length);
  }, [updateHistoryState]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const canvasWrap = canvasWrapRef.current;
    if (!canvas || !canvasWrap) return;

    const resizeCanvas = () => {
      const rect = canvasWrap.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;

      const previous = document.createElement("canvas");
      previous.width = canvas.width;
      previous.height = canvas.height;
      const previousContext = previous.getContext("2d");
      if (previousContext && canvas.width && canvas.height) {
        previousContext.drawImage(canvas, 0, 0);
      }

      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * pixelRatio);
      canvas.height = Math.round(rect.height * pixelRatio);

      const context = canvas.getContext("2d");
      if (!context) return;

      if (previous.width && previous.height) {
        context.drawImage(previous, 0, 0, canvas.width, canvas.height);
      }

      if (historyRef.current.length === 0) {
        commitSnapshot();
      }
    };

    resizeCanvas();
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvasWrap);
    return () => observer.disconnect();
  }, [commitSnapshot]);

  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(false), 2400);
    return () => window.clearTimeout(timeout);
  }, [saved]);

  const getCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const getPointerPercent = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clampPointerPercent(((event.clientX - rect.left) / rect.width) * 100),
      y: clampPointerPercent(((event.clientY - rect.top) / rect.height) * 100),
    };
  };

  const updateLocalPointer = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    active: boolean,
  ) => {
    const pointer = getPointerPercent(event);
    setPointers((current) => ({
      ...current,
      [localDrawingParticipant]: { ...pointer, active, visible: true },
    }));
    sendDrawingMessage({
      type: "pointer",
      active,
      participant: localDrawingParticipant,
      point: pointer,
      visible: true,
    }, false);
  };

  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateLocalPointer(event, true);
    drawingRef.current = true;
    lastPointRef.current = getCanvasPoint(event);
    lastPointPercentRef.current = getPointerPercent(event);
  };

  const draw = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !drawingRef.current) {
      updateLocalPointer(event, false);
      return;
    }

    const nextPoint = getCanvasPoint(event);
    const nextPointPercent = getPointerPercent(event);
    drawSegment(lastPointRef.current, nextPoint, color, strokeWidth, tool);
    sendDrawingMessage({
      type: "stroke",
      color,
      from: lastPointPercentRef.current,
      participant: localDrawingParticipant,
      strokeWidth,
      to: nextPointPercent,
      tool,
    });
    lastPointRef.current = nextPoint;
    lastPointPercentRef.current = nextPointPercent;
    setPointers((current) => ({
      ...current,
      [localDrawingParticipant]: {
        ...nextPointPercent,
        active: true,
        visible: true,
      },
    }));
  };

  const finishDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    updateLocalPointer(event, false);
    commitSnapshot();
    sendDrawingMessage({
      type: "stroke-end",
      participant: localDrawingParticipant,
    });
  };

  const hideLocalPointer = () => {
    const localPointer = pointers[localDrawingParticipant];
    setPointers((current) => ({
      ...current,
      [localDrawingParticipant]: {
        ...current[localDrawingParticipant],
        active: false,
        visible: false,
      },
    }));
    sendDrawingMessage({
      type: "pointer",
      active: false,
      participant: localDrawingParticipant,
      point: { x: localPointer.x, y: localPointer.y },
      visible: false,
    }, false);
  };

  const undo = () => {
    if (historyIndexRef.current <= 0) return;
    restoreSnapshot(historyIndexRef.current - 1);
  };

  const redo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    restoreSnapshot(historyIndexRef.current + 1);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    commitSnapshot();
    sendDrawingMessage({ type: "clear" });
  };

  const saveDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const context = exportCanvas.getContext("2d");
    if (!context) return;

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    context.drawImage(canvas, 0, 0);
    exportCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `call-me-baby-drawing-${Date.now()}.png`;
      link.click();
      URL.revokeObjectURL(url);
      setSaved(true);
    }, "image/png");
  };

  return (
    <div className="call-drawing-layout">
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

        <div className="call-drawing-side-actions">
          <button
            aria-label="그림 저장"
            className="call-drawing-side-button"
            onClick={saveDrawing}
            title="그림 저장"
            type="button"
          >
            <img alt="" src={saveIcon} />
            <span className="call-drawing-save-label">그림 저장</span>
          </button>
        </div>
      </aside>

      <section
        aria-label="함께 그리는 그림판"
        className={`call-drawing-board${conversationPetOpen ? " is-pet-open" : " is-pet-closed"}`}
      >
        <div className="call-mode-pet-overlay">{conversationPet}</div>
        <div aria-label="그림 도구" className="call-drawing-toolbar" role="toolbar">
          <div className="call-drawing-palette-controls">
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
          </div>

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
          </div>
        </div>

        <div className="call-drawing-canvas-wrap" ref={canvasWrapRef}>
          <canvas
            aria-label="그림을 그리는 캔버스"
            className={`call-drawing-canvas is-${tool}`}
            data-livekit-data-channel="collaborative-drawing"
            onPointerCancel={finishDrawing}
            onPointerDown={startDrawing}
            onPointerMove={draw}
            onPointerLeave={hideLocalPointer}
            onPointerUp={finishDrawing}
            ref={canvasRef}
          />
          <span
            aria-hidden="true"
            className={`call-collab-pointer is-${remoteDrawingParticipant}${pointers[remoteDrawingParticipant].visible ? " is-visible" : ""}${pointers[remoteDrawingParticipant].active ? " is-drawing" : ""}`}
            style={{
              left: `${pointers[remoteDrawingParticipant].x}%`,
              top: `${pointers[remoteDrawingParticipant].y}%`,
            }}
          >
            {remoteName}
          </span>
          <span
            aria-hidden="true"
            className={`call-collab-pointer is-${localDrawingParticipant}${pointers[localDrawingParticipant].visible ? " is-visible" : ""}${pointers[localDrawingParticipant].active ? " is-drawing" : ""}`}
            style={{
              left: `${pointers[localDrawingParticipant].x}%`,
              top: `${pointers[localDrawingParticipant].y}%`,
            }}
          >
            나
          </span>
          <div aria-live="polite" className={`call-drawing-save-toast${saved ? " is-visible" : ""}`}>
            <span aria-hidden="true">✓</span> 그림을 저장했어요
          </div>
        </div>
      </section>
    </div>
  );
}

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
          <CameraOffPlaceholder label={label} />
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
