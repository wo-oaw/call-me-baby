import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useParams } from "react-router-dom";
import {
  createCallStateChannel,
  type CallStateMessage,
} from "../components/video-call/callStateChannel";
import {
  clampPointerPercent,
  createDrawingPointerChannel,
  type DrawingPointerMessage,
} from "../components/video-call/drawingPointerChannel";
import "../styles/child-room.css";

type RoomScreen = "entry" | "deferred" | "call";
type DrawingTool = "pen" | "eraser";

const stickerOptions = [
  "★", "♥", "🐽", "👑", "👓", "🎀", "😊", "🦋", "🍬",
  "🦄", "🌵", "😇", "😍", "💕", "🤍", "👍", "👀", "🕶️",
];
const drawingColors = ["#ffc505", "#f15252", "#3cd06b", "#5b8def", "#242629"];

function getChildName(roomToken?: string) {
  return roomToken === "demo" ? "서윤" : "아이";
}

function formatCallTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `00:${minutes}:${seconds}`;
}

function stopMediaStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function fillCanvasSurface(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const surfaceColor =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--cmb-child-surface")
      .trim() || "#ffffff";

  context.globalCompositeOperation = "source-over";
  context.fillStyle = surfaceColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
}

type ChildCallActionProps = {
  className?: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  onClick: () => void;
};

function ChildCallAction({
  className = "",
  label,
  icon,
  active = true,
  danger = false,
  onClick,
}: ChildCallActionProps) {
  return (
    <button
      className={`child-call-action ${className}${active ? " is-active" : " is-off"}${danger ? " is-danger" : ""}`}
      type="button"
      aria-pressed={!danger ? active : undefined}
      onClick={onClick}
    >
      <span className="child-call-action-icon" aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

function ChildSelfPreview({
  childName,
  cameraOn,
  mediaStream,
  localVideoRef,
}: {
  childName: string;
  cameraOn: boolean;
  mediaStream: MediaStream | null;
  localVideoRef: (node: HTMLVideoElement | null) => void;
}) {
  if (!cameraOn) {
    return (
      <div className="child-call-self-off">
        <span className="call-glyph call-glyph-camera" aria-hidden="true" />
        <small>영상 꺼짐</small>
      </div>
    );
  }

  return mediaStream ? (
    <video
      ref={localVideoRef}
      autoPlay
      muted
      playsInline
      aria-label={`${childName}의 카메라 화면`}
    />
  ) : (
    <div className="child-call-self-preview-fallback">
      <img src="/images/child-call-self.png" alt="" />
      <span>카메라 권한을 기다리는 중</span>
    </div>
  );
}

type ChildRoomPageProps = {
  preview?: boolean;
};

export function ChildRoomPage({ preview = false }: ChildRoomPageProps) {
  const { roomToken: routeRoomToken } = useParams();
  const roomToken = routeRoomToken ?? (preview ? "demo" : undefined);
  const queryChildName = new URLSearchParams(window.location.search).get("childName");
  const childName = queryChildName?.trim() || getChildName(roomToken);
  const [screen, setScreen] = useState<RoomScreen>("entry");
  const [cameraOn, setCameraOn] = useState(true);
  const [microphoneOn, setMicrophoneOn] = useState(true);
  const [parentMicrophoneOn, setParentMicrophoneOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [remoteCameraOn, setRemoteCameraOn] = useState(
    () => new URLSearchParams(window.location.search).get("remote") !== "off",
  );
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);
  const [drawingOpen, setDrawingOpen] = useState(false);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [selectedSticker, setSelectedSticker] = useState<string | null>(null);
  const [drawingColor, setDrawingColor] = useState(drawingColors[0]);
  const [drawingTool, setDrawingTool] = useState<DrawingTool>("pen");
  const [brushSize, setBrushSize] = useState(12);
  const [isDrawing, setIsDrawing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(12 * 60 + 48);
  const [localVideoElement, setLocalVideoElement] = useState<HTMLVideoElement | null>(null);
  const drawingCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingHistoryRef = useRef<string[]>([]);
  const drawingRedoRef = useRef<string[]>([]);
  const drawingPointerChannelRef = useRef<BroadcastChannel | null>(null);
  const callStateChannelRef = useRef<BroadcastChannel | null>(null);
  const microphoneOnRef = useRef(microphoneOn);
  const [parentPointer, setParentPointer] = useState({
    x: 78,
    y: 35,
    active: false,
    visible: true,
  });
  const [childPointer, setChildPointer] = useState({
    x: 48,
    y: 56,
    active: false,
    visible: true,
  });

  useEffect(() => {
    const channel = createDrawingPointerChannel();
    if (!channel) return;

    drawingPointerChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<DrawingPointerMessage>) => {
      const message = event.data;
      if (!message || message.participant !== "parent") return;

      setParentPointer({
        x: clampPointerPercent(message.x),
        y: clampPointerPercent(message.y),
        active: message.active,
        visible: message.visible,
      });
    };

    return () => {
      channel.close();
      drawingPointerChannelRef.current = null;
    };
  }, []);

  useEffect(() => {
    microphoneOnRef.current = microphoneOn;
    callStateChannelRef.current?.postMessage({
      participant: "child",
      type: "state",
      microphoneOn,
    } satisfies CallStateMessage);
  }, [microphoneOn]);

  useEffect(() => {
    const channel = createCallStateChannel();
    if (!channel) return;

    callStateChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<CallStateMessage>) => {
      const message = event.data;
      if (!message || message.participant !== "parent") return;

      if (message.type === "request") {
        channel.postMessage({
          participant: "child",
          type: "state",
          microphoneOn: microphoneOnRef.current,
        } satisfies CallStateMessage);
        return;
      }

      setParentMicrophoneOn(message.microphoneOn);
    };
    channel.postMessage({ participant: "child", type: "request" } satisfies CallStateMessage);

    return () => {
      channel.close();
      callStateChannelRef.current = null;
    };
  }, []);

  const publishDrawingPointer = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    active: boolean,
    visible = true,
  ) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const pointer = {
      x: clampPointerPercent(((event.clientX - bounds.left) / bounds.width) * 100),
      y: clampPointerPercent(((event.clientY - bounds.top) / bounds.height) * 100),
    };
    setChildPointer({ ...pointer, active, visible });
    drawingPointerChannelRef.current?.postMessage({
      participant: "child",
      ...pointer,
      active,
      visible,
    } satisfies DrawingPointerMessage);
  };

  const hideChildPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    publishDrawingPointer(event, false, false);
  };

  useEffect(() => {
    const video = localVideoElement;

    if (!video || !mediaStream) {
      return;
    }

    video.srcObject = mediaStream;
    void video.play().catch(() => undefined);
  }, [localVideoElement, mediaStream]);

  useEffect(() => () => stopMediaStream(mediaStream), [mediaStream]);

  useEffect(() => {
    if (screen !== "call") {
      return;
    }

    const timer = window.setInterval(() => {
      setElapsedSeconds((current) => current + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [screen]);

  useEffect(() => {
    if (!drawingOpen) {
      return;
    }

    const canvas = drawingCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      return;
    }

    fillCanvasSurface(canvas, context);
    drawingHistoryRef.current = [];
    drawingRedoRef.current = [];
  }, [drawingOpen]);

  const enterCall = async () => {
    setPermissionMessage(null);
    setDrawingOpen(false);
    setStickersOpen(false);
    setScreen("call");

    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionMessage("이 브라우저에서는 카메라를 연결할 수 없어요.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      setMediaStream(stream);
      setPermissionMessage(null);
    } catch {
      setPermissionMessage(
        "카메라와 마이크 권한이 없어도 통화 화면을 먼저 볼 수 있어요. 브라우저 주소창의 카메라 권한을 허용한 뒤 다시 들어와 주세요.",
      );
    }
  };

  const deferCall = () => {
    setScreen("deferred");
  };

  const leaveCall = () => {
    stopMediaStream(mediaStream);
    setMediaStream(null);
    setCameraOn(true);
    setMicrophoneOn(true);
    setSoundOn(true);
    setRemoteCameraOn(true);
    setDrawingOpen(false);
    setStickersOpen(false);
    setSelectedSticker(null);
    setScreen("entry");
  };

  const toggleCamera = () => {
    const nextValue = !cameraOn;
    mediaStream?.getVideoTracks().forEach((track) => {
      track.enabled = nextValue;
    });
    setCameraOn(nextValue);
  };

  const toggleMicrophone = () => {
    const nextValue = !microphoneOn;
    mediaStream?.getAudioTracks().forEach((track) => {
      track.enabled = nextValue;
    });
    setMicrophoneOn(nextValue);
  };

  const getCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
  };

  const drawOnCanvas = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    publishDrawingPointer(event, isDrawing);
    if (!isDrawing) {
      return;
    }

    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    const point = getCanvasPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const startDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    canvas.setPointerCapture(event.pointerId);
    publishDrawingPointer(event, true);
    drawingHistoryRef.current.push(canvas.toDataURL("image/png"));
    drawingRedoRef.current = [];
    const point = getCanvasPoint(event);
    context.globalCompositeOperation = drawingTool === "eraser" ? "destination-out" : "source-over";
    context.strokeStyle = drawingColor;
    context.lineWidth = drawingTool === "eraser" ? 42 : brushSize;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(point.x, point.y);
    setIsDrawing(true);
  };

  const stopDrawing = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    publishDrawingPointer(event, false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDrawing(false);
  };

  const clearDrawing = () => {
    const canvas = drawingCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) {
      drawingHistoryRef.current.push(canvas.toDataURL("image/png"));
      drawingRedoRef.current = [];
      fillCanvasSurface(canvas, context);
    }
  };

  const restoreDrawing = (dataUrl: string) => {
    const canvas = drawingCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      return;
    }

    const image = new Image();
    image.onload = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = dataUrl;
  };

  const undoDrawing = () => {
    const canvas = drawingCanvasRef.current;
    if (!canvas || drawingHistoryRef.current.length === 0) {
      return;
    }

    drawingRedoRef.current.push(canvas.toDataURL("image/png"));
    const previous = drawingHistoryRef.current.pop();
    if (previous) {
      restoreDrawing(previous);
    }
  };

  const redoDrawing = () => {
    const canvas = drawingCanvasRef.current;
    if (!canvas || drawingRedoRef.current.length === 0) {
      return;
    }

    drawingHistoryRef.current.push(canvas.toDataURL("image/png"));
    const next = drawingRedoRef.current.pop();
    if (next) {
      restoreDrawing(next);
    }
  };

  const saveDrawing = () => {
    const canvas = drawingCanvasRef.current;
    if (!canvas) {
      return;
    }

    const link = document.createElement("a");
    link.download = "callmebaby-drawing.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const renderCallLayout = () => (
    <section className="child-call-layout" aria-label="영상통화 화면">
      <div className="child-call-stage">
        <div className={`child-call-remote-video${remoteCameraOn ? "" : " is-off"}`}>
          {remoteCameraOn ? (
            <img src="/images/child-call-room.png" alt="보호자 영상" />
          ) : (
            <div className="child-call-remote-off-state">
              <strong>엄마</strong>
              <span>영상이 꺼져 있어요</span>
            </div>
          )}
        </div>

        <span className="child-call-timer">{formatCallTime(elapsedSeconds)}</span>

        <div className="child-call-self">
          <ChildSelfPreview
            childName={childName}
            cameraOn={cameraOn}
            mediaStream={mediaStream}
            localVideoRef={setLocalVideoElement}
          />
          <span className="child-call-name-chip">나</span>
          <div className="child-call-self-state" aria-hidden="true">
            <span className={!microphoneOn ? "is-off" : ""}>
              <span className="call-glyph call-glyph-mic" />
              마이크
            </span>
            <span className={!cameraOn ? "is-off" : ""}>
              <span className="call-glyph call-glyph-camera" />
              영상
            </span>
          </div>
        </div>

    </div>

      <div className="child-call-bottom-bar">
        <div className="child-call-participants" aria-label="통화 조작">
          <ChildCallAction
            className="is-microphone-control"
            label="마이크"
            active={microphoneOn}
            icon={<span className="call-glyph call-glyph-mic" />}
            onClick={toggleMicrophone}
          />
          <ChildCallAction
            label="영상"
            active={cameraOn}
            icon={<span className="call-glyph call-glyph-camera" />}
            onClick={toggleCamera}
          />
          <ChildCallAction
            label="사운드"
            active={soundOn}
            icon={<span className="call-glyph call-glyph-sound" />}
            onClick={() => setSoundOn((current) => !current)}
          />
          <ChildCallAction
            label="통화 종료"
            danger
            icon={<img src="/images/drawing-call-end.svg" alt="" />}
            onClick={leaveCall}
          />
        </div>

        <div className="child-call-tools" aria-label="통화 도구">
          <ChildCallAction
            label="그림판"
            active={drawingOpen}
            icon={<span className="child-call-tool-glyph">✎</span>}
            onClick={() => {
              setDrawingOpen(true);
              setStickersOpen(false);
            }}
          />
          <ChildCallAction
            label="스티커"
            active={stickersOpen}
            icon={<span className="child-call-tool-glyph">★</span>}
            onClick={() => {
              setStickersOpen(true);
              setDrawingOpen(false);
            }}
          />
        </div>
      </div>

      {permissionMessage && (
        <p className="child-call-permission" role="status">
          {permissionMessage}
        </p>
      )}
    </section>
  );

  const renderDrawingBoard = () => (
    <section className="child-drawing-mode" aria-label="그림판">
      <aside className="child-drawing-people" aria-label="영상통화 참여자">
        <div className="child-drawing-person">
          <img src="/images/drawing-video-5.png" alt="엄마 영상" />
          <span>엄마</span>
          <span
            aria-label={parentMicrophoneOn ? "엄마 마이크 켜짐" : "엄마 마이크 꺼짐"}
            className={`child-board-mic-badge${parentMicrophoneOn ? " is-on" : " is-off"}`}
          >
            <span aria-hidden="true" className="call-glyph call-glyph-mic" />
          </span>
        </div>
        <div className="child-drawing-person child-drawing-child-video">
          <ChildSelfPreview
            childName={childName}
            cameraOn={cameraOn}
            mediaStream={mediaStream}
            localVideoRef={setLocalVideoElement}
          />
          <span>나</span>
          <span
            aria-label={microphoneOn ? "내 마이크 켜짐" : "내 마이크 꺼짐"}
            className={`child-board-mic-badge${microphoneOn ? " is-on" : " is-off"}`}
          >
            <span aria-hidden="true" className="call-glyph call-glyph-mic" />
          </span>
        </div>

        <div className="child-drawing-side-actions">
          <button type="button" onClick={saveDrawing}>
            <img src="/images/drawing-save.svg" alt="" />
            <span>그림 저장</span>
          </button>
          <button type="button" onClick={() => setDrawingOpen(false)}>
            <img src="/images/drawing-close.svg" alt="" />
            <span>그림판 닫기</span>
          </button>
          <button className="is-danger" type="button" onClick={leaveCall}>
            <span className="child-call-end-icon" aria-hidden="true">
              <img src="/images/drawing-call-end.svg" alt="" />
            </span>
            <span>통화 종료</span>
          </button>
        </div>
      </aside>

      <div className="child-drawing-canvas-wrap">
        <canvas
          ref={drawingCanvasRef}
          className="child-drawing-canvas"
          width={1378}
          height={968}
          onPointerDown={startDrawing}
          onPointerMove={drawOnCanvas}
          onPointerLeave={hideChildPointer}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          aria-label="그림을 그릴 수 있는 캔버스"
        />
        <span
          aria-hidden="true"
          className={`child-collab-pointer is-parent${parentPointer.visible ? " is-visible" : ""}${parentPointer.active ? " is-drawing" : ""}`}
          style={{ left: `${parentPointer.x}%`, top: `${parentPointer.y}%` }}
        >
          엄마
        </span>
        <span
          aria-hidden="true"
          className={`child-collab-pointer is-child${childPointer.visible ? " is-visible" : ""}${childPointer.active ? " is-drawing" : ""}`}
          style={{ left: `${childPointer.x}%`, top: `${childPointer.y}%` }}
        >
          나
        </span>
        <div className="child-drawing-toolbar" role="toolbar" aria-label="그림 도구">
          <button
            className={`child-drawing-tool${drawingTool === "pen" ? " is-selected" : ""}`}
            type="button"
            onClick={() => setDrawingTool("pen")}
          >
            <img src="/images/drawing-pen.svg" alt="" />
            <span>펜</span>
          </button>
          <span className="child-drawing-divider" aria-hidden="true" />
          <div className="child-drawing-sizes" aria-label="펜 굵기">
            {[8, 16, 28].map((size) => (
              <button
                key={size}
                className={`child-drawing-size${brushSize === size ? " is-selected" : ""}`}
                type="button"
                aria-label={`펜 굵기 ${size}`}
                aria-pressed={brushSize === size}
                onClick={() => {
                  setBrushSize(size);
                  setDrawingTool("pen");
                }}
              >
                <span style={{ width: size / 2, height: size / 2 }} />
              </button>
              ))}
            </div>
          <span className="child-drawing-divider" aria-hidden="true" />
          <div className="child-drawing-colors" aria-label="펜 색상">
            {drawingColors.map((color) => (
              <button
                key={color}
                className={`child-drawing-color${drawingColor === color ? " is-selected" : ""}`}
                style={{ backgroundColor: color }}
                type="button"
                aria-label={`${color} 색상`}
                aria-pressed={drawingColor === color}
                onClick={() => {
                  setDrawingColor(color);
                  setDrawingTool("pen");
                }}
              />
            ))}
          </div>
          <span className="child-drawing-divider" aria-hidden="true" />
          <button
            className={`child-drawing-tool${drawingTool === "eraser" ? " is-selected" : ""}`}
            type="button"
            onClick={() => setDrawingTool("eraser")}
          >
            <img src="/images/drawing-eraser.svg" alt="" />
            <span>지우개</span>
          </button>
          <span className="child-drawing-divider" aria-hidden="true" />
          <button className="child-drawing-tool" type="button" onClick={undoDrawing}>
            <img src="/images/drawing-undo.svg" alt="" />
            <span>실행 취소</span>
          </button>
          <button className="child-drawing-tool" type="button" onClick={redoDrawing}>
            <img src="/images/drawing-redo.svg" alt="" />
            <span>다시 실행</span>
          </button>
          <span className="child-drawing-divider" aria-hidden="true" />
          <button className="child-drawing-tool" type="button" onClick={clearDrawing}>
            <img src="/images/drawing-delete.svg" alt="" />
            <span>전체 삭제</span>
          </button>
        </div>
      </div>
    </section>
  );

  const renderStickerBoard = () => (
    <section className="child-sticker-mode" aria-label="스티커판">
      <div className="child-sticker-video-grid">
        <div className="child-sticker-video-card">
          <img src="/images/sticker-video-3.png" alt="엄마 영상" />
          <span>엄마</span>
          <span
            aria-label={parentMicrophoneOn ? "엄마 마이크 켜짐" : "엄마 마이크 꺼짐"}
            className={`child-board-mic-badge${parentMicrophoneOn ? " is-on" : " is-off"}`}
          >
            <span aria-hidden="true" className="call-glyph call-glyph-mic" />
          </span>
        </div>
        <div className="child-sticker-video-card child-sticker-self-card">
          <ChildSelfPreview
            childName={childName}
            cameraOn={cameraOn}
            mediaStream={mediaStream}
            localVideoRef={setLocalVideoElement}
          />
          <span>나</span>
          {selectedSticker && (
            <div className="child-sticker-selected" aria-label={`선택한 스티커 ${selectedSticker}`}>
              <strong>{selectedSticker}</strong>
              <button
                aria-label="스티커 삭제"
                className="child-sticker-delete"
                onClick={() => setSelectedSticker(null)}
                title="스티커 삭제"
                type="button"
              >
                ×
              </button>
            </div>
          )}
          <span
            aria-label={microphoneOn ? "내 마이크 켜짐" : "내 마이크 꺼짐"}
            className={`child-board-mic-badge${microphoneOn ? " is-on" : " is-off"}`}
          >
            <span aria-hidden="true" className="call-glyph call-glyph-mic" />
          </span>
        </div>
      </div>

      <div className="child-sticker-picker" aria-label="스티커 목록">
        {stickerOptions.map((sticker) => (
          <button
            key={sticker}
            className={selectedSticker === sticker ? "is-selected" : ""}
            type="button"
            aria-label={`${sticker} 스티커 선택`}
            aria-pressed={selectedSticker === sticker}
            onClick={() => setSelectedSticker(sticker)}
          >
            {sticker}
          </button>
        ))}
      </div>

      <div className="child-sticker-side-actions">
        <button type="button" onClick={() => setStickersOpen(false)}>
          <img src="/images/drawing-close.svg" alt="" />
          <span>스티커판 닫기</span>
        </button>
        <button className="is-danger" type="button" onClick={leaveCall}>
          <span className="child-call-end-icon" aria-hidden="true">
            <img src="/images/drawing-call-end.svg" alt="" />
          </span>
          <span>통화 종료</span>
        </button>
      </div>
    </section>
  );

  if (screen === "call") {
    return (
      <main
        className="child-call-page"
        data-child-screen={drawingOpen ? "drawing" : stickersOpen ? "stickers" : "call"}
      >
        {drawingOpen ? renderDrawingBoard() : stickersOpen ? renderStickerBoard() : renderCallLayout()}
      </main>
    );
  }

  return (
    <main className="child-room-page" data-child-screen={screen}>
      <header className="child-room-header">
        <img
          className="child-room-logo"
          src="/images/child-room-logo.png"
          alt="콜미베이비"
        />
        <div className="child-room-safe-badge">
          <img src="/images/child-room-safe.svg" alt="" />
          <span>보호자가 보낸 안전한 초대 링크</span>
        </div>
      </header>

      <div className="child-room-dim" aria-hidden="true" />

      <section
        className="child-room-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="child-room-title"
      >
        <div className="child-room-character">
          <img src="/images/child-room-dog.png" alt="" />
          <p>{childName}야! 기다리고 있었어</p>
        </div>

        <div className="child-room-content">
          {screen === "deferred" ? (
            <>
              <span className="child-room-pill">잠시 쉬어도 괜찮아</span>
              <h1 id="child-room-title">
                준비되면
                <br />
                다시 연결해 주세요
              </h1>
              <p className="child-room-description">
                보호자가 보낸 링크를 다시 누르면
                <br />
                언제든 영상통화를 시작할 수 있어요.
              </p>
              <div className="child-room-info">
                <span aria-hidden="true">✦</span>
                링크는 그대로 안전하게 보관돼요.
              </div>
              <button
                className="child-room-primary-button child-room-retry-button"
                type="button"
                onClick={() => setScreen("entry")}
              >
                다시 연결하기
              </button>
            </>
          ) : (
            <>
              <span className="child-room-pill">초대 링크</span>
              <h1 id="child-room-title">
                링크로 영상통화를
                <br />
                연결할까요?
              </h1>
              <p className="child-room-description">
                보호자가 보내준 안전한 링크예요.
                <br />
                연결하면 바로 영상통화를 시작할 수 있어요.
              </p>
              <div className="child-room-info">
                <span aria-hidden="true">✦</span>
                연결 버튼을 누르면 보호자와 바로 만나요.
              </div>
              <div className="child-room-actions">
                <button
                  className="child-room-secondary-button"
                  type="button"
                  onClick={deferCall}
                >
                  나중에 할래요
                </button>
                <button
                  className="child-room-primary-button"
                  type="button"
                  onClick={enterCall}
                >
                  연결하기
                </button>
              </div>
              <p className="child-room-note">언제든 통화를 종료할 수 있어요.</p>
            </>
          )}
        </div>
      </section>

      <p className="visually-hidden">
        현재 방 코드: {roomToken ?? "없음"}
      </p>
    </main>
  );
}
