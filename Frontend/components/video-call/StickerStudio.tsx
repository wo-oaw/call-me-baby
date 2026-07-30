import { useRoomContext } from "@livekit/components-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { RoomEvent } from "livekit-client";
import type { CallRole } from "../../api/callRooms";
import {
  CameraOffPlaceholder,
  MediaStatusBadge,
} from "./ParentMediaStatus";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import {
  detectTrackedFace,
  type TrackedFace,
} from "./faceLandmarker";

export type StickerTarget = "child" | "parent";
export type FaceAnchor = "free" | "forehead" | "eyes" | "nose" | "cheek";

export type PlacedSticker = {
  id: string;
  optionId: string;
  emoji: string;
  target: StickerTarget;
  x: number;
  y: number;
  anchor: FaceAnchor;
  offsetX: number;
  offsetY: number;
  size: number;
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
  parentName?: string;
  remoteMicrophoneOn?: boolean;
  stickers: PlacedSticker[];
  viewerRole?: CallRole;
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
  parentName = "부모님",
  remoteMicrophoneOn = true,
  stickers,
  viewerRole = "PARENT",
  onChange,
}: StickerStudioProps) {
  const room = useRoomContext();
  const stickersRef = useRef(stickers);
  const onChangeRef = useRef(onChange);
  const [selectedOption, setSelectedOption] = useState<StickerOption>(STICKER_OPTIONS[0]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    stickers[stickers.length - 1]?.id ?? null,
  );
  const [hintVisible, setHintVisible] = useState(true);
  const hasPlacedSticker = stickers.length > 0;
  const localTarget: StickerTarget = viewerRole === "PARENT" ? "parent" : "child";
  const remoteTarget: StickerTarget = localTarget === "parent" ? "child" : "parent";
  const remoteName =
    remoteTarget === "child" ? childName : parentName.trim() || "부모님";
  const localProfileImage = localTarget === "child" ? childProfileImage : null;
  const remoteProfileImage = remoteTarget === "child" ? childProfileImage : null;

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
          stickerId?: string;
          sticker?: {
            id?: string;
            optionId?: string;
            emoji?: string;
            target?: StickerTarget;
            x?: number;
            y?: number;
            anchor?: FaceAnchor;
            offsetX?: number;
            offsetY?: number;
            size?: number;
          };
        };

        if (message.type === "sticker-delete" && message.stickerId) {
          const next = stickersRef.current.filter(
            (current) => current.id !== message.stickerId,
          );
          stickersRef.current = next;
          onChangeRef.current(next);
          setSelectedStickerId((current) =>
            current === message.stickerId ? null : current,
          );
          return;
        }

        const sticker = message.sticker;
        if (
          message.type !== "sticker" ||
          !sticker?.id ||
          !sticker.emoji ||
          typeof sticker.x !== "number" ||
          typeof sticker.y !== "number"
        ) {
          return;
        }

        const placedSticker: PlacedSticker = {
          id: sticker.id,
          optionId: sticker.optionId ?? `remote-${sticker.id}`,
          emoji: sticker.emoji,
          target:
            sticker.target === "child" || sticker.target === "parent"
              ? sticker.target
              : remoteTarget,
          x: sticker.x,
          y: sticker.y,
          anchor:
            sticker.anchor === "forehead" ||
            sticker.anchor === "eyes" ||
            sticker.anchor === "nose" ||
            sticker.anchor === "cheek"
              ? sticker.anchor
              : "free",
          offsetX: sticker.offsetX ?? 0,
          offsetY: sticker.offsetY ?? 0,
          size: Math.min(2.2, Math.max(0.5, sticker.size ?? 1)),
        };
        const exists = stickersRef.current.some(
          (current) => current.id === placedSticker.id,
        );
        const next = exists
          ? stickersRef.current.map((current) =>
              current.id === placedSticker.id ? placedSticker : current,
            )
          : [...stickersRef.current, placedSticker];
        stickersRef.current = next;
        onChangeRef.current(next);
      } catch {
        // 다른 버전의 클라이언트가 보낸 패킷은 무시합니다.
      }
    };

    room.on(RoomEvent.DataReceived, handleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [remoteTarget, room]);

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
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${localTarget}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      optionId: selectedOption.id,
      emoji: selectedOption.emoji,
      target,
      x: position.x,
      y: position.y,
      anchor: selectedOption.anchor,
      offsetX: 0,
      offsetY: 0,
      size: 1,
    };

    const next = [...stickers, sticker];
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(sticker.id);
    void room.localParticipant.publishData(
      new TextEncoder().encode(
        JSON.stringify({
          type: "sticker",
          sticker,
        }),
      ),
      { reliable: true, topic: "callmebaby-tools" },
    ).catch(() => {
      // 연결 전 프로토타입에서도 로컬 편집 상태는 유지합니다.
    });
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

  const updateSticker = (id: string, patch: Partial<PlacedSticker>) => {
    let updated: PlacedSticker | null = null;
    const next = stickers.map((sticker) => {
      if (sticker.id !== id) return sticker;
      updated = { ...sticker, ...patch };
      return updated;
    });
    stickersRef.current = next;
    onChange(next);
    if (!updated) return;

    void room.localParticipant.publishData(
      new TextEncoder().encode(
        JSON.stringify({ type: "sticker", sticker: updated }),
      ),
      { reliable: false, topic: "callmebaby-tools" },
    ).catch(() => {
      // 연결이 끊긴 순간의 마지막 드래그 프레임은 로컬 상태만 유지합니다.
    });
  };

  const deleteSticker = (id: string) => {
    const next = stickers.filter((sticker) => sticker.id !== id);
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    void room.localParticipant.publishData(
      new TextEncoder().encode(
        JSON.stringify({ type: "sticker-delete", stickerId: id }),
      ),
      { reliable: true, topic: "callmebaby-tools" },
    ).catch(() => {
      // 연결 종료 중 삭제해도 로컬 UI가 다시 살아나지 않도록 무시합니다.
    });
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
          isLocal={false}
          microphoneOn={remoteMicrophoneOn}
          label={remoteName}
          profileImage={remoteProfileImage}
          onPlace={(event) => placeSticker(remoteTarget, event)}
          onPlaceAtCenter={() => addSticker(remoteTarget, { x: 50, y: 50 })}
          target={remoteTarget}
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
          isLocal
          microphoneOn={microphoneOn}
          label="나"
          profileImage={localProfileImage}
          onPlace={(event) => placeSticker(localTarget, event)}
          onPlaceAtCenter={() => addSticker(localTarget, { x: 50, y: 50 })}
          target={localTarget}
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
  isLocal: boolean;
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
  isLocal,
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
      data-livekit-video-slot={isLocal ? "local" : "remote"}
      onKeyDown={placeWithKeyboard}
      onPointerDown={onPlace}
      role="group"
      tabIndex={0}
    >
      {isLocal ? (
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
  selectedId?: string | null;
  stickers: PlacedSticker[];
  onDelete?: (id: string) => void;
  onSelect?: (id: string) => void;
  onUpdate?: (id: string, patch: Partial<PlacedSticker>) => void;
};

export function StickerLayer({
  interactive = false,
  selectedId = null,
  stickers,
  onDelete,
  onSelect,
  onUpdate,
}: StickerLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [trackedFace, setTrackedFace] = useState<TrackedFace | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    initialOffsetX: number;
    initialOffsetY: number;
    anchor: FaceAnchor;
    width: number;
    height: number;
  } | null>(null);
  const resizeRef = useRef<{
    id: string;
    initialSize: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let animationFrame = 0;
    let lastRun = 0;
    let lastVideoTime = -1;

    const trackFace = async (now: number) => {
      if (!active) return;

      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video");
      if (
        layer &&
        videoTile &&
        video &&
        now - lastRun >= 90 &&
        video.currentTime !== lastVideoTime
      ) {
        lastRun = now;
        lastVideoTime = video.currentTime;
        try {
          const face = await detectTrackedFace(video, videoTile);
          if (active) setTrackedFace(face);
        } catch {
          if (active) setTrackedFace(null);
        }
      }

      if (active) animationFrame = window.requestAnimationFrame(trackFace);
    };

    animationFrame = window.requestAnimationFrame(trackFace);
    return () => {
      active = false;
      window.cancelAnimationFrame(animationFrame);
    };
  }, []);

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
      initialOffsetX: sticker.offsetX,
      initialOffsetY: sticker.offsetY,
      anchor: sticker.anchor,
      width: layer.width,
      height: layer.height,
    };
    onSelect?.(sticker.id);
  };

  const moveSticker = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !onUpdate) return;
    event.stopPropagation();
    const deltaX = ((event.clientX - drag.startX) / drag.width) * 100;
    const deltaY = ((event.clientY - drag.startY) / drag.height) * 100;
    onUpdate(
      drag.id,
      drag.anchor === "free"
        ? {
            x: Math.min(94, Math.max(6, drag.initialX + deltaX)),
            y: Math.min(92, Math.max(8, drag.initialY + deltaY)),
          }
        : {
            offsetX: Math.min(36, Math.max(-36, drag.initialOffsetX + deltaX)),
            offsetY: Math.min(36, Math.max(-36, drag.initialOffsetY + deltaY)),
          },
    );
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    sticker: PlacedSticker,
  ) => {
    if (!interactive || !onUpdate) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      id: sticker.id,
      initialSize: sticker.size,
      startX: event.clientX,
      startY: event.clientY,
    };
    onSelect?.(sticker.id);
  };

  const resizeSticker = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || !onUpdate) return;
    event.stopPropagation();
    const delta =
      (event.clientX - resize.startX + event.clientY - resize.startY) / 180;
    onUpdate(resize.id, {
      size: Math.min(2.2, Math.max(0.5, resize.initialSize + delta)),
    });
  };

  const stopResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!resizeRef.current) return;
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizeRef.current = null;
  };

  return (
    <div className="call-sticker-layer" ref={layerRef}>
      {stickers.map((sticker) => {
        const selected = interactive && sticker.id === selectedId;
        const canDelete = selected && Boolean(onDelete);
        const canResize = selected && Boolean(onUpdate);
        const faceAnchor =
          sticker.anchor === "free" ? null : trackedFace?.[sticker.anchor];
        const x = faceAnchor ? faceAnchor.x + sticker.offsetX : sticker.x;
        const y = faceAnchor ? faceAnchor.y + sticker.offsetY : sticker.y;
        const faceScale = faceAnchor ? trackedFace?.scale ?? 1 : 1;
        const rotation = faceAnchor ? trackedFace?.rotation ?? 0 : 0;
        return (
          <div
            aria-label={`${sticker.emoji} 스티커${selected ? ", 선택됨" : ""}`}
            aria-pressed={selected}
            className={`call-placed-sticker${selected ? " is-selected" : ""}`}
            data-face-anchor={sticker.anchor}
            data-placed-sticker={sticker.id}
            key={sticker.id}
            onKeyDown={(event) => {
              if (!interactive) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect?.(sticker.id);
              } else if ((event.key === "Delete" || event.key === "Backspace") && selected) {
                event.preventDefault();
                onDelete?.(sticker.id);
              }
            }}
            onClick={(event) => {
              event.stopPropagation();
              onSelect?.(sticker.id);
            }}
            onPointerCancel={stopDrag}
            onPointerDown={(event) => startDrag(event, sticker)}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            style={{
              "--sticker-scale": sticker.size * faceScale,
              "--sticker-rotation": `${rotation}deg`,
              left: `${x}%`,
              top: `${y}%`,
            } as CSSProperties}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? 0 : undefined}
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

            {canResize && (
              <button
                aria-label="스티커 크기 조절"
                className="call-sticker-handle is-resize"
                onKeyDown={(event) => {
                  const grows =
                    event.key === "ArrowRight" || event.key === "ArrowUp";
                  const shrinks =
                    event.key === "ArrowLeft" || event.key === "ArrowDown";
                  if (!grows && !shrinks) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onUpdate?.(sticker.id, {
                    size: Math.min(
                      2.2,
                      Math.max(0.5, sticker.size + (grows ? 0.1 : -0.1)),
                    ),
                  });
                }}
                onPointerCancel={stopResize}
                onPointerDown={(event) => startResize(event, sticker)}
                onPointerMove={resizeSticker}
                onPointerUp={stopResize}
                title="드래그해서 스티커 크기 조절"
                type="button"
              >
                <span aria-hidden="true">↘</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
