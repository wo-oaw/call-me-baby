import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import microphoneIcon from "../../assets/parent-video-call/microphone.svg";

export type StickerTarget = "child" | "parent";
export type FaceAnchor = "free" | "forehead" | "eyes" | "nose" | "cheek";

export type PlacedSticker = {
  id: number;
  emoji: string;
  target: StickerTarget;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  anchor: FaceAnchor;
};

type StickerOption = {
  emoji: string;
  label: string;
  anchor: FaceAnchor;
};

const STICKER_OPTIONS: StickerOption[] = [
  { emoji: "⭐", label: "별", anchor: "free" },
  { emoji: "❤️", label: "하트", anchor: "cheek" },
  { emoji: "🐽", label: "돼지 코", anchor: "nose" },
  { emoji: "👑", label: "왕관", anchor: "forehead" },
  { emoji: "👓", label: "안경", anchor: "eyes" },
  { emoji: "🎀", label: "리본", anchor: "forehead" },
  { emoji: "😊", label: "미소", anchor: "free" },
  { emoji: "🦋", label: "나비", anchor: "free" },
  { emoji: "🍬", label: "사탕", anchor: "free" },
  { emoji: "😇", label: "천사", anchor: "forehead" },
  { emoji: "😍", label: "하트 눈", anchor: "eyes" },
  { emoji: "🕶️", label: "선글라스", anchor: "eyes" },
] as const;

type StickerStudioProps = {
  cameraOn: boolean;
  childName: string;
  conversationPet?: ReactNode;
  conversationPetOpen?: boolean;
  microphoneOn: boolean;
  remoteMicrophoneOn?: boolean;
  stickers: PlacedSticker[];
  onChange: (stickers: PlacedSticker[]) => void;
};

const FACE_ANCHOR_POSITIONS: Record<Exclude<FaceAnchor, "free">, { x: number; y: number }> = {
  forehead: { x: 50, y: 19 },
  eyes: { x: 50, y: 39 },
  nose: { x: 50, y: 52 },
  cheek: { x: 66, y: 55 },
};

export function StickerStudio({
  cameraOn,
  childName,
  conversationPet,
  conversationPetOpen = true,
  microphoneOn,
  remoteMicrophoneOn = true,
  stickers,
  onChange,
}: StickerStudioProps) {
  const nextStickerId = useRef(Math.max(0, ...stickers.map((sticker) => sticker.id)) + 1);
  const [selectedOption, setSelectedOption] = useState<StickerOption>(STICKER_OPTIONS[0]);
  const [selectedStickerId, setSelectedStickerId] = useState<number | null>(
    stickers[stickers.length - 1]?.id ?? null,
  );
  const [hintVisible, setHintVisible] = useState(true);
  const hasPlacedSticker = stickers.length > 0;

  useEffect(() => {
    const timeout = window.setTimeout(() => setHintVisible(false), 3000);
    return () => window.clearTimeout(timeout);
  }, []);

  const addSticker = (
    target: StickerTarget,
    pointerPosition: { x: number; y: number },
  ) => {
    const position =
      selectedOption.anchor === "free"
        ? pointerPosition
        : FACE_ANCHOR_POSITIONS[selectedOption.anchor];
    const sticker: PlacedSticker = {
      id: nextStickerId.current,
      emoji: selectedOption.emoji,
      target,
      x: position.x,
      y: position.y,
      scale: selectedOption.anchor === "free" ? 1 : 1.15,
      rotation: selectedOption.emoji === "🎀" ? -8 : 0,
      anchor: selectedOption.anchor,
    };

    nextStickerId.current += 1;
    onChange([...stickers, sticker]);
    setSelectedStickerId(sticker.id);
  };

  const placeSticker = (
    target: StickerTarget,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if ((event.target as HTMLElement).closest("[data-placed-sticker]")) return;

    const rect = event.currentTarget.getBoundingClientRect();
    addSticker(target, {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  };

  const updateSticker = (id: number, patch: Partial<PlacedSticker>) => {
    onChange(
      stickers.map((sticker) => (sticker.id === id ? { ...sticker, ...patch } : sticker)),
    );
  };

  const deleteSticker = (id: number) => {
    onChange(stickers.filter((sticker) => sticker.id !== id));
    setSelectedStickerId(null);
  };

  return (
    <div className={`call-sticker-layout${conversationPetOpen ? " is-pet-open" : " is-pet-closed"}`}>
      <div
        aria-hidden={!hintVisible || hasPlacedSticker}
        className={`call-sticker-hint${!hintVisible || hasPlacedSticker ? " is-hidden" : ""}`}
      >
        <span aria-hidden="true">✨</span>
        스티커를 고른 뒤 붙이고 싶은 화면을 눌러주세요
      </div>

      <div className="call-sticker-video-grid">
        <StickerVideoTile
          microphoneOn={remoteMicrophoneOn}
          label={childName}
          onPlace={(event) => placeSticker("child", event)}
          onPlaceAtCenter={() => addSticker("child", { x: 50, y: 50 })}
          target="child"
        >
          <StickerLayer
            interactive
            selectedId={selectedStickerId}
            stickers={stickers.filter((sticker) => sticker.target === "child")}
            onDelete={deleteSticker}
            onSelect={setSelectedStickerId}
            onUpdate={updateSticker}
          />
        </StickerVideoTile>

        <StickerVideoTile
          cameraOn={cameraOn}
          microphoneOn={microphoneOn}
          label="나"
          onPlace={(event) => placeSticker("parent", event)}
          onPlaceAtCenter={() => addSticker("parent", { x: 50, y: 50 })}
          target="parent"
        >
          <StickerLayer
            interactive
            selectedId={selectedStickerId}
            stickers={stickers.filter((sticker) => sticker.target === "parent")}
            onDelete={deleteSticker}
            onSelect={setSelectedStickerId}
            onUpdate={updateSticker}
          />
        </StickerVideoTile>
      </div>

      <div className="call-sticker-bottom">
        <div aria-label="스티커 팔레트" className="call-sticker-palette" role="toolbar">
          {STICKER_OPTIONS.map((option) => (
            <button
              aria-label={option.label}
              aria-pressed={selectedOption.emoji === option.emoji}
              className={selectedOption.emoji === option.emoji ? "is-selected" : ""}
              key={`${option.emoji}-${option.label}`}
              onClick={() => setSelectedOption(option)}
              title={`${option.label}${option.anchor !== "free" ? " · 얼굴 포인트 추적" : ""}`}
              type="button"
            >
              <span aria-hidden="true">{option.emoji}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="call-mode-pet-overlay">{conversationPet}</div>
    </div>
  );
}

type StickerVideoTileProps = {
  cameraOn?: boolean;
  children: ReactNode;
  label: string;
  microphoneOn: boolean;
  onPlace: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPlaceAtCenter: () => void;
  target: StickerTarget;
};

function StickerVideoTile({
  cameraOn = true,
  children,
  label,
  microphoneOn,
  onPlace,
  onPlaceAtCenter,
  target,
}: StickerVideoTileProps) {
  const placeWithKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;

    event.preventDefault();
    onPlaceAtCenter();
  };

  return (
    <div
      aria-keyshortcuts="Enter Space"
      aria-label={`${label} 카메라에 스티커 붙이기. 엔터 또는 스페이스를 누르면 가운데에 붙습니다.`}
      className="call-sticker-video"
      data-livekit-video-slot={target === "parent" ? "local" : "remote"}
      onKeyDown={placeWithKeyboard}
      onPointerDown={onPlace}
      role="group"
      tabIndex={0}
    >
      {cameraOn ? (
        <div aria-hidden="true" className="call-video-slot-placeholder">
          <span>{label === "나" ? "나" : label.slice(0, 1)}</span>
        </div>
      ) : (
        <div className="call-camera-off-state">
          <span aria-hidden="true">▣</span>
          <strong>카메라 꺼짐</strong>
        </div>
      )}
      <span className="call-video-name">{label}</span>
      <span
        aria-label={microphoneOn ? `${label} 마이크 켜짐` : `${label} 마이크 꺼짐`}
        className={`parent-call-mic-badge${microphoneOn ? " is-on" : " is-off"}`}
      >
        <img alt="" src={microphoneIcon} />
      </span>
      <div
        aria-label={`${label} 얼굴 추적 오버레이`}
        className="call-mediapipe-layer"
        data-mediapipe-overlay={target}
      >
        {children}
      </div>
    </div>
  );
}

type StickerLayerProps = {
  interactive?: boolean;
  selectedId?: number | null;
  stickers: PlacedSticker[];
  onDelete?: (id: number) => void;
  onSelect?: (id: number) => void;
  onUpdate?: (id: number, patch: Partial<PlacedSticker>) => void;
};

export function StickerLayer({
  interactive = false,
  selectedId = null,
  stickers,
  onDelete,
  onSelect,
  onUpdate,
}: StickerLayerProps) {
  const dragRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    width: number;
    height: number;
  } | null>(null);

  const startDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    sticker: PlacedSticker,
  ) => {
    if (!interactive || !onUpdate) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const layer = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!layer) return;
    dragRef.current = {
      id: sticker.id,
      startX: event.clientX,
      startY: event.clientY,
      initialX: sticker.x,
      initialY: sticker.y,
      width: layer.width,
      height: layer.height,
    };
    onSelect?.(sticker.id);
  };

  const moveSticker = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !onUpdate) return;
    event.stopPropagation();
    onUpdate(drag.id, {
      x: Math.min(94, Math.max(6, drag.initialX + ((event.clientX - drag.startX) / drag.width) * 100)),
      y: Math.min(92, Math.max(8, drag.initialY + ((event.clientY - drag.startY) / drag.height) * 100)),
      anchor: "free",
    });
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  return (
    <>
      {stickers.map((sticker) => {
        const selected = interactive && sticker.id === selectedId;
        const canDelete = interactive && Boolean(onDelete);
        return (
          <div
            className={`call-placed-sticker${selected ? " is-selected" : ""}`}
            data-face-anchor={sticker.anchor}
            data-placed-sticker={sticker.id}
            key={sticker.id}
            onClick={(event) => {
              event.stopPropagation();
              onSelect?.(sticker.id);
            }}
            onPointerCancel={stopDrag}
            onPointerDown={(event) => startDrag(event, sticker)}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            style={{
              left: `${sticker.x}%`,
              top: `${sticker.y}%`,
              transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${sticker.scale})`,
            }}
          >
            <span aria-label={sticker.emoji} className="call-placed-sticker-emoji" role="img">
              {sticker.emoji}
            </span>

            {canDelete && (
              <button
                aria-label="스티커 삭제"
                className="call-sticker-handle is-delete"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete?.(sticker.id);
                }}
                onPointerDown={(event) => event.stopPropagation()}
                title="스티커 삭제"
                type="button"
              >
                ×
              </button>
            )}

            {selected && (
              <>
                <button
                  aria-label="스티커 회전"
                  className="call-sticker-handle is-rotate"
                  onClick={(event) => {
                    event.stopPropagation();
                    onUpdate?.(sticker.id, { rotation: sticker.rotation + 15 });
                  }}
                  type="button"
                >
                  ↻
                </button>
                <button
                  aria-label="스티커 크기 키우기"
                  className="call-sticker-handle is-resize"
                  onClick={(event) => {
                    event.stopPropagation();
                    onUpdate?.(sticker.id, {
                      scale: sticker.scale >= 1.75 ? 0.75 : sticker.scale + 0.25,
                    });
                  }}
                  type="button"
                >
                  ↘
                </button>
                {sticker.anchor !== "free" && (
                  <span className="call-face-anchor-badge">얼굴 추적</span>
                )}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
