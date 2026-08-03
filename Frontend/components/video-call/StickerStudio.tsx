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
  retainFaceLandmarker,
  type TrackedFace,
} from "./faceLandmarker";
import {
  detectTrackedHands,
  retainHandLandmarker,
  type TrackedHand,
} from "./handLandmarker";
import {
  ANIMAL_FILTER_CONFIGS,
  getAnimalFilterConfig,
} from "./animalFilterConfig";
import {
  BACKGROUND_STICKER_CONFIGS,
  isBackgroundStickerEffect,
} from "./backgroundStickerConfig";
import {
  AnimalPawVisual,
  getFaceStickerScale,
  isAnimalFilter,
  isFaceStickerEffect,
  playStickerEffectSound,
  stopStickerEffectSound,
  StickerEffectVisual,
  StickerPalettePreview,
} from "./StickerEffectVisual";
import {
  createDefaultPigFilterSettings,
  PigFilterDebugPanel,
  PigFilterVisual,
  type PigFilterSettings,
} from "./PigFilterCalibration";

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
  category: "animal" | "background";
  defaultSize?: number;
};

const STICKER_OPTIONS: StickerOption[] = [
  ...ANIMAL_FILTER_CONFIGS.map((filter): StickerOption => ({
    id: filter.id,
    emoji: filter.emoji,
    label: filter.label,
    name: filter.name,
    anchor: filter.anchor,
    category: "animal",
  })),
  ...BACKGROUND_STICKER_CONFIGS.map((effect): StickerOption => ({
    ...effect,
    anchor: "free",
    category: "background",
  })),
];

const MAX_BACKGROUND_EFFECTS_PER_TARGET = 3;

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
  const [filterDebugEnabled, setFilterDebugEnabled] = useState(isFilterDebugEnabled);
  const [pigFilterSettings, setPigFilterSettings] = useState<PigFilterSettings>(
    createDefaultPigFilterSettings,
  );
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
      stopStickerEffectSound();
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

    const matchingStickers = stickersRef.current.filter(
      (current) =>
        current.target === target && current.optionId === selectedOption.id,
    );
    if (matchingStickers.length > 0) {
      const matchingIds = new Set(matchingStickers.map(({ id }) => id));
      const next = stickersRef.current.filter(
        (current) => !matchingIds.has(current.id),
      );
      stickersRef.current = next;
      onChange(next);
      setSelectedStickerId(null);
      matchingStickers.forEach(({ id }) => {
        pendingStickerBroadcastsRef.current.delete(id);
        onBroadcast({ type: "sticker-delete", stickerId: id });
      });
      return;
    }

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
      size: selectedOption.defaultSize ?? 1,
    };

    const replacedAnimalFilters =
      selectedOption.category === "animal"
        ? stickersRef.current.filter(
            (current) =>
              current.target === target && isAnimalFilter(current.optionId),
          )
        : [];
    const backgroundEffects = stickersRef.current.filter(
      (current) =>
        current.target === target && isBackgroundStickerEffect(current.optionId),
    );
    const replacedBackgroundEffects =
      selectedOption.category === "background"
        ? backgroundEffects.slice(
            0,
            Math.max(
              0,
              backgroundEffects.length - MAX_BACKGROUND_EFFECTS_PER_TARGET + 1,
            ),
          )
        : [];
    const replacedIds = new Set([
      ...replacedAnimalFilters.map(({ id }) => id),
      ...replacedBackgroundEffects.map(({ id }) => id),
    ]);
    const next = [
      ...stickersRef.current.filter(
        (current) => !replacedIds.has(current.id),
      ),
      sticker,
    ];
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    [...replacedAnimalFilters, ...replacedBackgroundEffects].forEach((current) => {
      pendingStickerBroadcastsRef.current.delete(current.id);
      onBroadcast({ type: "sticker-delete", stickerId: current.id });
    });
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
        동물로 변신하거나 반짝이는 배경을 꾸며보세요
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
            filterDebugEnabled={filterDebugEnabled}
            interactive={false}
            pigFilterSettings={pigFilterSettings}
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
            filterDebugEnabled={filterDebugEnabled}
            interactive={false}
            pigFilterSettings={pigFilterSettings}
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
        <div aria-label="동물 변신과 배경 꾸미기 스티커" className="call-sticker-palette is-sticker-effects" role="toolbar">
          {STICKER_OPTIONS.map((option, index) => (
            <button
              aria-label={option.label}
              aria-pressed={selectedOption?.id === option.id}
              className={`${selectedOption?.id === option.id ? "is-selected" : ""}${index === ANIMAL_FILTER_CONFIGS.length ? " is-background-start" : ""}`}
              data-sticker-category={option.category}
              data-sticker-option={option.id}
              key={option.id}
              onClick={() => {
                void playStickerEffectSound(option.id);
                setSelectedOption(option);
                setSelectedStickerId(null);
              }}
              title={`${option.name} · ${ANIMAL_FILTER_CONFIGS.find((filter) => filter.id === option.id)?.soundLabel ?? option.label}`}
              type="button"
            >
              <StickerPalettePreview emoji={option.emoji} optionId={option.id} />
            </button>
          ))}
        </div>
      </div>
      <div className="call-mode-pet-overlay">{conversationPet}</div>
      {import.meta.env.DEV && (
        <PigFilterDebugPanel
          debugEnabled={filterDebugEnabled}
          onDebugEnabledChange={setFilterDebugEnabled}
          onSettingsChange={setPigFilterSettings}
          settings={pigFilterSettings}
        />
      )}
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
      aria-label={`${label} 화면에 선택한 스티커 적용하기. 엔터 또는 스페이스를 누르면 선택한 효과가 나타납니다.`}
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
      <MediaStatusBadge
        enabled={microphoneOn}
        isLocal={isLocal}
        kind="microphone"
        label={`${label} 마이크`}
      />
      <div
        aria-label={`${label} 동물 변신과 배경 효과 오버레이`}
        className="call-mediapipe-layer"
        data-mediapipe-overlay={target}
      >
        {children}
      </div>
    </div>
  );
}

type StickerLayerProps = {
  filterDebugEnabled?: boolean;
  interactive?: boolean;
  pigFilterSettings?: PigFilterSettings;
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

const FACE_INFERENCE_INTERVAL_MS = { coarse: 120, fine: 88 } as const;
const HAND_INFERENCE_INTERVAL_MS = { coarse: 160, fine: 112 } as const;
const TRACKING_HOLD_MS = 180;
const TRACKING_CLEAR_MS = 320;

function isFilterDebugEnabled() {
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  return (
    import.meta.env.VITE_FILTER_DEBUG === "true" ||
    new URLSearchParams(window.location.search).get("filterDebug") === "1"
  );
}

function smoothTrackedFace(
  previous: TrackedFace | null,
  next: TrackedFace,
  alpha: number,
): TrackedFace {
  if (!previous) return next;
  const lerpAngle = (from: number, to: number, amount: number) => {
    const delta = ((to - from + 540) % 360) - 180;
    return from + delta * amount;
  };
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
    centerX: previous.centerX + (next.centerX - previous.centerX) * positionAlpha,
    centerY: previous.centerY + (next.centerY - previous.centerY) * positionAlpha,
    cheek: smoothPoint(previous.cheek, next.cheek),
    confidence: next.confidence,
    debugLandmarks: next.debugLandmarks,
    eyes: smoothPoint(previous.eyes, next.eyes),
    faceHeight:
      previous.faceHeight + (next.faceHeight - previous.faceHeight) * 0.42,
    faceWidth:
      previous.faceWidth + (next.faceWidth - previous.faceWidth) * 0.42,
    faceWidthPixels:
      previous.faceWidthPixels +
      (next.faceWidthPixels - previous.faceWidthPixels) * 0.34,
    forehead: smoothPoint(previous.forehead, next.forehead),
    geometry: next.geometry,
    height: previous.height + (next.height - previous.height) * 0.42,
    leftEye: smoothPoint(previous.leftEye, next.leftEye),
    lowerLip: smoothPoint(previous.lowerLip, next.lowerLip, Math.max(0.7, positionAlpha)),
    mouth: smoothPoint(previous.mouth, next.mouth, 0.64),
    mouthOpen:
      previous.mouthOpen + (next.mouthOpen - previous.mouthOpen) * 0.76,
    mouthPucker:
      previous.mouthPucker + (next.mouthPucker - previous.mouthPucker) * 0.62,
    mouthRotation: lerpAngle(previous.mouthRotation, next.mouthRotation, 0.62),
    mouthScale:
      previous.mouthScale + (next.mouthScale - previous.mouthScale) * 0.58,
    mouthShift:
      previous.mouthShift + (next.mouthShift - previous.mouthShift) * 0.56,
    mouthYawScale:
      previous.mouthYawScale + (next.mouthYawScale - previous.mouthYawScale) * 0.5,
    nose: smoothPoint(previous.nose, next.nose),
    pitch: previous.pitch + (next.pitch - previous.pitch) * 0.42,
    rightEye: smoothPoint(previous.rightEye, next.rightEye),
    roll: lerpAngle(previous.roll, next.roll, alpha),
    rotation: lerpAngle(previous.rotation, next.rotation, alpha),
    scale: previous.scale + (next.scale - previous.scale) * alpha,
    upperLip: smoothPoint(previous.upperLip, next.upperLip, Math.max(0.7, positionAlpha)),
    width: previous.width + (next.width - previous.width) * 0.42,
    yaw: previous.yaw + (next.yaw - previous.yaw) * 0.46,
  };
}

function smoothTrackedHands(previous: TrackedHand[], next: TrackedHand[]) {
  const unmatched = new Set(previous);
  const lerpAngle = (from: number, to: number, amount: number) => {
    const delta = ((to - from + 540) % 360) - 180;
    return from + delta * amount;
  };
  return next.map((hand, index) => {
    const candidates = [...unmatched].filter(
      (candidate) => candidate.handedness === hand.handedness,
    );
    const pool = candidates.length > 0 ? candidates : [...unmatched];
    const prior = pool.sort(
      (a, b) =>
        Math.hypot(hand.x - a.x, hand.y - a.y) -
        Math.hypot(hand.x - b.x, hand.y - b.y),
    )[0];
    if (!prior) return { ...hand, id: `${hand.id}-${index}` };
    unmatched.delete(prior);
    const movement = Math.hypot(hand.x - prior.x, hand.y - prior.y);
    const alpha = Math.min(0.86, Math.max(0.42, 0.42 + movement * 0.11));
    return {
      ...hand,
      id: prior.id || `${hand.id}-${index}`,
      rotation: lerpAngle(prior.rotation, hand.rotation, 0.56),
      scale: prior.scale + (hand.scale - prior.scale) * 0.48,
      worldZ: prior.worldZ + (hand.worldZ - prior.worldZ) * 0.4,
      x: prior.x + (hand.x - prior.x) * alpha,
      y: prior.y + (hand.y - prior.y) * alpha,
    };
  });
}

function FilterDebugOverlay({
  face,
  hands,
  inferenceFps,
}: {
  face: TrackedFace | null;
  hands: TrackedHand[];
  inferenceFps: number;
}) {
  const geometry = face?.geometry ?? hands[0]?.geometry;
  return (
    <div aria-hidden="true" className="call-filter-debug">
      {geometry && (
        <div
          className="call-filter-debug-video-bounds"
          style={{
            height: `${(geometry.renderedHeight / Math.max(1, geometry.overlayHeight)) * 100}%`,
            left: `${(geometry.cropOffsetX / Math.max(1, geometry.overlayWidth)) * 100}%`,
            top: `${(geometry.cropOffsetY / Math.max(1, geometry.overlayHeight)) * 100}%`,
            width: `${(geometry.renderedWidth / Math.max(1, geometry.overlayWidth)) * 100}%`,
          }}
        />
      )}
      {face && (
        <>
          <div
            className="call-filter-debug-face-box"
            style={{
              height: `${face.faceHeight}%`,
              left: `${face.center.x}%`,
              top: `${face.center.y}%`,
              transform: `translate(-50%, -50%) rotate(${face.roll}deg)`,
              width: `${face.faceWidth}%`,
            }}
          />
          {face.debugLandmarks?.map((point, index) => (
            <i
              className="call-filter-debug-point is-face"
              key={`face-${index}`}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            />
          ))}
          {[face.center, face.leftEye, face.rightEye].map((point, index) => (
            <i
              className={`call-filter-debug-anchor is-${index}`}
              key={`anchor-${index}`}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            />
          ))}
        </>
      )}
      {hands.flatMap((hand) =>
        (hand.landmarks ?? []).map((point, index) => (
          <i
            className="call-filter-debug-point is-hand"
            key={`${hand.id}-${index}`}
            style={{ left: `${point.x}%`, top: `${point.y}%` }}
          />
        )),
      )}
      {hands.map((hand) => (
        <span
          className="call-filter-debug-hand-label"
          key={`label-${hand.id}`}
          style={{ left: `${hand.x}%`, top: `${hand.y}%` }}
        >
          {hand.handedness} {hand.scale.toFixed(2)}×
        </span>
      ))}
      <output className="call-filter-debug-readout">
        <b>FILTER DEBUG</b>
        <span>inference {inferenceFps} fps</span>
        <span>face {face ? `${face.faceWidth.toFixed(1)}×${face.faceHeight.toFixed(1)}` : "—"}</span>
        <span>roll {face?.roll.toFixed(1) ?? "—"}°</span>
        <span>yaw {face?.yaw.toFixed(1) ?? "—"}°</span>
        <span>pitch {face?.pitch.toFixed(1) ?? "—"}°</span>
        <span>hands {hands.length}</span>
        <span>fit {geometry?.objectFit ?? "—"}</span>
        <span>crop {geometry ? `${geometry.cropOffsetX.toFixed(0)}, ${geometry.cropOffsetY.toFixed(0)}` : "—"}</span>
        <span>overlay {geometry ? `${geometry.overlayWidth.toFixed(0)}×${geometry.overlayHeight.toFixed(0)}` : "—"}</span>
        <span>mirror {geometry?.mirrored ? "yes" : "no"} · dpr {geometry?.devicePixelRatio ?? "—"}</span>
      </output>
    </div>
  );
}

export function StickerLayer({
  filterDebugEnabled = false,
  interactive = false,
  pigFilterSettings = createDefaultPigFilterSettings(),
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
  const [faceTrackingVisible, setFaceTrackingVisible] = useState(false);
  const [trackedHands, setTrackedHands] = useState<TrackedHand[]>([]);
  const trackedHandsRef = useRef<TrackedHand[]>([]);
  const [handsTrackingVisible, setHandsTrackingVisible] = useState(false);
  const [inferenceFps, setInferenceFps] = useState(0);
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
    const releaseFaceLandmarker = retainFaceLandmarker();
    const releaseHandLandmarker = retainHandLandmarker();
    let active = true;
    let animationFrame = 0;
    let lastFaceRun = 0;
    let lastHandRun = 0;
    let lastFaceVideoTime = -1;
    let lastHandVideoTime = -1;
    let lastFaceSeenAt = 0;
    const handLastSeenAt = new Map<string, number>();
    let fpsSampleStartedAt = performance.now();
    let inferenceCount = 0;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const faceInferenceInterval = coarsePointer
      ? FACE_INFERENCE_INTERVAL_MS.coarse
      : FACE_INFERENCE_INTERVAL_MS.fine;
    const handInferenceInterval = coarsePointer
      ? HAND_INFERENCE_INTERVAL_MS.coarse
      : HAND_INFERENCE_INTERVAL_MS.fine;
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
        lastFaceRun = 0;
        lastHandRun = 0;
        lastFaceVideoTime = -1;
        lastHandVideoTime = -1;
      });
    if (layerRef.current) resizeObserver?.observe(layerRef.current);

    const trackFilters = async (now: number) => {
      if (!active) return;

      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video");
      const hasFaceEffects = layerStickersRef.current.some((sticker) =>
        isFaceStickerEffect(sticker.optionId),
      );
      const shouldTrackFace = hasFaceEffects || filterDebugEnabled;
      if (
        trackedFaceRef.current &&
        (!shouldTrackFace ||
          !video ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          document.visibilityState !== "visible")
      ) {
        trackedFaceRef.current = null;
        setTrackedFace(null);
        setFaceTrackingVisible(false);
        lastFaceSeenAt = 0;
      }
      if (
        trackedHandsRef.current.length > 0 &&
        (!hasFaceEffects || !video || document.visibilityState !== "visible")
      ) {
        trackedHandsRef.current = [];
        setTrackedHands([]);
        setHandsTrackingVisible(false);
        handLastSeenAt.clear();
      }
      const canInfer = Boolean(
        layer &&
        video &&
        document.visibilityState === "visible" &&
        (shouldTrackFace || hasFaceEffects) &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current,
      );
      const shouldDetectFace = Boolean(
        canInfer &&
        shouldTrackFace &&
        video &&
        now - lastFaceRun >= faceInferenceInterval &&
        video.currentTime !== lastFaceVideoTime,
      );
      const shouldDetectHands = Boolean(
        canInfer &&
        hasFaceEffects &&
        video &&
        now - lastHandRun >= handInferenceInterval &&
        video.currentTime !== lastHandVideoTime,
      );
      if (
        layer &&
        video &&
        (shouldDetectFace || shouldDetectHands)
      ) {
        if (shouldDetectFace) {
          lastFaceRun = now;
          lastFaceVideoTime = video.currentTime;
        }
        if (shouldDetectHands) {
          lastHandRun = now;
          lastHandVideoTime = video.currentTime;
        }
        const [faceResult, handsResult] = await Promise.allSettled([
          shouldDetectFace
            ? detectTrackedFace(video, layer, filterDebugEnabled)
            : Promise.resolve(undefined),
          shouldDetectHands
            ? detectTrackedHands(video, layer, filterDebugEnabled)
            : Promise.resolve(undefined),
        ]);
        inferenceCount += 1;
        if (
          active &&
          activeStickerInteractionCount === 0 &&
          !dragRef.current &&
          !resizeRef.current
        ) {
          const detectedAt = performance.now();
          if (shouldDetectFace) {
            const face = faceResult.status === "fulfilled" ? faceResult.value : null;
            if (face && face.confidence >= 0.5) {
              lastFaceSeenAt = detectedAt;
              const smoothedFace = smoothTrackedFace(trackedFaceRef.current, face, 0.46);
              trackedFaceRef.current = smoothedFace;
              setTrackedFace(smoothedFace);
              setFaceTrackingVisible(true);
            } else if (lastFaceSeenAt > 0) {
              const missingFor = detectedAt - lastFaceSeenAt;
              if (missingFor >= TRACKING_HOLD_MS) setFaceTrackingVisible(false);
              if (missingFor >= TRACKING_CLEAR_MS) {
                trackedFaceRef.current = null;
                setTrackedFace(null);
              }
            }
          }
          if (shouldDetectHands) {
            const hands = handsResult.status === "fulfilled"
              ? (handsResult.value ?? []).filter((hand) => hand.confidence >= 0.45)
              : [];
            const smoothedHands = smoothTrackedHands(trackedHandsRef.current, hands);
            smoothedHands.forEach((hand) => handLastSeenAt.set(hand.id, detectedAt));
            const retainedHands = trackedHandsRef.current
              .filter(
                (previousHand) =>
                  !smoothedHands.some((hand) => hand.id === previousHand.id) &&
                  detectedAt - (handLastSeenAt.get(previousHand.id) ?? 0) < TRACKING_CLEAR_MS,
              )
              .map((hand) => ({
                ...hand,
                trackingVisible:
                  detectedAt - (handLastSeenAt.get(hand.id) ?? 0) < TRACKING_HOLD_MS,
              }));
            const nextHands = [...smoothedHands, ...retainedHands];
            trackedHandsRef.current = nextHands;
            setTrackedHands(nextHands);
            const newestHandSeenAt = Math.max(0, ...handLastSeenAt.values());
            setHandsTrackingVisible(
              nextHands.length > 0 && detectedAt - newestHandSeenAt < TRACKING_HOLD_MS,
            );
          }
          if (detectedAt - fpsSampleStartedAt >= 1000) {
            setInferenceFps(
              Math.round((inferenceCount * 1000) / (detectedAt - fpsSampleStartedAt)),
            );
            fpsSampleStartedAt = detectedAt;
            inferenceCount = 0;
          }
        }
      }

      if (active) animationFrame = window.requestAnimationFrame(trackFilters);
    };

    animationFrame = window.requestAnimationFrame(trackFilters);
    return () => {
      active = false;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      trackedFaceRef.current = null;
      trackedHandsRef.current = [];
      handLastSeenAt.clear();
      releaseFaceLandmarker();
      releaseHandLandmarker();
    };
  }, [filterDebugEnabled]);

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
  const activePigSticker =
    activeAnimalSticker?.optionId === "animal-pig" ? activeAnimalSticker : null;

  return (
    <div className="call-sticker-layer" ref={layerRef}>
      {activeAnimalSticker && trackedHands.map((hand) => (
        <div
          className={`call-animal-paw-anchor${handsTrackingVisible && hand.trackingVisible ? " is-tracking-visible" : ""}${hand.handedness === "Left" ? " is-left-hand" : " is-right-hand"}`}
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
      {filterDebugEnabled && (
        <FilterDebugOverlay
          face={trackedFace}
          hands={trackedHands}
          inferenceFps={inferenceFps}
        />
      )}
      {activePigSticker && trackedFace && (
        <PigFilterVisual
          face={trackedFace}
          settings={pigFilterSettings}
          stickerScale={activePigSticker.size}
          visible={faceTrackingVisible}
        />
      )}
      {stickers.map((sticker) => {
        if (sticker.optionId === "animal-pig") return null;
        const animalFilter = isAnimalFilter(sticker.optionId);
        const filterConfig = getAnimalFilterConfig(sticker.optionId);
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
          (filterConfig?.offsetX ?? 0) +
          (duckFilter ? trackedFace?.mouthShift ?? 0 : 0);
        const y =
          (faceAnchor?.y ?? sticker.y) +
          sticker.offsetY +
          (filterConfig?.offsetY ?? 0);
        const faceScale = faceAnchor
          ? (duckFilter
              ? trackedFace?.mouthScale ?? 1
              : trackedFace?.scale ?? 1) *
            getFaceStickerScale(sticker.optionId)
          : 1;
        const rotation = faceAnchor
          ? duckFilter
            ? trackedFace?.mouthRotation ?? 0
            : (trackedFace?.rotation ?? 0) + (filterConfig?.rotationOffset ?? 0)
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
              opacity: faceEffect ? (faceTrackingVisible ? 1 : 0) : undefined,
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
              pitch={trackedFace?.pitch}
              yaw={trackedFace?.yaw}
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
