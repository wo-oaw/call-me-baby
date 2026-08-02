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
  detectTrackedFaceFrame,
  type TrackedFace,
} from "./faceLandmarker";

export type StickerTarget = "child" | "parent";
export type FaceAnchor = "forehead" | "eyes" | "nose" | "cheek";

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

export const STICKER_DATA_TOPIC = "callmebaby-tools";

export type StickerSyncMessage =
  | {
      type: "sticker";
      sticker: PlacedSticker;
      committed?: boolean;
      sentAt?: number;
    }
  | { type: "sticker-delete"; stickerId: string; sentAt?: number }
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
  anchor: FaceAnchor;
};

const STICKER_OPTIONS: StickerOption[] = [
  { id: "star", emoji: "⭐", label: "별", anchor: "forehead" },
  { id: "heart", emoji: "❤️", label: "하트", anchor: "cheek" },
  { id: "pig-nose", emoji: "🐽", label: "돼지 코", anchor: "nose" },
  { id: "crown", emoji: "👑", label: "왕관", anchor: "forehead" },
  { id: "glasses", emoji: "👓", label: "안경", anchor: "eyes" },
  { id: "ribbon", emoji: "🎀", label: "리본", anchor: "forehead" },
  { id: "smile", emoji: "😊", label: "미소", anchor: "cheek" },
  { id: "butterfly", emoji: "🦋", label: "나비", anchor: "cheek" },
  { id: "candy", emoji: "🍬", label: "사탕", anchor: "cheek" },
  { id: "angel", emoji: "😇", label: "천사", anchor: "forehead" },
  { id: "heart-eyes", emoji: "😍", label: "하트 눈", anchor: "eyes" },
  { id: "sunglasses", emoji: "🕶️", label: "선글라스", anchor: "eyes" },
  { id: "flower", emoji: "🌸", label: "꽃", anchor: "forehead" },
  { id: "rainbow", emoji: "🌈", label: "무지개", anchor: "forehead" },
  { id: "cloud", emoji: "☁️", label: "구름", anchor: "forehead" },
  { id: "moon", emoji: "🌙", label: "달", anchor: "forehead" },
  { id: "sun", emoji: "☀️", label: "해", anchor: "forehead" },
  { id: "cat", emoji: "🐱", label: "고양이 귀", anchor: "forehead" },
  { id: "dog", emoji: "🐶", label: "강아지 귀", anchor: "forehead" },
  { id: "bunny-ears", emoji: "🐰", label: "토끼 귀", anchor: "forehead" },
  { id: "mustache", emoji: "🥸", label: "콧수염", anchor: "nose" },
  { id: "blush", emoji: "☺️", label: "볼터치", anchor: "cheek" },
  { id: "dinosaur", emoji: "🦖", label: "공룡", anchor: "cheek" },
  { id: "bear", emoji: "🐻", label: "곰", anchor: "forehead" },
  { id: "rabbit", emoji: "🐇", label: "토끼", anchor: "forehead" },
  { id: "balloon", emoji: "🎈", label: "풍선", anchor: "cheek" },
  { id: "cake", emoji: "🎂", label: "케이크", anchor: "cheek" },
  { id: "sparkles", emoji: "✨", label: "반짝이", anchor: "forehead" },
  { id: "music", emoji: "🎵", label: "음표", anchor: "cheek" },
  { id: "magic-wand", emoji: "🪄", label: "마법봉", anchor: "cheek" },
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

function isTrackedAnchor(value: unknown): value is FaceAnchor {
  return (
    value === "forehead" ||
    value === "eyes" ||
    value === "nose" ||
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
  const anchor = isTrackedAnchor(sticker.anchor)
    ? sticker.anchor
    : isTrackedAnchor(optionAnchor)
      ? optionAnchor
      : "cheek";
  const fallbackAnchor = FACE_ANCHOR_POSITIONS[anchor];
  const wasFree = sticker.anchor === "free";

  return {
    id: sticker.id,
    optionId: sticker.optionId ?? `remote-${sticker.id}`,
    emoji: sticker.emoji,
    target:
      sticker.target === "child" || sticker.target === "parent"
        ? sticker.target
        : fallbackTarget,
    x: wasFree ? fallbackAnchor.x : sticker.x,
    y: wasFree ? fallbackAnchor.y : sticker.y,
    anchor,
    offsetX:
      wasFree
        ? sticker.x - fallbackAnchor.x + (sticker.offsetX ?? 0)
        : typeof sticker.offsetX === "number"
        ? sticker.offsetX
        : 0,
    offsetY:
      wasFree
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
        { type: "sticker", sticker, committed: false, sentAt: Date.now() },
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

  const addSticker = (target: StickerTarget) => {
    const position = FACE_ANCHOR_POSITIONS[selectedOption.anchor];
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
    onBroadcast({
      type: "sticker",
      sticker,
      committed: true,
      sentAt: Date.now(),
    });
  };

  const placeSticker = (
    target: StickerTarget,
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    if ((event.target as HTMLElement).closest("[data-placed-sticker]")) return;

    addSticker(target);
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
      onBroadcast(
        {
          type: "sticker",
          sticker: updated,
          committed: true,
          sentAt: Date.now(),
        },
        true,
      );
    } else {
      queueStickerBroadcast(updated);
    }
  };

  const commitSticker = (id: string) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const sticker = stickersRef.current.find((current) => current.id === id);
    if (sticker) {
      onBroadcast({
        type: "sticker",
        sticker,
        committed: true,
        sentAt: Date.now(),
      });
    }
  };

  const deleteSticker = (id: string) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const next = stickersRef.current.filter((sticker) => sticker.id !== id);
    stickersRef.current = next;
    onChange(next);
    setSelectedStickerId(null);
    onBroadcast({
      type: "sticker-delete",
      stickerId: id,
      sentAt: Date.now(),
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
              title={`${option.label} · 얼굴 포인트 추적`}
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

function blendTrackedFace(
  previous: TrackedFace,
  next: TrackedFace,
  alpha: number,
): TrackedFace {
  const smoothPoint = (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    if (Math.hypot(to.x - from.x, to.y - from.y) < 0.12) return from;
    return {
      x: from.x + (to.x - from.x) * alpha,
      y: from.y + (to.y - from.y) * alpha,
    };
  };
  return {
    cheek: smoothPoint(previous.cheek, next.cheek),
    eyes: smoothPoint(previous.eyes, next.eyes),
    forehead: smoothPoint(previous.forehead, next.forehead),
    nose: smoothPoint(previous.nose, next.nose),
    rotation: previous.rotation + (next.rotation - previous.rotation) * alpha,
    scale: previous.scale + (next.scale - previous.scale) * alpha,
  };
}

function predictTrackedFace(
  beforePrevious: TrackedFace | null,
  previous: TrackedFace | null,
  current: TrackedFace,
  sampleDeltaMs: number,
  predictionMs: number,
): TrackedFace {
  if (
    !beforePrevious ||
    !previous ||
    sampleDeltaMs <= 0 ||
    predictionMs <= 0
  ) {
    return current;
  }
  const previousVelocity = {
    x: previous.nose.x - beforePrevious.nose.x,
    y: previous.nose.y - beforePrevious.nose.y,
  };
  const currentVelocity = {
    x: current.nose.x - previous.nose.x,
    y: current.nose.y - previous.nose.y,
  };
  const previousSpeed = Math.hypot(previousVelocity.x, previousVelocity.y);
  const currentSpeed = Math.hypot(currentVelocity.x, currentVelocity.y);
  const directionAgreement =
    previousSpeed > 0 && currentSpeed > 0
      ? (previousVelocity.x * currentVelocity.x +
          previousVelocity.y * currentVelocity.y) /
        (previousSpeed * currentSpeed)
      : 0;
  const speedPerSecond = (currentSpeed / sampleDeltaMs) * 1000;
  if (directionAgreement < 0.72 || speedPerSecond < 6) return current;

  const ratio = Math.min(0.35, predictionMs / sampleDeltaMs);
  const predictPoint = (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => ({
    x: to.x + Math.max(-1.25, Math.min(1.25, (to.x - from.x) * ratio)),
    y: to.y + Math.max(-1.25, Math.min(1.25, (to.y - from.y) * ratio)),
  });
  return {
    cheek: predictPoint(previous.cheek, current.cheek),
    eyes: predictPoint(previous.eyes, current.eyes),
    forehead: predictPoint(previous.forehead, current.forehead),
    nose: predictPoint(previous.nose, current.nose),
    rotation:
      current.rotation +
      Math.max(
        -3,
        Math.min(3, (current.rotation - previous.rotation) * ratio),
      ),
    scale:
      current.scale +
      Math.max(-0.04, Math.min(0.04, (current.scale - previous.scale) * ratio)),
  };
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
  const stickerIdentity = stickers.map((sticker) => sticker.id).join("\u001f");
  layerStickersRef.current = stickers;
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    if (!stickerIdentity) return;

    let active = true;
    let inferenceFrame = 0;
    let renderFrame = 0;
    let inferenceInFlight = false;
    let lastInferenceAt = 0;
    let lastVideoTime = -1;
    let lastObservedVideoTime = -1;
    let latestFace: { face: TrackedFace; completedAt: number } | null = null;
    let previousFace: { face: TrackedFace; completedAt: number } | null = null;
    let beforePreviousFace: TrackedFace | null = null;
    let renderedFace: TrackedFace | null = null;
    let lastRenderAt = performance.now();
    let lastMetricAt = lastRenderAt;
    let inferenceCount = 0;
    let cameraFrameCount = 0;
    let renderCount = 0;
    let averageInferenceMs = 16;
    let averageJitterPx = 0;
    let delegate = "unknown";
    let appliedRequest = 0;
    let requestSequence = 0;
    let layerWidth = layerRef.current?.clientWidth ?? 0;
    let layerHeight = layerRef.current?.clientHeight ?? 0;
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (!entry) return;
      layerWidth = entry.contentRect.width;
      layerHeight = entry.contentRect.height;
    });
    if (layerRef.current) resizeObserver.observe(layerRef.current);
    const stickerElements = new Map(
      [
        ...(layerRef.current?.querySelectorAll<HTMLElement>(
          "[data-placed-sticker]",
        ) ?? []),
      ].map((element) => [element.dataset.placedSticker, element]),
    );
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const maxPredictionMs = coarsePointer ? 12 : 20;
    const faceHoldMs = coarsePointer ? 240 : 280;
    const devMetricsEnabled =
      import.meta.env.DEV &&
      new URLSearchParams(window.location.search).get("facePerf") === "1";

    const getInferenceInterval = () => {
      const minimum = coarsePointer ? 70 : 45;
      const maximum = coarsePointer ? 135 : 95;
      return Math.min(
        maximum,
        Math.max(minimum, averageInferenceMs * 1.65 + 8),
      );
    };

    const scheduleInference = (now: number) => {
      if (!active) return;
      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video");
      if (video && video.currentTime !== lastObservedVideoTime) {
        lastObservedVideoTime = video.currentTime;
        cameraFrameCount += 1;
      }
      if (
        layer &&
        videoTile &&
        video &&
        document.visibilityState === "visible" &&
        layerStickersRef.current.length > 0 &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current &&
        !inferenceInFlight &&
        now - lastInferenceAt >= getInferenceInterval() &&
        video.currentTime !== lastVideoTime
      ) {
        lastInferenceAt = now;
        lastVideoTime = video.currentTime;
        inferenceInFlight = true;
        const request = ++requestSequence;
        void detectTrackedFaceFrame(video, videoTile)
          .then((result) => {
            if (
              !active ||
              !result ||
              request < appliedRequest ||
              video.currentTime - result.videoTime > (coarsePointer ? 0.18 : 0.13)
            ) {
              return;
            }
            appliedRequest = request;
            inferenceCount += 1;
            averageInferenceMs +=
              (result.inferenceMs - averageInferenceMs) * 0.16;
            delegate = result.delegate;
            if (!result.face) return;

            if (previousFace) beforePreviousFace = previousFace.face;
            if (latestFace) previousFace = latestFace;
            latestFace = {
              completedAt: result.completedAt,
              face: result.face,
            };
            if (previousFace) {
              const elapsed = Math.max(
                1,
                latestFace.completedAt - previousFace.completedAt,
              );
              const speed =
                (Math.hypot(
                  latestFace.face.nose.x - previousFace.face.nose.x,
                  latestFace.face.nose.y - previousFace.face.nose.y,
                ) /
                  elapsed) *
                1000;
              if (speed < 3 && layer) {
                const jitter =
                  (Math.hypot(
                    latestFace.face.nose.x - previousFace.face.nose.x,
                    latestFace.face.nose.y - previousFace.face.nose.y,
                  ) /
                    100) *
                  layer.clientWidth;
                averageJitterPx += (jitter - averageJitterPx) * 0.2;
              }
            }
          })
          .catch(() => undefined)
          .finally(() => {
            inferenceInFlight = false;
          });
      }

      inferenceFrame = window.requestAnimationFrame(scheduleInference);
    };

    const renderTrackedFace = (now: number) => {
      const layer = layerRef.current;
      const latestAge = latestFace ? now - latestFace.completedAt : Infinity;
      const canRender =
        layer &&
        latestFace &&
        latestAge <= faceHoldMs &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current;

      if (canRender && latestFace) {
        const sampleDelta = previousFace
          ? latestFace.completedAt - previousFace.completedAt
          : 0;
        const predictionMs = Math.min(
          maxPredictionMs,
          Math.max(0, latestAge + averageInferenceMs * 0.35),
        );
        const target = predictTrackedFace(
          beforePreviousFace,
          previousFace?.face ?? null,
          latestFace.face,
          sampleDelta,
          predictionMs,
        );
        const speed = previousFace
          ? (Math.hypot(
              latestFace.face.nose.x - previousFace.face.nose.x,
              latestFace.face.nose.y - previousFace.face.nose.y,
            ) /
              Math.max(1, sampleDelta)) *
            1000
          : 0;
        const smoothingTimeMs = speed > 24 ? 28 : speed > 8 ? 44 : 72;
        const alpha = 1 - Math.exp(-(now - lastRenderAt) / smoothingTimeMs);
        renderedFace = renderedFace
          ? blendTrackedFace(renderedFace, target, alpha)
          : target;

        layerStickersRef.current.forEach((sticker) => {
          const element = stickerElements.get(sticker.id);
          if (!element || !renderedFace) return;
          const anchor = renderedFace[sticker.anchor];
          element.style.setProperty(
            "--sticker-x",
            `${((anchor.x + sticker.offsetX) / 100) * layerWidth}px`,
          );
          element.style.setProperty(
            "--sticker-y",
            `${((anchor.y + sticker.offsetY) / 100) * layerHeight}px`,
          );
          element.style.setProperty(
            "--sticker-scale",
            `${sticker.size * renderedFace.scale}`,
          );
          element.style.setProperty(
            "--sticker-rotation",
            `${renderedFace.rotation}deg`,
          );
          element.classList.add("is-face-tracked");
        });
      } else if (
        layer &&
        (latestAge > faceHoldMs ||
          activeStickerInteractionCount > 0 ||
          Boolean(dragRef.current) ||
          Boolean(resizeRef.current))
      ) {
        renderedFace = null;
        layer
          .querySelectorAll<HTMLElement>("[data-placed-sticker]")
          .forEach((element) => {
            element.classList.remove("is-face-tracked");
            element.style.removeProperty("--sticker-x");
            element.style.removeProperty("--sticker-y");
          });
      }

      renderCount += 1;
      if (devMetricsEnabled && layer && now - lastMetricAt >= 1000) {
        const elapsedSeconds = (now - lastMetricAt) / 1000;
        layer.dataset.faceInferenceMs = averageInferenceMs.toFixed(1);
        layer.dataset.faceInferenceFps = (
          inferenceCount / elapsedSeconds
        ).toFixed(1);
        layer.dataset.faceCameraFps = (cameraFrameCount / elapsedSeconds).toFixed(1);
        layer.dataset.faceRenderFps = (renderCount / elapsedSeconds).toFixed(1);
        layer.dataset.faceResultAgeMs = Number.isFinite(latestAge)
          ? latestAge.toFixed(1)
          : "n/a";
        layer.dataset.faceJitterPx = averageJitterPx.toFixed(2);
        layer.dataset.faceDelegate = delegate;
        layer.dataset.faceInferenceIntervalMs = getInferenceInterval().toFixed(1);
        console.debug("[face-perf]", { ...layer.dataset });
        inferenceCount = 0;
        cameraFrameCount = 0;
        renderCount = 0;
        lastMetricAt = now;
      }
      lastRenderAt = now;
      renderFrame = window.requestAnimationFrame(renderTrackedFace);
    };

    inferenceFrame = window.requestAnimationFrame(scheduleInference);
    renderFrame = window.requestAnimationFrame(renderTrackedFace);
    return () => {
      active = false;
      resizeObserver.disconnect();
      window.cancelAnimationFrame(inferenceFrame);
      window.cancelAnimationFrame(renderFrame);
    };
  }, [stickerIdentity]);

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
        const x = sticker.x + sticker.offsetX;
        const y = sticker.y + sticker.offsetY;
        return (
          <div
            aria-label={`${sticker.emoji} 스티커${selected ? ", 선택됨" : ""}`}
            aria-pressed={selected}
            className={`call-placed-sticker${selected ? " is-selected" : ""}${interactingStickerId === sticker.id ? " is-interacting" : ""}`}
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
            onLostPointerCapture={stopDrag}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            style={{
              "--sticker-scale": sticker.size,
              "--sticker-rotation": "0deg",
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
