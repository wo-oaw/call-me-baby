import { useRoomContext } from "@livekit/components-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { RoomEvent } from "livekit-client";
import {
  CameraOffPlaceholder,
  MediaStatusBadge,
} from "./ParentMediaStatus";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";

export type StickerTarget = "child" | "parent";
export type FaceAnchor = "free" | "forehead" | "eyes" | "nose" | "cheek";

export type PlacedSticker = {
  id: number;
  optionId: string;
  emoji: string;
  target: StickerTarget;
  x: number;
  y: number;
  anchor: FaceAnchor;
};

type StickerOption = {
  id: string;
  emoji: string;
  label: string;
  anchor: FaceAnchor;
};

const STICKER_OPTIONS: StickerOption[] = [
  { id: "star", emoji: "⭐", label: "별", anchor: "free" },
  { id: "heart", emoji: "❤️", label: "하트", anchor: "cheek" },
  { id: "pig-nose", emoji: "🐽", label: "돼지 코", anchor: "nose" },
  { id: "crown", emoji: "👑", label: "왕관", anchor: "forehead" },
  { id: "glasses", emoji: "👓", label: "안경", anchor: "eyes" },
  { id: "ribbon", emoji: "🎀", label: "리본", anchor: "forehead" },
  { id: "smile", emoji: "😊", label: "미소", anchor: "free" },
  { id: "butterfly", emoji: "🦋", label: "나비", anchor: "free" },
  { id: "candy", emoji: "🍬", label: "사탕", anchor: "free" },
  { id: "angel", emoji: "😇", label: "천사", anchor: "forehead" },
  { id: "heart-eyes", emoji: "😍", label: "하트 눈", anchor: "eyes" },
  { id: "sunglasses", emoji: "🕶️", label: "선글라스", anchor: "eyes" },
  { id: "flower", emoji: "🌸", label: "꽃", anchor: "free" },
  { id: "rainbow", emoji: "🌈", label: "무지개", anchor: "free" },
  { id: "cloud", emoji: "☁️", label: "구름", anchor: "free" },
  { id: "moon", emoji: "🌙", label: "달", anchor: "free" },
  { id: "sun", emoji: "☀️", label: "해", anchor: "free" },
  { id: "cat", emoji: "🐱", label: "고양이 귀", anchor: "forehead" },
  { id: "dog", emoji: "🐶", label: "강아지 귀", anchor: "forehead" },
  { id: "bunny-ears", emoji: "🐰", label: "토끼 귀", anchor: "forehead" },
  { id: "mustache", emoji: "🥸", label: "콧수염", anchor: "nose" },
  { id: "blush", emoji: "☺️", label: "볼터치", anchor: "cheek" },
  { id: "dinosaur", emoji: "🦖", label: "공룡", anchor: "free" },
  { id: "bear", emoji: "🐻", label: "곰", anchor: "free" },
  { id: "rabbit", emoji: "🐇", label: "토끼", anchor: "free" },
  { id: "balloon", emoji: "🎈", label: "풍선", anchor: "free" },
  { id: "cake", emoji: "🎂", label: "케이크", anchor: "free" },
  { id: "sparkles", emoji: "✨", label: "반짝이", anchor: "free" },
  { id: "music", emoji: "🎵", label: "음표", anchor: "free" },
  { id: "magic-wand", emoji: "🪄", label: "마법봉", anchor: "free" },
] as const;

type StickerStudioProps = {
  cameraOn: boolean;
  childName: string;
  childProfileImage?: string | null;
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
  childProfileImage = null,
  conversationPet,
  conversationPetOpen = true,
  microphoneOn,
  remoteMicrophoneOn = true,
  stickers,
  onChange,
}: StickerStudioProps) {
  const room = useRoomContext();
  const nextStickerId = useRef(Math.max(0, ...stickers.map((sticker) => sticker.id)) + 1);
  const stickersRef = useRef(stickers);
  const onChangeRef = useRef(onChange);
  const remoteStickerIdsRef = useRef(new Set<string>());
  const [selectedOption, setSelectedOption] = useState<StickerOption>(STICKER_OPTIONS[0]);
  const [selectedStickerId, setSelectedStickerId] = useState<number | null>(
    stickers[stickers.length - 1]?.id ?? null,
  );
  const [hintVisible, setHintVisible] = useState(true);
  const hasPlacedSticker = stickers.length > 0;

  useEffect(() => {
    stickersRef.current = stickers;
    onChangeRef.current = onChange;
  }, [onChange, stickers]);

  useEffect(() => {
    const handleData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== "callmebaby-tools") return;

      try {
        const message = JSON.parse(new TextDecoder().decode(payload)) as {
          type?: string;
          sticker?: { id?: string; emoji?: string; x?: number; y?: number };
        };
        const sticker = message.sticker;
        if (
          message.type !== "sticker" ||
          !sticker?.id ||
          !sticker.emoji ||
          typeof sticker.x !== "number" ||
          typeof sticker.y !== "number" ||
          remoteStickerIdsRef.current.has(sticker.id)
        ) {
          return;
        }

        remoteStickerIdsRef.current.add(sticker.id);
        const placedSticker: PlacedSticker = {
          id: nextStickerId.current,
          optionId: `remote-${sticker.id}`,
          emoji: sticker.emoji,
          target: "child",
          x: sticker.x,
          y: sticker.y,
          anchor: "free",
        };
        nextStickerId.current += 1;
        onChangeRef.current([...stickersRef.current, placedSticker]);
      } catch {
        // 다른 버전의 클라이언트가 보낸 패킷은 무시합니다.
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [room]);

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
      optionId: selectedOption.id,
      emoji: selectedOption.emoji,
      target,
      x: position.x,
      y: position.y,
      anchor: selectedOption.anchor,
    };

    nextStickerId.current += 1;
    onChange([...stickers, sticker]);
    setSelectedStickerId(sticker.id);
    void room.localParticipant.publishData(
      new TextEncoder().encode(
        JSON.stringify({
          type: "sticker",
          sticker: {
            id: `parent-${sticker.id}`,
            emoji: sticker.emoji,
            x: sticker.x,
            y: sticker.y,
          },
        }),
      ),
      { reliable: true, topic: "callmebaby-tools" },
    );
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
          profileImage={childProfileImage}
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
              aria-pressed={selectedOption.id === option.id}
              className={selectedOption.id === option.id ? "is-selected" : ""}
              data-sticker-option={option.id}
              key={option.id}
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
  profileImage?: string | null;
  onPlace: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPlaceAtCenter: () => void;
  target: StickerTarget;
};

function StickerVideoTile({
  cameraOn = true,
  children,
  label,
  microphoneOn,
  profileImage = null,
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
      {target === "parent" ? (
        cameraOn ? (
          <LocalVideo label={label} profileImage={profileImage} />
        ) : (
          <CameraOffPlaceholder label={label} />
        )
      ) : (
        <RemoteVideo label={label} profileImage={profileImage} />
      )}
      <span className="call-video-name">{label}</span>
      <MediaStatusBadge enabled={microphoneOn} kind="microphone" label={`${label} 마이크`} />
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
              transform: "translate(-50%, -50%)",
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

          </div>
        );
      })}
    </>
  );
}
