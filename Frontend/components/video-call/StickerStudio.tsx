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
import { detectTrackedHands, type TrackedHand } from "./handLandmarker";
import {
  AnimalPawVisual,
  getFaceStickerScale,
  isAnimalFilter,
  isFaceStickerEffect,
  playStickerEffectSound,
  StickerEffectVisual,
  StickerPalettePreview,
} from "./StickerEffectVisual";

export type StickerTarget = "child" | "parent";
export type FaceAnchor =
  | "center"
  | "forehead"
  | "eyes"
  | "nose"
  | "mouth"
  | "brows"
  | "cheek";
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
  name: string;
  anchor: StickerAnchor;
};

const STICKER_OPTIONS: StickerOption[] = [
  { id: "animal-pig", emoji: "🐷", label: "돼지로 변신", name: "돼지", anchor: "center" },
  { id: "animal-rabbit", emoji: "🐰", label: "토끼로 변신", name: "토끼", anchor: "center" },
  { id: "animal-cat", emoji: "🐱", label: "고양이로 변신", name: "고양이", anchor: "center" },
  { id: "animal-lion", emoji: "🦁", label: "사자로 변신", name: "사자", anchor: "center" },
  { id: "animal-duck", emoji: "🦆", label: "오리로 변신", name: "오리", anchor: "mouth" },
  { id: "animal-chicken", emoji: "🐔", label: "닭으로 변신", name: "닭", anchor: "center" },
  { id: "animal-chick", emoji: "🐤", label: "병아리로 변신", name: "병아리", anchor: "center" },
  { id: "animal-donkey", emoji: "🫏", label: "당나귀로 변신", name: "당나귀", anchor: "center" },
  { id: "animal-dog", emoji: "🐶", label: "강아지로 변신", name: "강아지", anchor: "center" },
  { id: "animal-frog", emoji: "🐸", label: "개구리로 변신", name: "개구리", anchor: "center" },
  { id: "animal-bear", emoji: "🐻", label: "곰으로 변신", name: "곰", anchor: "center" },
  { id: "animal-fox", emoji: "🦊", label: "여우로 변신", name: "여우", anchor: "center" },
  { id: "animal-panda", emoji: "🐼", label: "판다로 변신", name: "판다", anchor: "center" },
  { id: "animal-tiger", emoji: "🐯", label: "호랑이로 변신", name: "호랑이", anchor: "center" },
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
  center: { x: 50, y: 50 },
  forehead: { x: 50, y: 19 },
  eyes: { x: 50, y: 39 },
  nose: { x: 50, y: 52 },
  mouth: { x: 50, y: 65 },
  brows: { x: 50, y: 31 },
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

function isTrackedAnchor(value: unknown): value is FaceAnchor {
  return (
    value === "center" ||
    value === "forehead" ||
    value === "eyes" ||
    value === "nose" ||
    value === "mouth" ||
    value === "brows" ||
    value === "cheek"
  );
}

export function normalizePlacedSticker(
  value: unknown,
  fallbackTarget: StickerTarget,
): PlacedSticker | null {
  if (!value || typeof value !== "object") return null;

  const sticker = value as Partial<Omit<PlacedSticker, "anchor">> & {
    anchor?: FaceAnchor | "free";
  };
  if (
    typeof sticker.id !== "string" ||
    typeof sticker.emoji !== "string" ||
    typeof sticker.x !== "number" ||
    typeof sticker.y !== "number"
  ) {
    return null;
  }

  const optionAnchor = STICKER_OPTIONS.find(
    (option) => option.id === sticker.optionId,
  )?.anchor;
  const anchor: StickerAnchor =
    sticker.anchor === "free"
      ? "free"
      : isTrackedAnchor(sticker.anchor)
        ? sticker.anchor
        : optionAnchor === "free" || isTrackedAnchor(optionAnchor)
          ? optionAnchor
          : "free";
  if (anchor === "free") {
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
  const fallbackAnchor = FACE_ANCHOR_POSITIONS[anchor];

  return {
    id: sticker.id,
    optionId: sticker.optionId ?? `remote-${sticker.id}`,
    emoji: sticker.emoji,
    target:
      sticker.target === "child" || sticker.target === "parent"
        ? sticker.target
        : fallbackTarget,
    x: sticker.anchor === "free" ? fallbackAnchor.x : sticker.x,
    y: sticker.anchor === "free" ? fallbackAnchor.y : sticker.y,
    anchor,
    offsetX:
      sticker.anchor === "free"
        ? sticker.x - fallbackAnchor.x + (sticker.offsetX ?? 0)
        : typeof sticker.offsetX === "number"
        ? sticker.offsetX
        : 0,
    offsetY:
      sticker.anchor === "free"
        ? sticker.y - fallbackAnchor.y + (sticker.offsetY ?? 0)
        : typeof sticker.offsetY === "number"
        ? sticker.offsetY
        : 0,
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
  const [selectedOption, setSelectedOption] = useState<StickerOption | null>(null);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    null,
  );
  const [hintVisible, setHintVisible] = useState(true);
  const hasPlacedSticker = stickers.length > 0;
  const activeAnimalSoundKey = [...new Set(
    stickers.filter((sticker) => isAnimalFilter(sticker.optionId)).map((sticker) => sticker.optionId),
  )].sort().join("|");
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

  useEffect(() => {
    const activeAnimalIds = activeAnimalSoundKey.split("|").filter(Boolean);
    if (activeAnimalIds.length === 0) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        activeAnimalIds.forEach((optionId, index) => {
          window.setTimeout(() => void playStickerEffectSound(optionId), index * 420);
        });
      }
    }, 6500);
    return () => window.clearInterval(interval);
  }, [activeAnimalSoundKey]);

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
    if (!selectedOption) return;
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

    const replacedAnimalFilters = stickersRef.current.filter(
      (current) => current.target === target && isAnimalFilter(current.optionId),
    );
    const next = [
      ...stickersRef.current.filter(
        (current) =>
          current.target !== target || !isAnimalFilter(current.optionId),
      ),
      sticker,
    ];
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    replacedAnimalFilters.forEach((current) => {
      pendingStickerBroadcastsRef.current.delete(current.id);
      onBroadcast({ type: "sticker-delete", stickerId: current.id });
    });
    onBroadcast({ type: "sticker", sticker, committed: true });
    void playStickerEffectSound(sticker.optionId);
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

  const toggleAnimalOption = (option: StickerOption) => {
    if (selectedOption?.id !== option.id) {
      setSelectedOption(option);
      return;
    }

    const matchingFilters = stickersRef.current.filter(
      (sticker) => sticker.optionId === option.id,
    );
    if (matchingFilters.length > 0) {
      const matchingIds = new Set(matchingFilters.map((sticker) => sticker.id));
      const next = stickersRef.current.filter(
        (sticker) => !matchingIds.has(sticker.id),
      );
      stickersRef.current = next;
      onChange(next);
      matchingFilters.forEach((sticker) => {
        pendingStickerBroadcastsRef.current.delete(sticker.id);
        onBroadcast({ type: "sticker-delete", stickerId: sticker.id });
      });
    }
    setSelectedOption(null);
    setSelectedStickerId(null);
  };

  return (
    <div className={`call-sticker-layout${conversationPetOpen ? " is-pet-open" : " is-pet-closed"}`}>
      <div
        aria-hidden={!hintVisible || hasPlacedSticker}
        className={`call-sticker-hint${!hintVisible || hasPlacedSticker ? " is-hidden" : ""}`}
      >
        <span aria-hidden="true">✨</span>
        동물을 고른 뒤 변신할 화면을 눌러주세요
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
            interactive={false}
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
            interactive={false}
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
        <div aria-label="동물 변신 필터" className="call-sticker-palette is-animal-filters" role="toolbar">
          {STICKER_OPTIONS.map((option) => (
            <button
              aria-label={option.label}
              aria-pressed={selectedOption?.id === option.id}
              className={selectedOption?.id === option.id ? "is-selected" : ""}
              data-sticker-option={option.id}
              key={option.id}
              onClick={() => toggleAnimalOption(option)}
              title={`${option.label} · 다시 누르면 해제`}
              type="button"
            >
              <StickerPalettePreview emoji={option.emoji} optionId={option.id} />
              <span className="call-animal-filter-name">{option.name}</span>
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
      aria-label={`${label} 화면에 동물 필터 적용하기. 엔터 또는 스페이스를 누르면 선택한 동물로 변신합니다.`}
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
        aria-label={`${label} 동물 얼굴 필터 오버레이`}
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

function smoothTrackedFace(
  previous: TrackedFace | null,
  next: TrackedFace,
  alpha: number,
): TrackedFace {
  if (!previous) return next;
  const movement = Math.hypot(
    next.center.x - previous.center.x,
    next.center.y - previous.center.y,
  );
  const positionAlpha = Math.min(0.84, Math.max(0.38, 0.38 + movement * 0.1));
  const smoothPoint = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    pointAlpha = alpha,
  ) => ({
    x: from.x + (to.x - from.x) * pointAlpha,
    y: from.y + (to.y - from.y) * pointAlpha,
  });
  return {
    browScale:
      previous.browScale + (next.browScale - previous.browScale) * 0.52,
    brows: smoothPoint(previous.brows, next.brows, 0.54),
    center: smoothPoint(previous.center, next.center, positionAlpha),
    cheek: smoothPoint(previous.cheek, next.cheek),
    eyes: smoothPoint(previous.eyes, next.eyes),
    faceHeight:
      previous.faceHeight + (next.faceHeight - previous.faceHeight) * 0.42,
    faceWidth:
      previous.faceWidth + (next.faceWidth - previous.faceWidth) * 0.42,
    forehead: smoothPoint(previous.forehead, next.forehead),
    leftEye: smoothPoint(previous.leftEye, next.leftEye),
    lowerLip: smoothPoint(previous.lowerLip, next.lowerLip, Math.max(0.7, positionAlpha)),
    mouth: smoothPoint(previous.mouth, next.mouth, 0.64),
    mouthOpen:
      previous.mouthOpen + (next.mouthOpen - previous.mouthOpen) * 0.76,
    mouthPucker:
      previous.mouthPucker + (next.mouthPucker - previous.mouthPucker) * 0.62,
    mouthRotation:
      previous.mouthRotation +
      (next.mouthRotation - previous.mouthRotation) * 0.62,
    mouthScale:
      previous.mouthScale + (next.mouthScale - previous.mouthScale) * 0.58,
    mouthShift:
      previous.mouthShift + (next.mouthShift - previous.mouthShift) * 0.56,
    mouthYawScale:
      previous.mouthYawScale + (next.mouthYawScale - previous.mouthYawScale) * 0.5,
    nose: smoothPoint(previous.nose, next.nose),
    rightEye: smoothPoint(previous.rightEye, next.rightEye),
    rotation: previous.rotation + (next.rotation - previous.rotation) * alpha,
    scale: previous.scale + (next.scale - previous.scale) * alpha,
    upperLip: smoothPoint(previous.upperLip, next.upperLip, Math.max(0.7, positionAlpha)),
  };
}

function smoothTrackedHands(previous: TrackedHand[], next: TrackedHand[]) {
  return next.map((hand) => {
    const prior = previous.find((candidate) => candidate.id === hand.id);
    if (!prior) return hand;
    const movement = Math.hypot(hand.x - prior.x, hand.y - prior.y);
    const alpha = Math.min(0.86, Math.max(0.42, 0.42 + movement * 0.11));
    return {
      ...hand,
      rotation: prior.rotation + (hand.rotation - prior.rotation) * 0.56,
      scale: prior.scale + (hand.scale - prior.scale) * 0.48,
      x: prior.x + (hand.x - prior.x) * alpha,
      y: prior.y + (hand.y - prior.y) * alpha,
    };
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
  const [trackedFace, setTrackedFace] = useState<TrackedFace | null>(null);
  const trackedFaceRef = useRef<TrackedFace | null>(null);
  const [trackedHands, setTrackedHands] = useState<TrackedHand[]>([]);
  const trackedHandsRef = useRef<TrackedHand[]>([]);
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
    let active = true;
    let animationFrame = 0;
    let lastRun = 0;
    let lastVideoTime = -1;
    let consecutiveMisses = 0;
    let consecutiveHandMisses = 0;
    const inferenceInterval = window.matchMedia("(pointer: coarse)").matches
      ? 125
      : 90;

    const trackFace = async (now: number) => {
      if (!active) return;

      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video");
      const hasFaceEffects = layerStickersRef.current.some((sticker) =>
        isFaceStickerEffect(sticker.optionId),
      );
      if (
        trackedFaceRef.current &&
        (!hasFaceEffects ||
          !video ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          document.visibilityState !== "visible")
      ) {
        trackedFaceRef.current = null;
        setTrackedFace(null);
        consecutiveMisses = 0;
      }
      if (
        trackedHandsRef.current.length > 0 &&
        (!hasFaceEffects || !video || document.visibilityState !== "visible")
      ) {
        trackedHandsRef.current = [];
        setTrackedHands([]);
        consecutiveHandMisses = 0;
      }
      if (
        layer &&
        videoTile &&
        video &&
        document.visibilityState === "visible" &&
        hasFaceEffects &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current &&
        now - lastRun >= inferenceInterval &&
        video.currentTime !== lastVideoTime
      ) {
        lastRun = now;
        lastVideoTime = video.currentTime;
        try {
          const [faceResult, handsResult] = await Promise.allSettled([
            detectTrackedFace(video, videoTile),
            detectTrackedHands(video, videoTile),
          ]);
          const face = faceResult.status === "fulfilled" ? faceResult.value : null;
          const hands = handsResult.status === "fulfilled" ? handsResult.value : [];
          if (
            active &&
            activeStickerInteractionCount === 0 &&
            !dragRef.current &&
            !resizeRef.current
          ) {
            if (face) {
              consecutiveMisses = 0;
              const smoothedFace = smoothTrackedFace(
                trackedFaceRef.current,
                face,
                0.46,
              );
              trackedFaceRef.current = smoothedFace;
              setTrackedFace(smoothedFace);
            } else {
              consecutiveMisses += 1;
              if (consecutiveMisses >= 3) {
                trackedFaceRef.current = null;
                setTrackedFace(null);
              }
            }
            if (hands.length > 0) {
              consecutiveHandMisses = 0;
              const smoothedHands = smoothTrackedHands(
                trackedHandsRef.current,
                hands,
              );
              trackedHandsRef.current = smoothedHands;
              setTrackedHands(smoothedHands);
            } else {
              consecutiveHandMisses += 1;
              if (consecutiveHandMisses >= 3) {
                trackedHandsRef.current = [];
                setTrackedHands([]);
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
              setTrackedFace(null);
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
      trackedHandsRef.current = [];
    };
  }, []);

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

  const activeAnimalSticker = [...stickers]
    .reverse()
    .find((sticker) => isAnimalFilter(sticker.optionId));

  return (
    <div className="call-sticker-layer" ref={layerRef}>
      {activeAnimalSticker && trackedHands.map((hand) => (
        <div
          className="call-animal-paw-anchor"
          key={hand.id}
          style={{
            "--paw-rotation": `${hand.rotation}deg`,
            "--paw-scale": hand.scale,
            left: `${hand.x}%`,
            top: `${hand.y}%`,
          } as CSSProperties}
        >
          <AnimalPawVisual optionId={activeAnimalSticker.optionId} />
        </div>
      ))}
      {stickers.map((sticker) => {
        const animalFilter = isAnimalFilter(sticker.optionId);
        const selected = interactive && !animalFilter && sticker.id === selectedId;
        const canDelete = selected && Boolean(onDelete) && !animalFilter;
        const canResize = selected && Boolean(onUpdate) && !animalFilter;
        const faceEffect = isFaceStickerEffect(sticker.optionId);
        const faceAnchor =
          faceEffect && sticker.anchor !== "free"
            ? trackedFace?.[sticker.anchor]
            : null;
        const duckFilter = sticker.optionId === "animal-duck";
        const x =
          (faceAnchor?.x ?? sticker.x) +
          sticker.offsetX +
          (duckFilter ? trackedFace?.mouthShift ?? 0 : 0);
        const y = (faceAnchor?.y ?? sticker.y) + sticker.offsetY;
        const faceScale = faceAnchor
          ? (duckFilter
              ? trackedFace?.mouthScale ?? 1
              : trackedFace?.scale ?? 1) *
            getFaceStickerScale(sticker.optionId)
          : 1;
        const rotation = faceAnchor
          ? duckFilter
            ? trackedFace?.mouthRotation ?? 0
            : trackedFace?.rotation ?? 0
          : 0;
        const hidden = faceEffect && !faceAnchor;
        return (
          <div
            aria-label={`${sticker.emoji} 스티커${selected ? ", 선택됨" : ""}`}
            aria-pressed={selected}
            className={`call-placed-sticker has-effect is-${sticker.optionId}${animalFilter ? " is-animal-filter" : ""}${selected ? " is-selected" : ""}${interactingStickerId === sticker.id ? " is-interacting" : ""}`}
            data-face-anchor={sticker.anchor}
            data-sticker-effect={sticker.optionId}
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
            onClick={animalFilter ? undefined : (event) => {
              event.stopPropagation();
              onSelect?.(sticker.id);
            }}
            onPointerCancel={stopDrag}
            onPointerDown={(event) => startDrag(event, sticker)}
            onLostPointerCapture={stopDrag}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            style={{
              "--sticker-scale": sticker.size * faceScale,
              "--sticker-rotation": `${rotation}deg`,
              left: `${x}%`,
              pointerEvents: hidden ? "none" : undefined,
              top: `${y}%`,
              visibility: hidden ? "hidden" : undefined,
            } as CSSProperties}
            role={interactive && !animalFilter ? "button" : undefined}
            tabIndex={interactive && !animalFilter && !hidden ? 0 : -1}
          >
            <StickerEffectVisual
              emoji={sticker.emoji}
              mouthOpen={trackedFace?.mouthOpen}
              mouthPucker={trackedFace?.mouthPucker}
              mouthYawScale={trackedFace?.mouthYawScale}
              optionId={sticker.optionId}
            />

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
