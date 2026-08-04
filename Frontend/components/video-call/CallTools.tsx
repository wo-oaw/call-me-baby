import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import type { CallMode } from "./CallControls";

type Sticker = { id: string; emoji: string; x: number; y: number };
type ToolMessage =
  | { type: "drawing"; image: string }
  | { type: "clear" }
  | { type: "sticker"; sticker: Sticker };

const stickerOptions = ["🌈", "⭐", "🌼", "🐰", "🦊", "💛", "🎈", "🍀", "☀️", "🫧"];

function encodeMessage(message: ToolMessage) {
  return new TextEncoder().encode(JSON.stringify(message));
}

export function CallTools({ mode, onClose }: { mode: CallMode; onClose: () => void }) {
  const room = useRoomContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [stickers, setStickers] = useState<Sticker[]>([]);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    context.fillStyle = "#fffdf8";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const send = useCallback((message: ToolMessage) => {
    void room.localParticipant.publishData(encodeMessage(message), {
      reliable: true,
      topic: "callmebaby-tools",
    });
  }, [room]);

  useEffect(() => {
    if (mode === "drawing") {
      clearCanvas();
    }
  }, [clearCanvas, mode]);

  useEffect(() => {
    const handleData = (payload: Uint8Array, _participant?: unknown, _kind?: unknown, topic?: string) => {
      if (topic !== "callmebaby-tools") return;

      try {
        const message = JSON.parse(new TextDecoder().decode(payload)) as ToolMessage;
        if (message.type === "sticker") {
          setStickers((current) =>
            current.some((sticker) => sticker.id === message.sticker.id)
              ? current
              : [...current, message.sticker],
          );
          return;
        }

        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;

        if (message.type === "clear") {
          clearCanvas();
          return;
        }

        const image = new Image();
        image.onload = () => {
          context.clearRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
        };
        image.src = message.image;
      } catch {
        // Ignore malformed packets from older clients.
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [clearCanvas, room]);

  const getPoint = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
  };

  const startDrawing = (event: PointerEvent<HTMLCanvasElement>) => {
    const context = event.currentTarget.getContext("2d");
    if (!context) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getPoint(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.strokeStyle = "#e4a400";
    context.lineWidth = 12;
    context.lineCap = "round";
    context.lineJoin = "round";
    drawingRef.current = true;
  };

  const draw = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const point = getPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const stopDrawing = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const canvas = canvasRef.current;
    if (canvas) send({ type: "drawing", image: canvas.toDataURL("image/jpeg", 0.72) });
  };

  const addSticker = (emoji: string) => {
    const sticker = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      emoji,
      x: 22 + (stickers.length * 19) % 58,
      y: 24 + (stickers.length * 23) % 52,
    };
    setStickers((current) => [...current, sticker]);
    send({ type: "sticker", sticker });
  };

  if (mode === "call") return null;

  return (
    <section className="livekit-tool-panel" aria-label={mode === "drawing" ? "공동 그림판" : "스티커"}>
      <header>
        <div>
          <span className="livekit-panel-kicker">TOGETHER</span>
          <h2>{mode === "drawing" ? "같이 그려볼까요?" : "마음에 드는 스티커를 골라요"}</h2>
        </div>
        <button aria-label="통화 화면으로 돌아가기" onClick={onClose} type="button">닫기</button>
      </header>
      {mode === "drawing" ? (
        <div className="livekit-canvas-frame">
          <canvas
            ref={canvasRef}
            aria-label="공동으로 그림을 그리는 캔버스"
            height={640}
            onPointerCancel={stopDrawing}
            onPointerDown={startDrawing}
            onPointerMove={draw}
            onPointerUp={stopDrawing}
            width={1120}
          />
          <button
            className="livekit-canvas-clear"
            onClick={() => {
              clearCanvas();
              send({ type: "clear" });
            }}
            type="button"
          >
            모두 지우기
          </button>
        </div>
      ) : (
        <div className="livekit-sticker-workspace">
          <div className="livekit-sticker-stage">
            {stickers.map((sticker) => (
              <span key={sticker.id} style={{ left: `${sticker.x}%`, top: `${sticker.y}%` }}>
                {sticker.emoji}
              </span>
            ))}
            <p>{stickers.length ? "스티커를 눌러 마음을 표현해 보세요." : "아래에서 스티커를 골라 보세요."}</p>
          </div>
          <div className="livekit-sticker-picker">
            {stickerOptions.map((sticker) => (
              <button key={sticker} onClick={() => addSticker(sticker)} type="button">{sticker}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
