import {
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
} from "@livekit/components-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { CallRole } from "../../api/callRooms";
import {
  MediaStatusBadge,
} from "./ParentMediaStatus";
import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import type { CameraTransition } from "./useCameraToggle";
import {
  detectTrackedFace,
  getFaceLandmarkerDelegate,
  retainFaceLandmarker,
  type TrackedFace,
} from "./faceLandmarker";
import {
  ANIMAL_FILTER_CONFIGS,
  isAnimalFilterId,
  type AnimalFilterId,
} from "./animalFilterConfig";
import {
  BACKGROUND_STICKER_CONFIGS,
  isBackgroundStickerEffect,
} from "./backgroundStickerConfig";
import {
  isAnimalFilter,
  isFaceStickerEffect,
  StickerEffectVisual,
  StickerPalettePreview,
} from "./StickerEffectVisual";
import {
  AnimalFaceFilterDebugPanel,
  AnimalFaceFilterVisual,
  createDefaultAnimalFaceFilterSettings,
  type AnimalFaceFilterSettingsMap,
} from "./AnimalFaceFilter";
import {
  PERF_MEASUREMENT_ENABLED,
  registerFaceInferenceInterval,
} from "./performanceMeasurement";
import {
  FACE_INFERENCE_SCHEDULER_MODE,
  getFaceInferenceSchedulerDiagnostics,
  registerFaceInferenceParticipant,
  SHARED_FACE_INFERENCE_INTERVAL_MS,
  type FaceInferenceReadiness,
} from "./faceInferenceScheduler";
import type {
  StickerActionKind,
  StickerHistoryAction,
} from "./stickerHistory";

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
export type StickerMode = "animal" | "background" | "select";

export const STICKER_SELECTION_SUPPRESSION_MS = 400;

// 배치한 클릭과 같은 제스처에서 이어지는 잔여 클릭(더블탭·지연 클릭)이
// 방금 만든 스티커를 곧바로 선택-활성화하지 않도록 짧게 차단합니다.
export function canActivatePlacedSticker(
  placedAt: number | undefined,
  now: number,
) {
  return (
    placedAt === undefined ||
    now - placedAt >= STICKER_SELECTION_SUPPRESSION_MS
  );
}

export type SelectedSticker =
  | { category: "animal"; faceTarget: StickerTarget }
  | { category: "background"; stickerId: string }
  | null;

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

// 전송 경로 진단용 와이어 버전. 수신 로그의 protocolVersion이 null이면
// 이 필드를 모르는(다른 배포 버전의) 클라이언트가 보낸 패킷입니다.
export const STICKER_SYNC_PROTOCOL_VERSION = 3;

export type StickerReceiptStatus = "applied" | "rejected" | "ignored";

export type StickerSyncMessage =
  | {
      type: "sticker";
      sticker: PlacedSticker;
      committed?: boolean;
    }
  | { type: "sticker-delete"; stickerId: string }
  | { type: "sticker-action"; action: StickerHistoryAction }
  | {
      type: "sticker-history-command";
      commandId: string;
      direction: "undo" | "redo";
    }
  | { type: "sticker-state-request"; participant: StickerTarget }
  | {
      type: "sticker-state";
      participant: StickerTarget;
      stickers: PlacedSticker[];
    }
  | {
      // 수신자가 커밋된 명령을 어떻게 처리했는지 회신해, 보낸 쪽 콘솔만으로
      // 전달-적용 여부를 추적할 수 있게 합니다. 상태를 바꾸지 않는 진단 전용 메시지입니다.
      type: "sticker-receipt";
      eventId: string;
      refType: "sticker" | "sticker-delete";
      status: StickerReceiptStatus;
      reason?: string;
      receiverRole: StickerTarget;
      originSenderIdentity?: string | null;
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

export const MAX_ANIMAL_FILTERS_PER_TARGET = 1;
export const MAX_BACKGROUND_STICKERS = 3;
export const MAX_STICKERS_PER_TARGET = MAX_BACKGROUND_STICKERS;

export type StickerCountsByTarget = Record<
  StickerTarget,
  { animal: number; background: number; total: number }
>;

export function countStickersByTarget(
  stickers: readonly PlacedSticker[],
): StickerCountsByTarget {
  const counts: StickerCountsByTarget = {
    child: { animal: 0, background: 0, total: 0 },
    parent: { animal: 0, background: 0, total: 0 },
  };
  const seenIds = new Set<string>();

  stickers.forEach((sticker) => {
    if (seenIds.has(sticker.id)) return;
    seenIds.add(sticker.id);

    if (isAnimalFilter(sticker.optionId)) {
      counts[sticker.target].animal += 1;
      return;
    }
    if (isBackgroundStickerEffect(sticker.optionId)) {
      counts[sticker.target].background += 1;
      counts[sticker.target].total += 1;
    }
  });

  return counts;
}

export function canAddBackgroundStickerToTarget(
  stickers: readonly PlacedSticker[],
  target: StickerTarget,
) {
  return (
    countStickersByTarget(stickers)[target].background <
    MAX_STICKERS_PER_TARGET
  );
}

type StickerStudioProps = {
  canRedo?: boolean;
  canUndo?: boolean;
  cameraTransition?: CameraTransition;
  childName: string;
  childProfileImage?: string | null;
  conversationPet?: ReactNode;
  conversationPetOpen?: boolean;
  microphoneOn: boolean;
  parentProfileImage?: string | null;
  parentName?: string;
  remoteMicrophoneOn?: boolean;
  stickers: PlacedSticker[];
  toolbarHost?: HTMLElement | null;
  viewerRole?: CallRole;
  onBroadcast: (message: StickerSyncMessage, reliable?: boolean) => void;
  onChange: (stickers: PlacedSticker[]) => void;
  onCommitAction: (
    kind: StickerActionKind,
    before: PlacedSticker[],
    after: PlacedSticker[],
  ) => void;
  onHistoryCommand: (direction: "undo" | "redo") => void;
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

function debugStickerInteraction(
  eventName: string,
  details: Record<string, unknown>,
) {
  if (import.meta.env.DEV) {
    console.debug(`[StickerInteraction] ${eventName}`, details);
  }
}

function beginStickerInteraction() {
  activeStickerInteractionCount += 1;
}

function endStickerInteraction() {
  activeStickerInteractionCount = Math.max(
    0,
    activeStickerInteractionCount - 1,
  );
}

function UndoIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      className={direction === "right" ? "is-flipped" : undefined}
      fill="none"
      viewBox="0 0 24 24"
    >
      <path d="M9 7 4.5 11.5 9 16" />
      <path d="M5 11.5h8.2a5.8 5.8 0 0 1 0 11.6H11" />
    </svg>
  );
}

function BroomIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
      <path d="m14.5 3.5-5.8 9.1" />
      <path d="m12.2 14.2 3.1-4.9 2.3 1.5-3.1 4.9" />
      <path d="M4.5 19.5c2.1-4.5 4.4-6.4 7.1-5.8l3.3 2.1c.5 2.2-.2 3.8-2 4.8H5.1a.7.7 0 0 1-.6-1.1Z" />
      <path d="M8.2 16.8 7 20.2M11 17.5l-.2 3" />
    </svg>
  );
}

function StickerHistoryToolbar({
  canClear,
  canRedo,
  canUndo,
  onClear,
  onRedo,
  onUndo,
}: {
  canClear: boolean;
  canRedo: boolean;
  canUndo: boolean;
  onClear: () => void;
  onRedo: () => void;
  onUndo: () => void;
}) {
  return (
    <div aria-label="스티커 편집 기록" className="call-sticker-history-toolbar" role="toolbar">
      <div className="call-sticker-history-group">
        <button
          data-sticker-history="undo"
          disabled={!canUndo}
          onClick={onUndo}
          type="button"
        >
          <UndoIcon direction="left" />
          <span>되돌리기</span>
        </button>
        <button
          data-sticker-history="redo"
          disabled={!canRedo}
          onClick={onRedo}
          type="button"
        >
          <UndoIcon direction="right" />
          <span>다시하기</span>
        </button>
      </div>
      <button
        className="is-clear-all"
        data-sticker-history="clear"
        disabled={!canClear}
        onClick={onClear}
        type="button"
      >
        <BroomIcon />
        <span>모두 지우기</span>
      </button>
    </div>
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

export function reconcileStickerState(
  stickers: readonly PlacedSticker[],
): PlacedSticker[] {
  const next: PlacedSticker[] = [];
  const seenIds = new Set<string>();
  const backgroundCountByTarget = new Map<StickerTarget, number>();

  stickers.forEach((sticker) => {
    if (seenIds.has(sticker.id)) return;
    seenIds.add(sticker.id);

    if (isAnimalFilter(sticker.optionId)) {
      const previousIndex = next.findIndex(
        (current) =>
          current.target === sticker.target &&
          isAnimalFilter(current.optionId),
      );
      if (previousIndex >= 0) next.splice(previousIndex, 1);
      next.push(sticker);
      return;
    }

    if (!isBackgroundStickerEffect(sticker.optionId)) return;
    const backgroundCount = backgroundCountByTarget.get(sticker.target) ?? 0;
    if (backgroundCount >= MAX_BACKGROUND_STICKERS) {
      // 정원이 가득 차면 가장 최근에 추가된 배경 스티커를 새 스티커로 교체합니다(스택 방식).
      for (let index = next.length - 1; index >= 0; index -= 1) {
        const candidate = next[index];
        if (
          candidate.target === sticker.target &&
          isBackgroundStickerEffect(candidate.optionId)
        ) {
          next.splice(index, 1);
          break;
        }
      }
      next.push(sticker);
      return;
    }
    backgroundCountByTarget.set(sticker.target, backgroundCount + 1);
    next.push(sticker);
  });

  return next;
}

export function mergeSynchronizedSticker(
  current: readonly PlacedSticker[],
  sticker: PlacedSticker,
): { accepted: boolean; stickers: PlacedSticker[] } {
  const existingIndex = current.findIndex(({ id }) => id === sticker.id);
  if (existingIndex >= 0) {
    const updated = current.map((existing) =>
      existing.id === sticker.id ? sticker : existing,
    );
    return { accepted: true, stickers: reconcileStickerState(updated) };
  }

  // 정원 초과 수신은 거부하지 않고 reconcile 단계에서 가장 최근 배경 스티커를
  // 교체해, 보낸 쪽의 스택 방식 교체 결과와 상태가 수렴하도록 합니다.
  return {
    accepted: true,
    stickers: reconcileStickerState([...current, sticker]),
  };
}

export function StickerStudio({
  canRedo = false,
  canUndo = false,
  cameraTransition = null,
  childName,
  childProfileImage = null,
  conversationPet,
  conversationPetOpen = true,
  microphoneOn,
  parentProfileImage = null,
  parentName = "부모님",
  remoteMicrophoneOn = true,
  stickers,
  toolbarHost = null,
  viewerRole = "PARENT",
  onBroadcast,
  onChange,
  onCommitAction,
  onHistoryCommand,
}: StickerStudioProps) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const remoteParticipants = useRemoteParticipants();
  const stickersRef = useRef(stickers);
  const onBroadcastRef = useRef(onBroadcast);
  const pendingStickerBroadcastsRef = useRef(
    new Map<string, PlacedSticker>(),
  );
  const stickerBroadcastTimerRef = useRef<number | null>(null);
  const [pendingOption, setPendingOption] = useState<StickerOption | null>(null);
  const pendingOptionRef = useRef<StickerOption | null>(null);
  const stickerPlacedAtRef = useRef(new Map<string, number>());
  const [selectedSticker, setSelectedSticker] = useState<SelectedSticker>(null);
  const [hintVisible, setHintVisible] = useState(true);
  const [clearNoticeVisible, setClearNoticeVisible] = useState(false);
  const [filterDebugEnabled, setFilterDebugEnabled] = useState(isFilterDebugEnabled);
  const [animalFaceFilterSettings, setAnimalFaceFilterSettings] = useState<AnimalFaceFilterSettingsMap>(
    createDefaultAnimalFaceFilterSettings,
  );
  const hasPlacedSticker = stickers.length > 0;
  const activeDebugAnimalOptionId = [...stickers]
    .reverse()
    .find((sticker) => isAnimalFilterId(sticker.optionId))?.optionId;
  const activeDebugAnimalId: AnimalFilterId | undefined =
    activeDebugAnimalOptionId && isAnimalFilterId(activeDebugAnimalOptionId)
      ? activeDebugAnimalOptionId
      : undefined;
  const localTarget: StickerTarget = viewerRole === "PARENT" ? "parent" : "child";
  const remoteTarget: StickerTarget = localTarget === "parent" ? "child" : "parent";
  const remoteName =
    remoteTarget === "child" ? childName : parentName.trim() || "부모님";
  const localProfileImage =
    localTarget === "child" ? childProfileImage : parentProfileImage;
  const remoteProfileImage =
    remoteTarget === "child" ? childProfileImage : parentProfileImage;
  const stickerMode: StickerMode = pendingOption?.category ?? "select";
  onBroadcastRef.current = onBroadcast;

  useEffect(() => {
    stickersRef.current = stickers;
    setSelectedSticker((current) => {
      if (!current) return null;
      if (current.category === "background") {
        return stickers.some((sticker) => sticker.id === current.stickerId)
          ? current
          : null;
      }
      return stickers.some(
        (sticker) =>
          sticker.target === current.faceTarget &&
          isAnimalFilter(sticker.optionId),
      )
        ? current
        : null;
    });
  }, [stickers]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setHintVisible(false), 3000);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!clearNoticeVisible) return;
    const timeout = window.setTimeout(() => setClearNoticeVisible(false), 4200);
    return () => window.clearTimeout(timeout);
  }, [clearNoticeVisible]);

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
    const option = pendingOptionRef.current;
    if (!option) return;

    const targetCounts = countStickersByTarget(stickersRef.current)[target];
    const backgroundStickerCount = targetCounts.background;
    // 정원이 가득 찬 화면에서는 가장 최근에 붙인 배경 스티커를 제거하고
    // 새 스티커로 교체합니다(스택 방식).
    const replacedBackgroundSticker =
      option.category === "background" &&
      !canAddBackgroundStickerToTarget(stickersRef.current, target)
        ? [...stickersRef.current]
            .reverse()
            .find(
              (current) =>
                current.target === target &&
                isBackgroundStickerEffect(current.optionId),
            ) ?? null
        : null;

    const position =
      option.anchor === "free"
        ? pointerPosition
        : FACE_ANCHOR_POSITIONS[option.anchor];
    const sticker: PlacedSticker = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${localTarget}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      optionId: option.id,
      emoji: option.emoji,
      target,
      x: position.x,
      y: position.y,
      anchor: option.anchor,
      offsetX: 0,
      offsetY: 0,
      size: option.defaultSize ?? 1,
    };

    const placedAt = performance.now();
    stickerPlacedAtRef.current.forEach((placedTime, stickerId) => {
      if (canActivatePlacedSticker(placedTime, placedAt)) {
        stickerPlacedAtRef.current.delete(stickerId);
      }
    });
    stickerPlacedAtRef.current.set(sticker.id, placedAt);

    console.info("[AnimalFilter][Target]", {
      action: option.category === "animal" ? "apply" : "place",
      eventId: sticker.id,
      roomName: room.name || null,
      senderParticipantIdentity: localParticipant.identity || null,
      stickerId: sticker.id,
      stickerOptionId: option.id,
      targetParticipantIdentity:
        target === localTarget
          ? localParticipant.identity || null
          : remoteParticipants[0]?.identity ?? null,
      targetRole: target,
      timestamp: Date.now(),
    });

    const previousAnimalFilters =
      option.category === "animal"
        ? stickersRef.current.filter(
            (current) =>
              current.target === target && isAnimalFilter(current.optionId),
          )
        : [];
    const replacedStickers = replacedBackgroundSticker
      ? [...previousAnimalFilters, replacedBackgroundSticker]
      : previousAnimalFilters;
    const replacedIds = new Set(replacedStickers.map(({ id }) => id));
    const next = [
      ...stickersRef.current.filter(
        (current) => !replacedIds.has(current.id),
      ),
      sticker,
    ];
    const before = stickersRef.current;
    stickersRef.current = next;
    pendingOptionRef.current = null;
    setPendingOption(null);
    setSelectedSticker(null);
    replacedStickers.forEach((current) => {
      pendingStickerBroadcastsRef.current.delete(current.id);
    });
    onCommitAction(
      option.category === "animal"
        ? previousAnimalFilters.length > 0
          ? "replace-filter"
          : "add"
        : replacedBackgroundSticker
          ? "replace-background"
          : "add",
      before,
      next,
    );
    if (option.category === "animal") {
      debugStickerInteraction("animalFilterApply", {
        selectedAnimalType: option.id,
        targetParticipantId: target,
        targetFace: target === localTarget ? "local" : "remote",
        previousAnimalType: previousAnimalFilters[0]?.optionId ?? null,
        nextAnimalType: option.id,
        backgroundStickerCount,
      });
    } else {
      debugStickerInteraction("backgroundStickerCreate", {
        stickerId: sticker.id,
        stickerType: option.id,
        pointer: pointerPosition,
        previousCount: backgroundStickerCount,
        nextCount: replacedBackgroundSticker
          ? backgroundStickerCount
          : backgroundStickerCount + 1,
        replacedStickerId: replacedBackgroundSticker?.id ?? null,
      });
    }
  };

  const placeSticker = (
    target: StickerTarget,
    event: ReactMouseEvent<HTMLDivElement>,
  ) => {
    const eventTarget = event.target as HTMLElement;
    if (eventTarget.closest("[data-sticker-remove]")) return;
    if (eventTarget.closest("[data-sticker-interactive]")) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointer = {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    };
    debugStickerInteraction("pointerEvent", {
      mode: stickerMode,
      targetTagName: eventTarget.tagName,
      currentTarget: event.currentTarget.tagName,
      defaultPrevented: event.defaultPrevented,
      propagationStopped: event.isPropagationStopped(),
    });
    if (selectedSticker) {
      setSelectedSticker(null);
      return;
    }
    if (stickerMode === "select") {
      setSelectedSticker(null);
      return;
    }
    addSticker(target, pointer);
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
    const before = stickersRef.current;
    stickersRef.current = next;
    if (!updated) return;

    if (committed) {
      pendingStickerBroadcastsRef.current.delete(id);
      onCommitAction("resize", before, next);
    } else {
      onChange(next);
      queueStickerBroadcast(updated);
    }
  };

  const commitSticker = (
    id: string,
    initialSticker: PlacedSticker,
    kind: "move" | "resize",
  ) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const sticker = stickersRef.current.find((current) => current.id === id);
    if (sticker) {
      const before = stickersRef.current.map((current) =>
        current.id === id ? initialSticker : current,
      );
      onCommitAction(kind, before, stickersRef.current);
    }
  };

  const deleteSticker = (id: string) => {
    pendingStickerBroadcastsRef.current.delete(id);
    const previousBackgroundStickerIds = stickersRef.current
      .filter((sticker) => isBackgroundStickerEffect(sticker.optionId))
      .map((sticker) => sticker.id);
    const removedSticker = stickersRef.current.find((sticker) => sticker.id === id);
    const next = stickersRef.current.filter((sticker) => sticker.id !== id);
    console.info("[AnimalFilter][Remove]", {
      action: "remove",
      roomName: room.name || null,
      senderParticipantIdentity: localParticipant.identity || null,
      stickerId: id,
      stickerOptionId: removedSticker?.optionId ?? null,
      targetParticipantIdentity:
        removedSticker?.target === localTarget
          ? localParticipant.identity || null
          : remoteParticipants[0]?.identity ?? null,
      targetRole: removedSticker?.target ?? null,
      timestamp: Date.now(),
    });
    const before = stickersRef.current;
    stickersRef.current = next;
    setSelectedSticker(null);
    onCommitAction("delete", before, next);
    debugStickerInteraction("stickerRemove", {
      category: removedSticker && isAnimalFilter(removedSticker.optionId)
        ? "animal"
        : "background",
      stickerId: id,
      targetParticipantId: removedSticker?.target ?? null,
      previousBackgroundStickerIds,
      nextBackgroundStickerIds: next
        .filter((sticker) => isBackgroundStickerEffect(sticker.optionId))
        .map((sticker) => sticker.id),
    });
  };

  const selectBackgroundSticker = (stickerId: string) => {
    if (
      !canActivatePlacedSticker(
        stickerPlacedAtRef.current.get(stickerId),
        performance.now(),
      )
    ) {
      return;
    }
    pendingOptionRef.current = null;
    setPendingOption(null);
    setSelectedSticker({ category: "background", stickerId });
    debugStickerInteraction("stickerSelect", {
      category: "background",
      stickerId,
      faceTarget: null,
      pointer: null,
    });
  };

  const selectAnimalSticker = (target: StickerTarget) => {
    const animalSticker = [...stickersRef.current]
      .reverse()
      .find(
        (sticker) =>
          sticker.target === target && isAnimalFilter(sticker.optionId),
      );
    if (
      animalSticker &&
      !canActivatePlacedSticker(
        stickerPlacedAtRef.current.get(animalSticker.id),
        performance.now(),
      )
    ) {
      return;
    }
    pendingOptionRef.current = null;
    setPendingOption(null);
    setSelectedSticker({ category: "animal", faceTarget: target });
    debugStickerInteraction("stickerSelect", {
      category: "animal",
      stickerId: null,
      faceTarget: target === localTarget ? "local" : "remote",
      pointer: null,
    });
  };

  const placeStickerAtCenter = (target: StickerTarget) => {
    if (selectedSticker) {
      setSelectedSticker(null);
      return;
    }
    addSticker(target);
  };

  const clearAllStickers = () => {
    if (stickersRef.current.length === 0) return;
    pendingStickerBroadcastsRef.current.clear();
    const before = stickersRef.current;
    stickersRef.current = [];
    pendingOptionRef.current = null;
    setPendingOption(null);
    setSelectedSticker(null);
    setClearNoticeVisible(true);
    onCommitAction("clear-all", before, []);
  };

  const historyToolbar = (
    <StickerHistoryToolbar
      canClear={stickers.length > 0}
      canRedo={canRedo}
      canUndo={canUndo}
      onClear={clearAllStickers}
      onRedo={() => onHistoryCommand("redo")}
      onUndo={() => onHistoryCommand("undo")}
    />
  );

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
          onPlaceAtCenter={() => placeStickerAtCenter(remoteTarget)}
          target={remoteTarget}
        >
          <StickerLayer
            filterDebugEnabled={filterDebugEnabled}
            interactive
            animalFaceFilterSettings={animalFaceFilterSettings}
            mode={stickerMode}
            selectedSticker={selectedSticker}
            stickers={stickers.filter((sticker) => sticker.target === remoteTarget)}
            target={remoteTarget}
            onDelete={deleteSticker}
            onCommit={commitSticker}
            onSelectAnimal={selectAnimalSticker}
            onSelectBackground={selectBackgroundSticker}
            onUpdate={updateSticker}
          />
        </StickerVideoTile>

        <StickerVideoTile
          cameraTransition={cameraTransition}
          isLocal
          microphoneOn={microphoneOn}
          label="나"
          profileImage={localProfileImage}
          onPlace={(event) => placeSticker(localTarget, event)}
          onPlaceAtCenter={() => placeStickerAtCenter(localTarget)}
          target={localTarget}
        >
          <StickerLayer
            filterDebugEnabled={filterDebugEnabled}
            interactive
            animalFaceFilterSettings={animalFaceFilterSettings}
            mode={stickerMode}
            selectedSticker={selectedSticker}
            stickers={stickers.filter((sticker) => sticker.target === localTarget)}
            target={localTarget}
            onDelete={deleteSticker}
            onCommit={commitSticker}
            onSelectAnimal={selectAnimalSticker}
            onSelectBackground={selectBackgroundSticker}
            onUpdate={updateSticker}
          />
        </StickerVideoTile>
      </div>

      <div className="call-sticker-palette-panel">
        <div aria-label="동물 변신과 배경 꾸미기 스티커" className="call-sticker-palette is-sticker-effects" role="toolbar">
          {STICKER_OPTIONS.map((option, index) => (
            <button
              aria-label={option.label}
              className={index === ANIMAL_FILTER_CONFIGS.length ? "is-background-start" : undefined}
              data-sticker-category={option.category}
              data-sticker-option={option.id}
              key={option.id}
              onClick={() => {
                console.info("[AnimalFilter][Select]", {
                  category: option.category,
                  roomName: room.name || null,
                  selectedByParticipantIdentity:
                    localParticipant.identity || null,
                  stickerOptionId: option.id,
                  timestamp: Date.now(),
                });
                pendingOptionRef.current = option;
                setPendingOption(option);
                setSelectedSticker(null);
              }}
              title={option.name}
              type="button"
            >
              <StickerPalettePreview emoji={option.emoji} optionId={option.id} />
            </button>
          ))}
        </div>
      </div>

      {toolbarHost && createPortal(historyToolbar, toolbarHost)}
      {clearNoticeVisible && (
        <div className="call-sticker-clear-notice" role="status">
          <span>스티커를 모두 지웠어요</span>
          <button
            disabled={!canUndo}
            onClick={() => {
              setClearNoticeVisible(false);
              onHistoryCommand("undo");
            }}
            type="button"
          >
            되돌리기
          </button>
        </div>
      )}
      <div className="call-mode-pet-overlay">{conversationPet}</div>
      {import.meta.env.DEV && (
        <AnimalFaceFilterDebugPanel
          activeAnimalId={activeDebugAnimalId}
          debugEnabled={filterDebugEnabled}
          onDebugEnabledChange={setFilterDebugEnabled}
          onSettingsChange={setAnimalFaceFilterSettings}
          settings={animalFaceFilterSettings}
        />
      )}
    </div>
  );
}

type StickerVideoTileProps = {
  cameraTransition?: CameraTransition;
  children: ReactNode;
  isLocal: boolean;
  label: string;
  microphoneOn: boolean;
  profileImage?: string | null;
  onPlace: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onPlaceAtCenter: () => void;
  target: StickerTarget;
};

function StickerVideoTile({
  cameraTransition = null,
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
      onClick={onPlace}
      role="group"
      tabIndex={0}
    >
      {isLocal ? (
        <LocalVideo
          cameraTransition={cameraTransition}
          label={label}
          profileImage={profileImage}
        />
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
  animalFaceFilterSettings?: AnimalFaceFilterSettingsMap;
  filterDebugEnabled?: boolean;
  interactive?: boolean;
  mode?: StickerMode;
  selectedSticker?: SelectedSticker;
  stickers: PlacedSticker[];
  target?: StickerTarget;
  onCommit?: (
    id: string,
    initialSticker: PlacedSticker,
    kind: "move" | "resize",
  ) => void;
  onDelete?: (id: string) => void;
  onSelectAnimal?: (target: StickerTarget) => void;
  onSelectBackground?: (id: string) => void;
  onUpdate?: (
    id: string,
    patch: Partial<PlacedSticker>,
    committed?: boolean,
  ) => void;
};

const FACE_INFERENCE_INTERVAL_MS = { coarse: 48, fine: 32 } as const;
const TRACKING_HOLD_MS = 180;
const TRACKING_CLEAR_MS = 320;
// 필터 상태는 있는데 얼굴 추적이 이 시간 안에 시작되지 못하면 렌더 단계 실패로 보고합니다.
const TRACKING_STALL_WARN_MS = 3000;
const TRACKING_SNAP_DISTANCE = 8;
const TRACKING_SNAP_ROTATION = 18;
const TRACKING_SNAP_SCALE_RATIO = 0.22;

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
  const positionAlpha = Math.min(0.94, Math.max(0.66, 0.66 + movement * 0.055));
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
    brows: smoothPoint(previous.brows, next.brows, 0.64),
    center: smoothPoint(previous.center, next.center, positionAlpha),
    centerX: previous.centerX + (next.centerX - previous.centerX) * positionAlpha,
    centerY: previous.centerY + (next.centerY - previous.centerY) * positionAlpha,
    cheek: smoothPoint(previous.cheek, next.cheek),
    confidence: next.confidence,
    debugLandmarks: next.debugLandmarks,
    eyes: smoothPoint(previous.eyes, next.eyes),
    faceHeight:
      previous.faceHeight + (next.faceHeight - previous.faceHeight) * 0.58,
    faceWidth:
      previous.faceWidth + (next.faceWidth - previous.faceWidth) * 0.58,
    faceWidthPixels:
      previous.faceWidthPixels +
      (next.faceWidthPixels - previous.faceWidthPixels) * 0.62,
    forehead: smoothPoint(previous.forehead, next.forehead),
    geometry: next.geometry,
    height: previous.height + (next.height - previous.height) * 0.42,
    leftCheek: smoothPoint(previous.leftCheek, next.leftCheek, positionAlpha),
    leftEye: smoothPoint(previous.leftEye, next.leftEye),
    leftFaceEdge: smoothPoint(previous.leftFaceEdge, next.leftFaceEdge, positionAlpha),
    leftTemple: smoothPoint(previous.leftTemple, next.leftTemple, positionAlpha),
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
    pitch: previous.pitch + (next.pitch - previous.pitch) * 0.58,
    rightEye: smoothPoint(previous.rightEye, next.rightEye),
    rightCheek: smoothPoint(previous.rightCheek, next.rightCheek, positionAlpha),
    rightFaceEdge: smoothPoint(previous.rightFaceEdge, next.rightFaceEdge, positionAlpha),
    rightTemple: smoothPoint(previous.rightTemple, next.rightTemple, positionAlpha),
    roll: lerpAngle(previous.roll, next.roll, alpha),
    rotation: lerpAngle(previous.rotation, next.rotation, alpha),
    scale: previous.scale + (next.scale - previous.scale) * alpha,
    upperLip: smoothPoint(previous.upperLip, next.upperLip, Math.max(0.7, positionAlpha)),
    width: previous.width + (next.width - previous.width) * 0.58,
    yaw: previous.yaw + (next.yaw - previous.yaw) * 0.62,
  };
}

function shouldSnapTrackedFace(previous: TrackedFace, next: TrackedFace) {
  const centerDistance = Math.hypot(
    next.center.x - previous.center.x,
    next.center.y - previous.center.y,
  );
  const scaleRatio = Math.abs(next.faceWidthPixels - previous.faceWidthPixels)
    / Math.max(1, previous.faceWidthPixels);
  const rotationDelta = Math.abs(
    ((next.rotation - previous.rotation + 540) % 360) - 180,
  );

  return (
    centerDistance >= TRACKING_SNAP_DISTANCE ||
    scaleRatio >= TRACKING_SNAP_SCALE_RATIO ||
    rotationDelta >= TRACKING_SNAP_ROTATION
  );
}

function FilterDebugOverlay({
  face,
  inferenceFps,
  inferenceLatencyMs,
}: {
  face: TrackedFace | null;
  inferenceFps: number;
  inferenceLatencyMs: number;
}) {
  const geometry = face?.geometry;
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
          {[
            face.center,
            face.leftEye,
            face.rightEye,
            face.nose,
            face.leftCheek,
            face.rightCheek,
            face.leftTemple,
            face.rightTemple,
            face.leftFaceEdge,
            face.rightFaceEdge,
          ].map((point, index) => (
            <i
              className={`call-filter-debug-anchor is-${index}`}
              key={`anchor-${index}`}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
            />
          ))}
        </>
      )}
      <output className="call-filter-debug-readout">
        <b>FILTER DEBUG</b>
        <span>inference {inferenceFps} fps · {inferenceLatencyMs} ms</span>
        <span>delegate {getFaceLandmarkerDelegate()}</span>
        <span>face {face ? `${face.faceWidth.toFixed(1)}×${face.faceHeight.toFixed(1)}` : "—"}</span>
        <span>roll {face?.roll.toFixed(1) ?? "—"}°</span>
        <span>yaw {face?.yaw.toFixed(1) ?? "—"}°</span>
        <span>pitch {face?.pitch.toFixed(1) ?? "—"}°</span>
        <span>fit {geometry?.objectFit ?? "—"}</span>
        <span>crop {geometry ? `${geometry.cropOffsetX.toFixed(0)}, ${geometry.cropOffsetY.toFixed(0)}` : "—"}</span>
        <span>overlay {geometry ? `${geometry.overlayWidth.toFixed(0)}×${geometry.overlayHeight.toFixed(0)}` : "—"}</span>
        <span>mirror {geometry?.mirrored ? "yes" : "no"} · dpr {geometry?.devicePixelRatio ?? "—"}</span>
      </output>
    </div>
  );
}

export function StickerLayer({
  animalFaceFilterSettings = createDefaultAnimalFaceFilterSettings(),
  filterDebugEnabled = false,
  interactive = false,
  mode = "select",
  selectedSticker = null,
  stickers,
  target = "parent",
  onCommit,
  onDelete,
  onSelectAnimal,
  onSelectBackground,
  onUpdate,
}: StickerLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const layerStickersRef = useRef(stickers);
  const onUpdateRef = useRef(onUpdate);
  const [trackedFace, setTrackedFace] = useState<TrackedFace | null>(null);
  const trackedFaceRef = useRef<TrackedFace | null>(null);
  const [faceTrackingVisible, setFaceTrackingVisible] = useState(false);
  const [inferenceFps, setInferenceFps] = useState(0);
  const [inferenceLatencyMs, setInferenceLatencyMs] = useState(0);
  const [interactingStickerId, setInteractingStickerId] = useState<
    string | null
  >(null);
  const dragRef = useRef<{
    id: string;
    initialSticker: PlacedSticker;
    pointerId: number;
    startX: number;
    startY: number;
    initialOffsetX: number;
    initialOffsetY: number;
    width: number;
    height: number;
    minOffsetX: number;
    maxOffsetX: number;
    minOffsetY: number;
    maxOffsetY: number;
  } | null>(null);
  const resizeRef = useRef<{
    id: string;
    initialSticker: PlacedSticker;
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
  const schedulerWakeRef = useRef<(() => void) | null>(null);
  const faceTrackingRequested = filterDebugEnabled || stickers.some((sticker) =>
    isFaceStickerEffect(sticker.optionId),
  );
  layerStickersRef.current = stickers;
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    schedulerWakeRef.current?.();
    if (!faceTrackingRequested) return;

    // 얼굴 스티커가 있는데도 추적이 시작되지 못하면(비디오 미발견·추론 미실행 등)
    // 어떤 조건에서 막혔는지 남깁니다. 수신까지 됐지만 렌더에서 끊긴 경우를 드러냅니다.
    const stallTimer = window.setTimeout(() => {
      if (trackedFaceRef.current) return;
      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video") ??
        layer?.closest<HTMLElement>(".parent-call-video-tile") ?? null;
      const video = videoTile?.querySelector("video") ?? null;
      console.warn("[AnimalFilter][TrackStall]", {
        delegate: getFaceLandmarkerDelegate(),
        documentVisibility: document.visibilityState,
        hasVideoElement: Boolean(video),
        hasVideoTile: Boolean(videoTile),
        scheduler: getFaceInferenceSchedulerDiagnostics(),
        stalledForMs: TRACKING_STALL_WARN_MS,
        stickerCount: layerStickersRef.current.length,
        targetRole: target,
        timestamp: Date.now(),
        videoPaused: video?.paused ?? null,
        videoReadyState: video?.readyState ?? null,
        videoSlot: videoTile?.dataset.livekitVideoSlot ?? null,
      });
    }, TRACKING_STALL_WARN_MS);
    return () => window.clearTimeout(stallTimer);
  }, [faceTrackingRequested, target]);

  useEffect(() => {
    // 로컬/원격 영상은 서로 다른 얼굴을 담으므로 슬롯별 FaceLandmarker 인스턴스를 사용합니다.
    const videoSlotPoolKey = layerRef.current
      ?.closest<HTMLElement>(".call-sticker-video")
      ?.dataset.livekitVideoSlot;
    const releaseFaceLandmarker = retainFaceLandmarker(videoSlotPoolKey);
    let active = true;
    let legacyAnimationFrame = 0;
    let lastFaceRun = 0;
    let lastFaceVideoTime = -1;
    let lastFaceSeenAt = 0;
    let shouldSnapOnNextFace = false;
    let trackingEpisodeCount = 0;
    let fpsSampleStartedAt = performance.now();
    let inferenceCount = 0;
    let inferenceDurationTotal = 0;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const faceInferenceInterval = coarsePointer
      ? FACE_INFERENCE_INTERVAL_MS.coarse
      : FACE_INFERENCE_INTERVAL_MS.fine;
    if (PERF_MEASUREMENT_ENABLED) {
      registerFaceInferenceInterval(
        FACE_INFERENCE_SCHEDULER_MODE === "shared-round-robin"
          ? SHARED_FACE_INFERENCE_INTERVAL_MS
          : faceInferenceInterval,
      );
    }
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
        lastFaceRun = 0;
        lastFaceVideoTime = -1;
        shouldSnapOnNextFace = true;
        schedulerWakeRef.current?.();
      });
    if (layerRef.current) resizeObserver?.observe(layerRef.current);

    const readInferenceState = (now: number): {
      layer: HTMLDivElement | null;
      readiness: FaceInferenceReadiness;
      video: HTMLVideoElement | null;
    } => {
      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const video = videoTile?.querySelector("video") ?? null;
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
        console.info("[AnimalFilter][Track]", {
          phase: "released",
          reason: !shouldTrackFace
            ? "no-face-effect"
            : !video
              ? "video-missing"
              : video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
                ? "video-not-ready"
                : "document-hidden",
          targetRole: target,
          timestamp: Date.now(),
          videoSlot: videoSlotPoolKey ?? "default",
        });
        trackedFaceRef.current = null;
        setTrackedFace(null);
        setFaceTrackingVisible(false);
        lastFaceSeenAt = 0;
        shouldSnapOnNextFace = false;
      }

      if (
        !layer ||
        !video ||
        document.visibilityState !== "visible" ||
        !shouldTrackFace
      ) {
        return { layer, readiness: "inactive", video };
      }

      if (
        FACE_INFERENCE_SCHEDULER_MODE === "shared-round-robin" &&
        (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
          video.paused ||
          video.ended)
      ) {
        return { layer, readiness: "inactive", video };
      }

      if (
        activeStickerInteractionCount > 0 ||
        dragRef.current ||
        resizeRef.current ||
        (FACE_INFERENCE_SCHEDULER_MODE === "legacy" &&
          now - lastFaceRun < faceInferenceInterval) ||
        video.currentTime === lastFaceVideoTime
      ) {
        return { layer, readiness: "waiting", video };
      }

      return { layer, readiness: "ready", video };
    };

    const runFaceInference = async (now: number) => {
      if (!active) return false;
      const { layer, readiness, video } = readInferenceState(now);
      if (!layer || !video || readiness !== "ready") return false;

      lastFaceRun = now;
      lastFaceVideoTime = video.currentTime;
      const inferenceStartedAt = performance.now();
      const faceResult = await detectTrackedFace(
        video,
        layer,
        filterDebugEnabled,
        videoSlotPoolKey,
      )
        .then((value) => ({ status: "fulfilled" as const, value }))
        .catch(() => ({ status: "rejected" as const, value: null }));
      inferenceDurationTotal += performance.now() - inferenceStartedAt;
      inferenceCount += 1;

      if (
        active &&
        activeStickerInteractionCount === 0 &&
        !dragRef.current &&
        !resizeRef.current
      ) {
        const detectedAt = performance.now();
        const face = faceResult.status === "fulfilled" ? faceResult.value : null;
        if (face && face.confidence >= 0.5) {
          lastFaceSeenAt = detectedAt;
          const previousFace = trackedFaceRef.current;
          if (!previousFace) {
            // acquired/lost가 빠르게 반복되면(episode 증가) 두 영상이 추적을
            // 서로 망가뜨리는 상황을 의심할 수 있습니다.
            trackingEpisodeCount += 1;
            console.info("[AnimalFilter][Track]", {
              phase: "acquired",
              confidence: Number(face.confidence.toFixed(3)),
              episode: trackingEpisodeCount,
              targetRole: target,
              timestamp: Date.now(),
              videoSlot: videoSlotPoolKey ?? "default",
            });
          }
          const shouldSnap = Boolean(
            previousFace &&
            (shouldSnapOnNextFace || shouldSnapTrackedFace(previousFace, face)),
          );
          const smoothedFace = shouldSnap
            ? face
            : smoothTrackedFace(previousFace, face, 0.68);
          shouldSnapOnNextFace = false;
          trackedFaceRef.current = smoothedFace;
          setTrackedFace(smoothedFace);
          setFaceTrackingVisible(true);
        } else if (lastFaceSeenAt > 0) {
          shouldSnapOnNextFace = true;
          const missingFor = detectedAt - lastFaceSeenAt;
          if (missingFor >= TRACKING_HOLD_MS) setFaceTrackingVisible(false);
          if (missingFor >= TRACKING_CLEAR_MS) {
            if (trackedFaceRef.current) {
              console.info("[AnimalFilter][Track]", {
                phase: "lost",
                episode: trackingEpisodeCount,
                missingForMs: Math.round(missingFor),
                targetRole: target,
                timestamp: Date.now(),
                videoSlot: videoSlotPoolKey ?? "default",
              });
            }
            trackedFaceRef.current = null;
            setTrackedFace(null);
          }
        }

        if (detectedAt - fpsSampleStartedAt >= 1000) {
          setInferenceFps(
            Math.round((inferenceCount * 1000) / (detectedAt - fpsSampleStartedAt)),
          );
          setInferenceLatencyMs(
            Math.round(inferenceDurationTotal / Math.max(1, inferenceCount)),
          );
          fpsSampleStartedAt = detectedAt;
          inferenceCount = 0;
          inferenceDurationTotal = 0;
        }
      }

      return true;
    };

    let unregisterScheduler: (() => void) | null = null;
    let wakeScheduler: (() => void) | null = null;
    let mediaMutationObserver: MutationObserver | null = null;
    let observedVideo: HTMLVideoElement | null = null;
    const mediaWakeEvents = [
      "canplay",
      "emptied",
      "ended",
      "loadeddata",
      "pause",
      "play",
      "playing",
      "timeupdate",
    ] as const;
    const wake = () => wakeScheduler?.();
    const syncObservedVideo = () => {
      const nextVideo = layerRef.current
        ?.closest<HTMLElement>(".call-sticker-video")
        ?.querySelector("video") ?? null;
      if (nextVideo === observedVideo) return;
      if (observedVideo) {
        mediaWakeEvents.forEach((eventName) =>
          observedVideo?.removeEventListener(eventName, wake),
        );
      }
      observedVideo = nextVideo;
      lastFaceRun = 0;
      lastFaceVideoTime = -1;
      lastFaceSeenAt = 0;
      shouldSnapOnNextFace = true;
      trackedFaceRef.current = null;
      setTrackedFace(null);
      setFaceTrackingVisible(false);
      if (observedVideo) {
        mediaWakeEvents.forEach((eventName) =>
          observedVideo?.addEventListener(eventName, wake),
        );
      }
      wake();
    };

    if (FACE_INFERENCE_SCHEDULER_MODE === "shared-round-robin") {
      const layer = layerRef.current;
      const videoTile = layer?.closest<HTMLElement>(".call-sticker-video");
      const source = videoTile?.dataset.livekitVideoSlot ?? "unknown";
      const registration = registerFaceInferenceParticipant({
        source,
        getReadiness: (now) => readInferenceState(now).readiness,
        execute: runFaceInference,
      });
      unregisterScheduler = registration.unregister;
      wakeScheduler = registration.wake;
      schedulerWakeRef.current = registration.wake;

      if (videoTile && typeof MutationObserver !== "undefined") {
        const videoSurface = videoTile.querySelector<HTMLElement>(
          ".livekit-video-surface",
        );
        mediaMutationObserver = new MutationObserver(() => {
          syncObservedVideo();
          wake();
        });
        mediaMutationObserver.observe(videoSurface ?? videoTile, {
          childList: true,
          subtree: true,
        });
      }
      syncObservedVideo();
      document.addEventListener("visibilitychange", wake);
    } else {
      const trackFilters = async (now: number) => {
        if (!active) return;
        await runFaceInference(now);
        if (active) {
          legacyAnimationFrame = window.requestAnimationFrame(trackFilters);
        }
      };
      legacyAnimationFrame = window.requestAnimationFrame(trackFilters);
    }

    return () => {
      active = false;
      if (legacyAnimationFrame) {
        window.cancelAnimationFrame(legacyAnimationFrame);
      }
      unregisterScheduler?.();
      if (schedulerWakeRef.current === wakeScheduler) {
        schedulerWakeRef.current = null;
      }
      document.removeEventListener("visibilitychange", wake);
      mediaMutationObserver?.disconnect();
      if (observedVideo) {
        mediaWakeEvents.forEach((eventName) =>
          observedVideo?.removeEventListener(eventName, wake),
        );
      }
      resizeObserver?.disconnect();
      trackedFaceRef.current = null;
      releaseFaceLandmarker();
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
    // 이동 한계는 생성 위치 기준 상대 거리(±36)가 아니라, 스티커의 절대
    // 중심(x + offset)이 레이어 모서리를 벗어나지 않는 범위로 계산합니다.
    const stickerRect = event.currentTarget.getBoundingClientRect();
    const halfWidthPct =
      (stickerRect.width / 2 / Math.max(1, layer.width)) * 100;
    const halfHeightPct =
      (stickerRect.height / 2 / Math.max(1, layer.height)) * 100;
    dragRef.current = {
      id: sticker.id,
      initialSticker: { ...sticker },
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      initialOffsetX: sticker.offsetX,
      initialOffsetY: sticker.offsetY,
      width: layer.width,
      height: layer.height,
      minOffsetX: Math.min(50, halfWidthPct) - sticker.x,
      maxOffsetX: Math.max(50, 100 - halfWidthPct) - sticker.x,
      minOffsetY: Math.min(50, halfHeightPct) - sticker.y,
      maxOffsetY: Math.max(50, 100 - halfHeightPct) - sticker.y,
    };
    beginStickerInteraction();
    setInteractingStickerId(sticker.id);
    onSelectBackground?.(sticker.id);
  };

  const moveSticker = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onUpdate) return;
    event.preventDefault();
    event.stopPropagation();
    const deltaX = ((event.clientX - drag.startX) / drag.width) * 100;
    const deltaY = ((event.clientY - drag.startY) / drag.height) * 100;
    queueInteractionUpdate(drag.id, {
      offsetX: Math.min(
        drag.maxOffsetX,
        Math.max(drag.minOffsetX, drag.initialOffsetX + deltaX),
      ),
      offsetY: Math.min(
        drag.maxOffsetY,
        Math.max(drag.minOffsetY, drag.initialOffsetY + deltaY),
      ),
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
    onCommit?.(drag.id, drag.initialSticker, "move");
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
      initialSticker: { ...sticker },
      pointerId: event.pointerId,
      initialSize: sticker.size,
      startX: event.clientX,
      startY: event.clientY,
    };
    beginStickerInteraction();
    setInteractingStickerId(sticker.id);
    onSelectBackground?.(sticker.id);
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
    onCommit?.(resize.id, resize.initialSticker, "resize");
  };

  const activeAnimalSticker = [...stickers]
    .reverse()
    .find((sticker) => isAnimalFilter(sticker.optionId));
  const activeAnimalId =
    activeAnimalSticker && isAnimalFilterId(activeAnimalSticker.optionId)
      ? activeAnimalSticker.optionId
      : null;
  const activeAnimalStickerId = activeAnimalSticker?.id ?? null;
  const animalFilterVisible = Boolean(
    activeAnimalStickerId && activeAnimalId && trackedFace && faceTrackingVisible,
  );
  useEffect(() => {
    if (!animalFilterVisible || !activeAnimalStickerId || !activeAnimalId) return;

    const layer = layerRef.current;
    const videoTile = layer?.closest<HTMLElement>(".call-sticker-video") ??
      layer?.closest<HTMLElement>(".parent-call-video-tile") ?? null;
    const video = videoTile?.querySelector("video") ?? null;
    const videoSurface = video?.closest<HTMLElement>(
      ".livekit-video-surface",
    ) ?? null;

    console.info("[AnimalFilter][Render]", {
      canvasElement: null,
      overlayElement: layer,
      renderer: "dom-overlay",
      stickerId: activeAnimalStickerId,
      stickerOptionId: activeAnimalId,
      targetParticipantIdentity:
        videoSurface?.dataset.participantIdentity ?? null,
      targetRole: target,
      timestamp: Date.now(),
      videoElement: video,
      videoSlot:
        videoTile?.dataset.livekitVideoSlot ??
        videoSurface?.dataset.livekitVideoSlot ?? null,
    });
  }, [activeAnimalId, activeAnimalStickerId, animalFilterVisible, target]);
  const animalSelected =
    selectedSticker?.category === "animal" &&
    selectedSticker.faceTarget === target;
  // 팔레트에서 스티커를 고른 상태여도 배치된 필터를 클릭하면 편집 영역이 열립니다.
  const animalSelectable = Boolean(onSelectAnimal);

  return (
    <div className={`call-sticker-layer is-${mode}-mode`} ref={layerRef}>
      {filterDebugEnabled && (
        <FilterDebugOverlay
          face={trackedFace}
          inferenceFps={inferenceFps}
          inferenceLatencyMs={inferenceLatencyMs}
        />
      )}
      {activeAnimalSticker && activeAnimalId && trackedFace && (
        <AnimalFaceFilterVisual
          animalId={activeAnimalId}
          face={trackedFace}
          settings={animalFaceFilterSettings[activeAnimalId]}
          stickerScale={activeAnimalSticker.size}
          visible={faceTrackingVisible}
        />
      )}
      {activeAnimalSticker && trackedFace && faceTrackingVisible && (
        <div
          aria-label={`${activeAnimalSticker.emoji} 동물 얼굴 스티커${animalSelected ? ", 선택됨" : ""}`}
          aria-pressed={animalSelected}
          className={`call-animal-filter-hit-target${animalSelectable ? " is-selectable" : ""}${animalSelected ? " is-selected" : ""}`}
          data-sticker-interactive={animalSelectable ? "animal" : undefined}
          onClick={(event) => {
            if (!animalSelectable) return;
            event.stopPropagation();
            onSelectAnimal?.(target);
          }}
          onKeyDown={(event) => {
            if (!animalSelectable) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              onSelectAnimal?.(target);
            } else if (
              (event.key === "Delete" || event.key === "Backspace") &&
              animalSelected
            ) {
              event.preventDefault();
              event.stopPropagation();
              onDelete?.(activeAnimalSticker.id);
            }
          }}
          onPointerDown={(event) => event.stopPropagation()}
          role="button"
          style={{
            height: `${Math.max(18, trackedFace.faceHeight * 1.35)}%`,
            left: `${trackedFace.center.x}%`,
            top: `${trackedFace.center.y}%`,
            width: `${Math.max(18, trackedFace.faceWidth * 1.35)}%`,
          }}
          tabIndex={animalSelectable ? 0 : -1}
        >
          {animalSelected && onDelete && (
            <button
              aria-label="동물 얼굴 스티커 삭제"
              className="call-sticker-handle is-delete"
              data-sticker-remove="animal"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onDelete(activeAnimalSticker.id);
              }}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
              }}
              title="동물 얼굴 스티커 삭제"
              type="button"
            >
              ×
            </button>
          )}
          {animalSelected && interactive && onUpdate && (
            <button
              aria-label="동물 얼굴 스티커 크기 조절"
              className="call-sticker-handle is-resize"
              onKeyDown={(event) => {
                const grows =
                  event.key === "ArrowRight" || event.key === "ArrowUp";
                const shrinks =
                  event.key === "ArrowLeft" || event.key === "ArrowDown";
                if (!grows && !shrinks) return;
                event.preventDefault();
                event.stopPropagation();
                onUpdate(
                  activeAnimalSticker.id,
                  {
                    size: Math.min(
                      2.2,
                      Math.max(
                        0.5,
                        activeAnimalSticker.size + (grows ? 0.1 : -0.1),
                      ),
                    ),
                  },
                  true,
                );
              }}
              onPointerCancel={stopResize}
              onPointerDown={(event) =>
                startResize(event, activeAnimalSticker)
              }
              onLostPointerCapture={stopResize}
              onPointerMove={resizeSticker}
              onPointerUp={stopResize}
              title="드래그해서 동물 얼굴 스티커 크기 조절"
              type="button"
            >
              <span aria-hidden="true">↘</span>
            </button>
          )}
        </div>
      )}
      {stickers.map((sticker) => {
        if (isAnimalFilter(sticker.optionId)) return null;
        const selected =
          selectedSticker?.category === "background" &&
          sticker.id === selectedSticker.stickerId;
        const canDelete = selected && Boolean(onDelete);
        const canResize = interactive && selected && Boolean(onUpdate);
        const x = sticker.x + sticker.offsetX;
        const y = sticker.y + sticker.offsetY;
        return (
          <div
            aria-label={`${sticker.emoji} 스티커${selected ? ", 선택됨" : ""}`}
            aria-pressed={selected}
            className={`call-placed-sticker has-effect is-${sticker.optionId}${selected ? " is-selected" : ""}${interactingStickerId === sticker.id ? " is-interacting" : ""}`}
            data-face-anchor={sticker.anchor}
            data-sticker-effect={sticker.optionId}
            data-sticker-interactive="background"
            data-placed-sticker={sticker.id}
            key={sticker.id}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelectBackground?.(sticker.id);
              } else if ((event.key === "Delete" || event.key === "Backspace") && selected) {
                event.preventDefault();
                onDelete?.(sticker.id);
              }
            }}
            onClick={(event) => {
              event.stopPropagation();
              onSelectBackground?.(sticker.id);
            }}
            onPointerCancel={stopDrag}
            onPointerDown={(event) => {
              event.stopPropagation();
              startDrag(event, sticker);
            }}
            onLostPointerCapture={stopDrag}
            onPointerMove={moveSticker}
            onPointerUp={stopDrag}
            style={{
              "--sticker-scale": sticker.size,
              "--sticker-rotation": "0deg",
              left: `${x}%`,
              top: `${y}%`,
            } as CSSProperties}
            role="button"
            tabIndex={0}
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
                data-sticker-remove="background"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onDelete?.(sticker.id);
                }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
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
