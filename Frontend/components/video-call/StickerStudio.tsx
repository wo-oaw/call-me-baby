import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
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
import {
  calculateFaceFilterLayout,
  isFaceFilterOptionId,
  smoothTrackedFace,
} from "./faceStickerFilters";

export type StickerTarget = "child" | "parent";
export type FaceAnchor = "forehead" | "eyes" | "nose" | "cheek";
export type StickerAnchor = FaceAnchor | "free";

export type PlacedSticker = {
  id: string;
  optionId: string;
  emoji: string;
  target: StickerTarget;
  x: number;
  y: number;
  anchor: StickerAnchor;
  offsetX: number;
  offsetY: number;
  size: number;
};

export const STICKER_DATA_TOPIC = "callmebaby-tools";

export type StickerSyncMessage =
  | {
      type: "sticker";
      sticker: PlacedSticker;
      committed?: boolean;
    }
  | { type: "sticker-delete"; stickerId: string }
  | { type: "sticker-state-request"; participant: StickerTarget }
  | {
      type: "sticker-state";
      participant: StickerTarget;
      stickers: PlacedSticker[];
    };

type StickerOption = {
  id: string;
  emoji: string;
  label: string;
  anchor: StickerAnchor;
};

const STICKER_OPTIONS: StickerOption[] = [
  { id: "star", emoji: "⭐", label: "별", anchor: "free" },
  { id: "heart", emoji: "❤️", label: "하트", anchor: "free" },
  { id: "pig-nose", emoji: "🐽", label: "돼지 코", anchor: "nose" },
  { id: "crown", emoji: "👑", label: "왕관", anchor: "free" },
  { id: "glasses", emoji: "👓", label: "안경", anchor: "eyes" },
  { id: "ribbon", emoji: "🎀", label: "리본", anchor: "free" },
  { id: "smile", emoji: "😊", label: "미소", anchor: "free" },
  { id: "butterfly", emoji: "🦋", label: "나비", anchor: "free" },
  { id: "candy", emoji: "🍬", label: "사탕", anchor: "free" },
  { id: "angel", emoji: "😇", label: "천사", anchor: "free" },
  { id: "heart-eyes", emoji: "😍", label: "하트 눈", anchor: "free" },
  { id: "sunglasses", emoji: "🕶️", label: "선글라스", anchor: "free" },
  { id: "flower", emoji: "🌸", label: "꽃", anchor: "free" },
  { id: "rainbow", emoji: "🌈", label: "무지개", anchor: "free" },
  { id: "cloud", emoji: "☁️", label: "구름", anchor: "free" },
  { id: "moon", emoji: "🌙", label: "달", anchor: "free" },
  { id: "sun", emoji: "☀️", label: "해", anchor: "free" },
  { id: "cat", emoji: "🐱", label: "고양이 귀", anchor: "free" },
  { id: "dog", emoji: "🐶", label: "강아지 귀", anchor: "free" },
  { id: "bunny-ears", emoji: "🐰", label: "토끼 귀", anchor: "free" },
  { id: "mustache", emoji: "🥸", label: "콧수염", anchor: "free" },
  { id: "blush", emoji: "☺️", label: "볼터치", anchor: "free" },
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
  parentProfileImage?: string | null;
  parentName?: string;
  remoteMicrophoneOn?: boolean;
  stickers: PlacedSticker[];
  viewerRole?: CallRole;
  onBroadcast: (message: StickerSyncMessage, reliable?: boolean) => void;
  onChange: (stickers: PlacedSticker[]) => void;
};

const FACE_ANCHOR_POSITIONS: Record<FaceAnchor, { x: number; y: number }> = {
  forehead: { x: 50, y: 19 },
  eyes: { x: 50, y: 39 },
  nose: { x: 50, y: 52 },
  cheek: { x: 66, y: 55 },
};

const STICKER_SYNC_INTERVAL_MS = 32;
let activeStickerInteractionCount = 0;

function beginStickerInteraction() {
  activeStickerInteractionCount += 1;
}

function endStickerInteraction() {
  activeStickerInteractionCount = Math.max(
    0,
    activeStickerInteractionCount - 1,
  );
}

export function normalizePlacedSticker(
  value: unknown,
  fallbackTarget: StickerTarget,
): PlacedSticker | null {
  if (!value || typeof value !== "object") return null;

  const sticker = value as Partial<PlacedSticker>;
  if (
    typeof sticker.id !== "string" ||
    typeof sticker.emoji !== "string" ||
    typeof sticker.x !== "number" ||
    typeof sticker.y !== "number"
  ) {
    return null;
  }

  const isFaceFilter = isFaceFilterOptionId(sticker.optionId ?? "");
  const anchor: StickerAnchor = isFaceFilter
    ? sticker.optionId === "glasses"
      ? "eyes"
      : "nose"
    : "free";

  return {
    id: sticker.id,
    optionId: sticker.optionId ?? `remote-${sticker.id}`,
    emoji: sticker.emoji,
    target:
      sticker.target === "child" || sticker.target === "parent"
        ? sticker.target
        : fallbackTarget,
    x: sticker.x,
    y: sticker.y,
    anchor,
    offsetX: typeof sticker.offsetX === "number" ? sticker.offsetX : 0,
    offsetY: typeof sticker.offsetY === "number" ? sticker.offsetY : 0,
    size: Math.min(2.2, Math.max(0.5, sticker.size ?? 1)),
  };
}

export function StickerStudio({
  cameraOn,
  childName,
  childProfileImage = null,
  conversationPet,
  conversationPetOpen = true,
  microphoneOn,
  parentProfileImage = null,
  parentName = "부모님",
  remoteMicrophoneOn = true,
  stickers,
  viewerRole = "PARENT",
  onBroadcast,
  onChange,
}: StickerStudioProps) {
  const stickersRef = useRef(stickers);
  const onBroadcastRef = useRef(onBroadcast);
  const pendingStickerBroadcastsRef = useRef(
    new Map<string, PlacedSticker>(),
  );
  const stickerBroadcastTimerRef = useRef<number | null>(null);
  const [selectedOption, setSelectedOption] = useState<StickerOption>(STICKER_OPTIONS[0]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    null,
  );
  const [hintVisible, setHintVisible] = useState(true);
  const hasPlacedSticker = stickers.length > 0;
  const localTarget: StickerTarget = viewerRole === "PARENT" ? "parent" : "child";
  const remoteTarget: StickerTarget = localTarget === "parent" ? "child" : "parent";
  const remoteName =
    remoteTarget === "child" ? childName : parentName.trim() || "부모님";
  const localProfileImage =
    localTarget === "child" ? childProfileImage : parentProfileImage;
  const remoteProfileImage =
    remoteTarget === "child" ? childProfileImage : parentProfileImage;
  onBroadcastRef.current = onBroadcast;

  useEffect(() => {
    stickersRef.current = stickers;
    setSelectedStickerId((current) =>
      current && !stickers.some((sticker) => sticker.id === current)
        ? null
        : current,
    );
  }, [stickers]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setHintVisible(false), 3000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(
    () => () => {
      if (stickerBroadcastTimerRef.current !== null) {
        window.clearTimeout(stickerBroadcastTimerRef.current);
      }
      pendingStickerBroadcastsRef.current.clear();
    },
    [],
  );

  const flushPendingStickerBroadcasts = () => {
    stickerBroadcastTimerRef.current = null;
    const pending = [...pendingStickerBroadcastsRef.current.values()];
    pendingStickerBroadcastsRef.current.clear();
    pending.forEach((sticker) => {
      onBroadcastRef.current(
        { type: "sticker", sticker, committed: false },
        false,
      );
    });
  };

  const queueStickerBroadcast = (sticker: PlacedSticker) => {
    pendingStickerBroadcastsRef.current.set(sticker.id, sticker);
    if (stickerBroadcastTimerRef.current !== null) return;

    stickerBroadcastTimerRef.current = window.setTimeout(
      flushPendingStickerBroadcasts,
      STICKER_SYNC_INTERVAL_MS,
    );
  };

  const addSticker = (
    target: StickerTarget,
    pointerPosition: { x: number; y: number } = { x: 50, y: 50 },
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

    const next = [...stickersRef.current, sticker];
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    onBroadcast({ type: "sticker", sticker, committed: true });
  };

  const placeSticker = (
    target: StickerTarget,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if ((event.target as HTMLElement).closest("[data-placed-sticker]")) return;

    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    addSticker(target, {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  };

  const updateSticker = (
    id: string,
    patch: Partial<PlacedSticker>,
    committed = false,
  ) => {
    let updated: PlacedSticker | null = null;
    const next = stickersRef.current.map((sticker) => {
      if (sticker.id !== id) return sticker;
      updated = { ...sticker, ...patch };
      return updated;
    });
    stickersRef.current = next;
    onChange(next);
    if (!updated) return;

    if (committed) {
      pendingStickerBroadcastsRef.current.delete(id);
      onBroadcast({ type: "sticker", sticker: updated, committed: true }, true);
    } else {
      queueStickerBroadcast(updated);
    }
  };

  const commitSticker = (id: string) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const sticker = stickersRef.current.find((current) => current.id === id);
    if (sticker) {
      onBroadcast({ type: "sticker", sticker, committed: true });
    }
  };

  const deleteSticker = (id: string) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const next = stickersRef.current.filter((sticker) => sticker.id !== id);
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    onBroadcast({ type: "sticker-delete", stickerId: id });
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
          onPlaceAtCenter={() => addSticker(remoteTarget)}
          target={remoteTarget}
        >
          <StickerLayer
            interactive
            selectedId={selectedStickerId}
            stickers={stickers.filter((sticker) => sticker.target === remoteTarget)}
            onDelete={deleteSticker}
            onCommit={commitSticker}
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
          onPlaceAtCenter={() => addSticker(localTarget)}
          target={localTarget}
        >
          <StickerLayer
            interactive
            selectedId={selectedStickerId}
            stickers={stickers.filter((sticker) => sticker.target === localTarget)}
            onDelete={deleteSticker}
            onCommit={commitSticker}
            onSelect={setSelectedStickerId}
            onUpdate={updateSticker}
          />
        </StickerVideoTile>
      </div>

      <div className="call-sticker-palette-panel">
        <div aria-label="스티커 팔레트" className="call-sticker-palette" role="toolbar">
          {STICKER_OPTIONS.map((option) => (
            <button
              aria-label={option.label}
              aria-pressed={selectedOption.id === option.id}
              className={selectedOption.id === option.id ? "is-selected" : ""}
              data-sticker-option={option.id}
              key={option.id}
              onClick={() => setSelectedOption(option)}
              title={
                isFaceFilterOptionId(option.id)
                  ? `${option.label} · 얼굴 포인트 추적`
                  : option.label
              }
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
          <CameraOffPlaceholder label={label} profileImage={profileImage} />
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
  onCommit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onSelect?: (id: string) => void;
  onUpdate?: (
    id: string,
    patch: Partial<PlacedSticker>,
    committed?: boolean,
  ) => void;
};

function updateFaceFilterNodes(
  nodes: Map<string, HTMLDivElement>,
  stickers: PlacedSticker[],
  face: TrackedFace | null,
  container: HTMLElement,
  interactive: boolean,
) {
  stickers.forEach((sticker) => {
    if (!isFaceFilterOptionId(sticker.optionId)) return;

    const node = nodes.get(sticker.id);
    if (!node) return;
    const layout = face
      ? calculateFaceFilterLayout(sticker, face, container)
      : null;

    if (!layout) {
      node.style.visibility = "hidden";
      node.style.pointerEvents = "none";
      node.setAttribute("aria-hidden", "true");
      node.tabIndex = -1;
      return;
    }

    node.style.left = `${layout.x}%`;
    node.style.top = `${layout.y}%`;
    node.style.width = `${layout.size}px`;
    const emoji = node.querySelector<HTMLElement>(".call-placed-sticker-emoji");
    if (emoji) emoji.style.fontSize = `${layout.size}px`;
    node.style.setProperty("--sticker-scale", "1");
    node.style.setProperty("--sticker-rotation", `${layout.rotation}deg`);
    node.style.visibility = "visible";
    node.style.pointerEvents = interactive ? "auto" : "none";
    node.setAttribute("aria-hidden", "false");
    node.tabIndex = interactive ? 0 : -1;
  });
}

export function StickerLayer({
  interactive = false,
  selectedId = null,
  stickers,
  onCommit,
  onDelete,
  onSelect,
  onUpdate,
}: StickerLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const layerStickersRef = useRef(stickers);
  const onUpdateRef = useRef(onUpdate);
  const trackedFaceRef = useRef<TrackedFace | null>(null);
  const stickerNodesRef = useRef(new Map<string, HTMLDivElement>());
  const [interactingStickerId, setInteractingStickerId] = useState<
    string | null
  >(null);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    initialOffsetX: number;
    initialOffsetY: number;
    width: number;
    height: number;
  } | null>(null);
  const resizeRef = useRef<{
    id: string;
    pointerId: number;
    initialSize: number;
    startX: number;
    startY: number;
  } | null>(null);
  const pendingInteractionUpdateRef = useRef<{
    id: string;
    patch: Partial<PlacedSticker>;
  } | null>(null);
  const interactionFrameRef = useRef<number | null>(null);
  layerStickersRef.current = stickers;
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    updateFaceFilterNodes(
      stickerNodesRef.current,
      stickers,
      trackedFaceRef.current,
      layer,
      interactive,
    );
  }, [interactive, stickers]);

  useEffect(() => {
    let active = true;
    let animationFrame = 0;
    let lastRun = 0;
    let lastVideoTime = -1;
    let consecutiveMisses = 0;
    const inferenceInterval = window.matchMedia("(pointer: coarse)").matches
      ? 125
      : 90;

    const trackFace = async (now: number) => {
      if (!active) return;

      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video");
      const hasFaceFilters = layerStickersRef.current.some((sticker) =>
        isFaceFilterOptionId(sticker.optionId),
      );

      if (
        layer &&
        (!hasFaceFilters ||
          !videoTile ||
          !video ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          document.visibilityState !== "visible")
      ) {
        consecutiveMisses = 0;
        if (trackedFaceRef.current) {
          trackedFaceRef.current = null;
          updateFaceFilterNodes(
            stickerNodesRef.current,
            layerStickersRef.current,
            null,
            layer,
            interactive,
          );
        }
      }

      if (
        layer &&
        videoTile &&
        video &&
        document.visibilityState === "visible" &&
        hasFaceFilters &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current &&
        now - lastRun >= inferenceInterval &&
        video.currentTime !== lastVideoTime
      ) {
        lastRun = now;
        lastVideoTime = video.currentTime;
        try {
          const face = await detectTrackedFace(video, videoTile);
          if (
            active &&
            activeStickerInteractionCount === 0 &&
            !dragRef.current &&
            !resizeRef.current
          ) {
            if (face) {
              consecutiveMisses = 0;
              trackedFaceRef.current = smoothTrackedFace(
                trackedFaceRef.current,
                face,
                0.38,
              );
              updateFaceFilterNodes(
                stickerNodesRef.current,
                layerStickersRef.current,
                trackedFaceRef.current,
                layer,
                interactive,
              );
            } else {
              consecutiveMisses += 1;
              if (consecutiveMisses >= 3) {
                trackedFaceRef.current = null;
                updateFaceFilterNodes(
                  stickerNodesRef.current,
                  layerStickersRef.current,
                  null,
                  layer,
                  interactive,
                );
              }
            }
          }
        } catch {
          if (
            active &&
            activeStickerInteractionCount === 0 &&
            !dragRef.current &&
            !resizeRef.current
          ) {
            consecutiveMisses += 1;
            if (consecutiveMisses >= 3) {
              trackedFaceRef.current = null;
              updateFaceFilterNodes(
                stickerNodesRef.current,
                layerStickersRef.current,
                null,
                layer,
                interactive,
              );
            }
          }
        }
      }

      if (active) animationFrame = window.requestAnimationFrame(trackFace);
    };

    animationFrame = window.requestAnimationFrame(trackFace);
    return () => {
      active = false;
      window.cancelAnimationFrame(animationFrame);
      trackedFaceRef.current = null;
    };
  }, [interactive]);

  useEffect(
    () => () => {
      if (interactionFrameRef.current !== null) {
        window.cancelAnimationFrame(interactionFrameRef.current);
      }
      pendingInteractionUpdateRef.current = null;
      if (dragRef.current) {
        dragRef.current = null;
        endStickerInteraction();
      }
      if (resizeRef.current) {
        resizeRef.current = null;
        endStickerInteraction();
      }
    },
    [],
  );

  const flushInteractionUpdate = () => {
    if (interactionFrameRef.current !== null) {
      window.cancelAnimationFrame(interactionFrameRef.current);
      interactionFrameRef.current = null;
    }
    const pending = pendingInteractionUpdateRef.current;
    pendingInteractionUpdateRef.current = null;
    if (pending) {
      onUpdateRef.current?.(pending.id, pending.patch);
    }
  };

  const queueInteractionUpdate = (
    id: string,
    patch: Partial<PlacedSticker>,
  ) => {
    const pending = pendingInteractionUpdateRef.current;
    pendingInteractionUpdateRef.current = {
      id,
      patch:
        pending?.id === id
          ? { ...pending.patch, ...patch }
          : patch,
    };
    if (interactionFrameRef.current !== null) return;

    interactionFrameRef.current = window.requestAnimationFrame(() => {
      interactionFrameRef.current = null;
      const next = pendingInteractionUpdateRef.current;
      pendingInteractionUpdateRef.current = null;
      if (next) {
        onUpdateRef.current?.(next.id, next.patch);
      }
    });
  };

  const startDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    sticker: PlacedSticker,
  ) => {
    if (!interactive || !onUpdate || dragRef.current || resizeRef.current) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const layer = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!layer) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id: sticker.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      initialOffsetX: sticker.offsetX,
      initialOffsetY: sticker.offsetY,
      width: layer.width,
      height: layer.height,
    };
    beginStickerInteraction();
    setInteractingStickerId(sticker.id);
    onSelect?.(sticker.id);
  };

  const moveSticker = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onUpdate) return;
    event.preventDefault();
    event.stopPropagation();
    const deltaX = ((event.clientX - drag.startX) / drag.width) * 100;
    const deltaY = ((event.clientY - drag.startY) / drag.height) * 100;
    queueInteractionUpdate(drag.id, {
      offsetX: Math.min(36, Math.max(-36, drag.initialOffsetX + deltaX)),
      offsetY: Math.min(36, Math.max(-36, drag.initialOffsetY + deltaY)),
    });
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    dragRef.current = null;
    setInteractingStickerId(null);
    endStickerInteraction();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    flushInteractionUpdate();
    onCommit?.(drag.id);
  };

  const startResize = (
    event: ReactPointerEvent<HTMLButtonElement>,
    sticker: PlacedSticker,
  ) => {
    if (!interactive || !onUpdate || dragRef.current || resizeRef.current) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      id: sticker.id,
      pointerId: event.pointerId,
      initialSize: sticker.size,
      startX: event.clientX,
      startY: event.clientY,
    };
    beginStickerInteraction();
    setInteractingStickerId(sticker.id);
    onSelect?.(sticker.id);
  };

  const resizeSticker = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId || !onUpdate) return;
    event.preventDefault();
    event.stopPropagation();
    const delta =
      (event.clientX - resize.startX + event.clientY - resize.startY) / 180;
    queueInteractionUpdate(resize.id, {
      size: Math.min(2.2, Math.max(0.5, resize.initialSize + delta)),
    });
  };

  const stopResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    event.stopPropagation();
    resizeRef.current = null;
    setInteractingStickerId(null);
    endStickerInteraction();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    flushInteractionUpdate();
    onCommit?.(resize.id);
  };

  return (
    <div className="call-sticker-layer" ref={layerRef}>
      {stickers.map((sticker) => {
        const selected = interactive && sticker.id === selectedId;
        const canDelete = selected && Boolean(onDelete);
        const canResize = selected && Boolean(onUpdate);
        const isFaceFilter = isFaceFilterOptionId(sticker.optionId);
        const x = sticker.x + sticker.offsetX;
        const y = sticker.y + sticker.offsetY;
        return (
          <div
            aria-label={`${sticker.emoji} 스티커${selected ? ", 선택됨" : ""}`}
            aria-pressed={selected}
            className={`call-placed-sticker${selected ? " is-selected" : ""}${interactingStickerId === sticker.id ? " is-interacting" : ""}`}
            data-face-anchor={sticker.anchor}
            data-face-filter={isFaceFilter ? sticker.optionId : undefined}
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
            onLostPointerCapture={stopDrag}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            ref={(node) => {
              if (node) stickerNodesRef.current.set(sticker.id, node);
              else stickerNodesRef.current.delete(sticker.id);
            }}
            style={{
              "--sticker-scale": isFaceFilter ? 1 : sticker.size,
              "--sticker-rotation": "0deg",
              left: `${x}%`,
              pointerEvents: interactive ? undefined : "none",
              top: `${y}%`,
              visibility: isFaceFilter ? "hidden" : undefined,
            } as CSSProperties}
            role={interactive ? "button" : undefined}
            tabIndex={interactive ? (isFaceFilter ? -1 : 0) : undefined}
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
                  onUpdate?.(
                    sticker.id,
                    {
                      size: Math.min(
                        2.2,
                        Math.max(0.5, sticker.size + (grows ? 0.1 : -0.1)),
                      ),
                    },
                    true,
                  );
                }}
                onPointerCancel={stopResize}
                onPointerDown={(event) => startResize(event, sticker)}
                onLostPointerCapture={stopResize}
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
