import {
  useConnectionQualityIndicator,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
} from "@livekit/components-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import {
  ConnectionState,
  RoomEvent,
  type RemoteParticipant,
} from "livekit-client";
import {
  getCallRoomTiming,
  type CallRole,
  type CallRoomSession,
  type CallTiming,
  type DrawingSaveResult,
} from "../api/callRooms";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import drawingIcon from "../assets/parent-video-call/drawing-feature.svg";
import endCallIcon from "../assets/parent-video-call/end-call.svg";
import microphoneIcon from "../assets/parent-video-call/microphone.svg";
import parentProfileImage from "../assets/parent-video-call/parent-camera-off-profile.png";
import recommendationPetIcon from "../assets/parent-video-call/pet-feature.svg";
import resetAltIcon from "../assets/parent-video-call/reset-alt.svg";
import speakerIcon from "../assets/parent-video-call/speaker.svg";
import stickerIcon from "../assets/parent-video-call/sticker-feature.svg";
import conversationPet from "../assets/video-call/conversation-pet.webp";
import { ConfirmModal } from "../components/common/ConfirmModal";
import {
  DrawingBoard,
  type DrawingBoardHandle,
} from "../components/video-call/DrawingBoard";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import { LocalVideo } from "../components/video-call/LocalVideo";
import { ConnectionIndicator } from "../components/video-call/ConnectionIndicator";
import { MediaStatusBadge } from "../components/video-call/ParentMediaStatus";
import { PostCallFlow } from "../components/video-call/PostCallFlow";
import { RemoteVideo } from "../components/video-call/RemoteVideo";
import { PerformanceMeasurementPanel } from "../components/video-call/PerformanceMeasurementPanel";
import { PERF_MEASUREMENT_ENABLED } from "../components/video-call/performanceMeasurement";
import {
  useCameraToggle,
  type CameraTransition,
} from "../components/video-call/useCameraToggle";
import {
  useMicrophoneToggle,
  useRemoteMicrophoneEnabled,
} from "../components/video-call/useMicrophoneToggle";
import {
  isConnectionAvailable,
  resolveConnectionStatus,
  type ConnectionStatus,
} from "../components/video-call/connectionStatus";
import {
  CALL_LIFECYCLE_DATA_TOPIC,
  createCallEndRequestPayload,
  createCallEndedPayload,
  getCallEndSkipDiary,
  isCallEndRequestPayload,
  isCallEndedPayload,
} from "../components/video-call/callLifecycleChannel";
import {
  countStickersByTarget,
  getInteractingStickerId,
  normalizePlacedSticker,
  mergeSynchronizedSticker,
  reconcileStickerState,
  STICKER_DATA_TOPIC,
  STICKER_SYNC_PROTOCOL_VERSION,
  StickerLayer,
  StickerStudio,
  type PlacedSticker,
  type StickerReceiptStatus,
  type StickerSyncMessage,
  type StickerTarget,
} from "../components/video-call/StickerStudio";
import {
  createCommandId,
  createStickerHistoryAction,
  EMPTY_STICKER_HISTORY,
  recordStickerAction,
  redoStickerAction,
  undoStickerAction,
  type StickerActionKind,
  type StickerHistoryAction,
  type StickerHistoryState,
} from "../components/video-call/stickerHistory";
import { ROUTES } from "../constants/routes";
import { useConversationSuggestions } from "../hooks/useConversationSuggestions";
import "../styles/parent-video-call.css";
import type { ConversationSuggestion } from "../api/conversationSuggestions";
import {
  formatCallDuration,
  isCallTooShortForDiary,
  useCallDuration,
} from "../components/video-call/useCallDuration";

// 근거 문장은 .conversation-pet-evidence에서 2줄로 clamp된다. 인용이 길면
// 뒤에 붙는 "라고 말했어요."까지 같이 잘려서 문장이 끊긴 것처럼 보이므로,
// 인용만 미리 줄여 문장 끝이 항상 남게 한다.
const EVIDENCE_QUOTE_MAX_LENGTH = 40;

function truncateEvidenceQuote(text: string) {
  const compact = text.trim().replace(/\s+/g, " ");
  if (compact.length <= EVIDENCE_QUOTE_MAX_LENGTH) return compact;
  return `${compact.slice(0, EVIDENCE_QUOTE_MAX_LENGTH - 1)}…`;
}

type CallMode = "call" | "drawing" | "stickers";
type CallModeVersion = {
  revision: number;
  source: CallRole;
};
type CallModeMessage =
  | { type: "mode-request" }
  | {
      type: "mode";
      mode: CallMode;
      revision?: number;
      source?: CallRole;
    };

const CALL_MODE_DATA_TOPIC = "callmebaby-call-mode";
const CALL_PROFILE_DATA_TOPIC = "callmebaby-call-profile";
const STICKER_ACTION_KINDS = new Set<StickerActionKind>([
  "add",
  "delete",
  "move",
  "resize",
  "replace-filter",
  "replace-background",
  "clear-all",
]);

// 스티커 토픽으로 들어온 해석 불가/미지원 패킷을 조용히 버리지 않되,
// 반복 유입(구버전 클라이언트·다른 기능의 레거시 패킷)으로 콘솔이 잠기지 않게 제한합니다.
let stickerPayloadErrorCount = 0;
let stickerForeignMessageCount = 0;

function shouldLogThrottled(occurrence: number) {
  return occurrence <= 5 || occurrence % 25 === 0;
}

type CallProfileMessage = {
  type: "child-profile";
  profileImage: string | null;
};

function isCallMode(value: unknown): value is CallMode {
  return value === "call" || value === "drawing" || value === "stickers";
}

function isNewerModeVersion(
  next: CallModeVersion,
  current: CallModeVersion,
) {
  return (
    next.revision > current.revision ||
    (next.revision === current.revision &&
      next.source === "PARENT" &&
      current.source === "CHILD")
  );
}

type ParentVideoCallPageProps = {
  session?: CallRoomSession;
  childName?: string;
  childProfileImage?: string | null;
  onBeforeEnd?: () => Promise<void>;
  onEnd?: () => void;
  onViewDiary?: () => void;
  onError?: (error: Error) => void;
};

type ControlButtonProps = {
  active?: boolean;
  ariaDisabled?: boolean;
  controlClassName?: string;
  danger?: boolean;
  feature?: boolean;
  icon: string;
  iconClassName?: string;
  label: string;
  onClick: () => void;
  status?: string;
  toggle?: boolean;
  visibleLabel?: string;
};

function CallControlButton({
  active = true,
  ariaDisabled = false,
  controlClassName = "",
  danger = false,
  feature = false,
  icon,
  iconClassName,
  label,
  onClick,
  status,
  toggle = true,
  visibleLabel,
}: ControlButtonProps) {
  const isToggle = (toggle || feature) && !danger;
  const tooltip = `${label}${status ? ` · ${status}` : ""}`;

  return (
    <button
      aria-disabled={ariaDisabled}
      aria-label={tooltip}
      aria-pressed={isToggle ? active : undefined}
      className={`parent-call-control${controlClassName ? ` ${controlClassName}` : ""}${feature ? " is-feature" : ""}${active && !danger ? " is-active" : ""}${isToggle && !active ? " is-off" : ""}${danger ? " is-danger" : ""}${!toggle && !danger && !feature ? " is-action" : ""}${ariaDisabled ? " is-pending" : ""}`}
      onClick={onClick}
      title={tooltip}
      type="button"
    >
      <span className="parent-call-control-icon">
        <img alt="" className={iconClassName} src={icon} />
      </span>
      {visibleLabel && (
        <span className="parent-call-control-label">{visibleLabel}</span>
      )}
      <span aria-hidden="true" className="parent-call-control-tooltip" role="tooltip">
        {tooltip}
      </span>
    </button>
  );
}

const INACTIVE_CALL_TIMING: CallTiming = {
  startedAt: null,
  endedAt: null,
  elapsedSeconds: 0,
  serverNow: "1970-01-01T00:00:00Z",
};

export function ParentVideoCallPage({
  session,
  childName = "아이",
  childProfileImage = null,
  onBeforeEnd,
  onEnd,
  onViewDiary,
  onError,
}: ParentVideoCallPageProps) {
  if (session && session.participantRole !== "PARENT") {
    return (
      <div className="role-call-error" role="alert">
        <strong>부모 통화 권한을 확인할 수 없어요.</strong>
        <span>통화방을 다시 만들어 주세요.</span>
        {onEnd && <button onClick={onEnd} type="button">통화방 나가기</button>}
      </div>
    );
  }

  return (
    <LiveKitRoomProvider
      callRoomId={session?.callRoomId}
      connect={Boolean(session)}
      livekitToken={session?.livekitToken ?? ""}
      livekitUrl={session?.livekitUrl ?? ""}
      onError={onError}
      role="PARENT"
    >
      <ParentVideoCallExperience
        callRoomId={session?.callRoomId}
        childId={session?.childId}
        childName={childName}
        childProfileImage={childProfileImage}
        onBeforeEnd={onBeforeEnd}
        onEnd={onEnd}
        onViewDiary={onViewDiary}
        onError={onError}
        onResyncTiming={
          session
            ? () => getCallRoomTiming(session.callRoomId)
            : undefined
        }
        timing={session ?? INACTIVE_CALL_TIMING}
        viewerRole="PARENT"
      />
    </LiveKitRoomProvider>
  );
}

export type ParentVideoCallExperienceProps = Omit<
  ParentVideoCallPageProps,
  "session"
> & {
  callRoomId?: number;
  childId?: number;
  parentName?: string;
  timing: CallTiming;
  onResyncTiming?: () => Promise<CallTiming>;
  viewerRole?: CallRole;
};

export function ParentVideoCallExperience({
  callRoomId,
  childId,
  childName = "아이",
  childProfileImage = null,
  onBeforeEnd,
  onEnd,
  onViewDiary,
  onError,
  onResyncTiming,
  parentName = "부모님",
  timing,
  viewerRole = "PARENT",
}: ParentVideoCallExperienceProps) {
  const navigate = useNavigate();
  const room = useRoomContext();
  const microphone = useMicrophoneToggle();
  const camera = useCameraToggle();
  const { localParticipant } = useLocalParticipant();
  const remoteParticipants = useRemoteParticipants();
  const { quality } = useConnectionQualityIndicator({
    participant: localParticipant,
  });
  const [roomConnectionState, setRoomConnectionState] = useState(room.state);
  const [connectionRecovered, setConnectionRecovered] = useState(false);
  const activeChildName = childName.trim() || "아이";
  const isParentViewer = viewerRole === "PARENT";
  const remoteName = isParentViewer ? activeChildName : parentName.trim() || "부모님";
  const remoteTarget: StickerTarget = isParentViewer ? "child" : "parent";
  const localTarget: StickerTarget = isParentViewer ? "parent" : "child";
  const [sharedChildProfileImage, setSharedChildProfileImage] = useState(
    childProfileImage,
  );
  const remoteProfileImage = isParentViewer
    ? sharedChildProfileImage
    : parentProfileImage;
  const localProfileImage = isParentViewer
    ? parentProfileImage
    : sharedChildProfileImage;
  const { duration, resyncDuration } = useCallDuration({
    timing,
    resync: onResyncTiming,
    resyncOnMount: isParentViewer,
  });
  const [isSpeakerEnabled, setIsSpeakerEnabled] = useState(true);
  const [mode, setMode] = useState<CallMode>("call");
  const [petOpen, setPetOpen] = useState(false);
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [stickerHistory, setStickerHistory] = useState<StickerHistoryState>(
    EMPTY_STICKER_HISTORY,
  );
  const stickerCounts = countStickersByTarget(stickers);
  const appliedStickerCount =
    stickerCounts.parent.total + stickerCounts.child.total;
  const [endCallPending, setEndCallPending] = useState(false);
  const [endCallSkipsDiary, setEndCallSkipsDiary] = useState(false);
  const [endingCall, setEndingCall] = useState(false);
  const [postCallOpen, setPostCallOpen] = useState(false);
  const [finalSaveRetryNeeded, setFinalSaveRetryNeeded] = useState(false);
  const [savedDrawing, setSavedDrawing] = useState<DrawingSaveResult | null>(
    null,
  );
  const [announcement, setAnnouncement] = useState("");
  const [drawingToolbarHost, setDrawingToolbarHost] = useState<HTMLDivElement | null>(null);
  const modeRef = useRef<CallMode>("call");
  const modeVersionRef = useRef<CallModeVersion>({
    revision: 0,
    source: "PARENT",
  });
  const callFinishStartedRef = useRef(false);
  const hadStableConnectionRef = useRef(false);
  const interruptionObservedRef = useRef(false);
  const stickersRef = useRef<PlacedSticker[]>([]);
  const stickerHistoryRef = useRef<StickerHistoryState>(EMPTY_STICKER_HISTORY);
  const processedStickerCommandIdsRef = useRef(new Set<string>());
  const processedStickerCommandOrderRef = useRef<string[]>([]);
  const drawingBoardRef = useRef<DrawingBoardHandle>(null);
  const callLayoutRef = useRef<HTMLElement | null>(null);
  const remoteTileRef = useRef<HTMLDivElement | null>(null);
  const isMicEnabled = microphone.enabled;
  const isCameraEnabled = camera.enabled;
  const remoteMicrophoneOn = useRemoteMicrophoneEnabled(
    remoteParticipants[0]?.identity,
  );
  const remoteCameraEnabled =
    remoteParticipants[0]?.isCameraEnabled ?? true;
  const {
    currentSuggestion,
    loading: suggestionLoading,
    acting: suggestionActing,
    error: suggestionError,
    exposeSuggestion,
    decideSuggestion,
  } = useConversationSuggestions(callRoomId, isParentViewer);
  const remoteConnectionQualities = remoteParticipants.map(
    (participant) => participant.connectionQuality,
  );
  const connectionAvailable = isConnectionAvailable({
    localQuality: quality,
    remoteQualities: remoteConnectionQualities,
    roomState: roomConnectionState,
  });
  const connectionStatus = resolveConnectionStatus({
    localQuality: quality,
    recovered: connectionRecovered,
    remoteQualities: remoteConnectionQualities,
    roomState: roomConnectionState,
  });

  useEffect(() => {
    const handleConnectionStateChanged = (state: ConnectionState) => {
      setRoomConnectionState(state);
      console.info("[AnimalFilter][Room]", {
        callRoomId: callRoomId ?? null,
        roomName: room.name || null,
        connectionState: state,
        viewerRole,
        localParticipantIdentity: room.localParticipant.identity || null,
        remoteParticipantIdentities: [...room.remoteParticipants.keys()],
        canPublishData:
          room.localParticipant.permissions?.canPublishData ?? null,
        timestamp: Date.now(),
      });
    };

    setRoomConnectionState(room.state);
    handleConnectionStateChanged(room.state);
    room.on(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
    return () => {
      room.off(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
    };
  }, [callRoomId, room, viewerRole]);

  useEffect(() => {
    const handleReconnected = () => {
      void resyncDuration();
    };
    room.on(RoomEvent.Reconnected, handleReconnected);
    return () => {
      room.off(RoomEvent.Reconnected, handleReconnected);
    };
  }, [resyncDuration, room]);

  useEffect(() => {
    if (!connectionAvailable) {
      setConnectionRecovered(false);
      if (hadStableConnectionRef.current) {
        interruptionObservedRef.current = true;
      }
      return;
    }

    if (
      hadStableConnectionRef.current &&
      interruptionObservedRef.current
    ) {
      interruptionObservedRef.current = false;
      setConnectionRecovered(true);
      const restoredMessageTimer = window.setTimeout(() => {
        setConnectionRecovered(false);
      }, 3000);
      return () => window.clearTimeout(restoredMessageTimer);
    }

    hadStableConnectionRef.current = true;
  }, [connectionAvailable]);

  useEffect(() => {
    setSharedChildProfileImage(childProfileImage);
  }, [childProfileImage]);

  // 현재 추천 노출 기록
  useEffect(() => {
    if (!petOpen || !currentSuggestion) return;
    void exposeSuggestion(currentSuggestion).catch(() => undefined);
  }, [currentSuggestion, exposeSuggestion, petOpen]);

  useEffect(() => {
    const sendChildProfile = () => {
      if (!isParentViewer || !childProfileImage) return;

      const message: CallProfileMessage = {
        type: "child-profile",
        profileImage: childProfileImage,
      };
      const payload = new TextEncoder().encode(JSON.stringify(message));
      void room.localParticipant
        .publishData(payload, {
          reliable: true,
          topic: CALL_PROFILE_DATA_TOPIC,
        })
        .catch(() => {
          // 아이가 다시 연결되면 아래 동기화 이벤트에서 프로필을 재전송합니다.
        });
    };

    const handleProfileData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (isParentViewer || topic !== CALL_PROFILE_DATA_TOPIC) return;

      try {
        const message = JSON.parse(
          new TextDecoder().decode(payload),
        ) as Partial<CallProfileMessage>;
        if (
          message.type === "child-profile" &&
          typeof message.profileImage === "string" &&
          message.profileImage.length > 0
        ) {
          setSharedChildProfileImage(message.profileImage);
        }
      } catch {
        // 알 수 없는 프로필 메시지는 무시합니다.
      }
    };

    room.on(RoomEvent.DataReceived, handleProfileData);
    room.on(RoomEvent.Connected, sendChildProfile);
    room.on(RoomEvent.ParticipantConnected, sendChildProfile);
    room.on(RoomEvent.Reconnected, sendChildProfile);
    const retryTimers = isParentViewer
      ? [0, 400, 1200].map((delay) =>
          window.setTimeout(sendChildProfile, delay),
        )
      : [];

    return () => {
      retryTimers.forEach((timer) => window.clearTimeout(timer));
      room.off(RoomEvent.DataReceived, handleProfileData);
      room.off(RoomEvent.Connected, sendChildProfile);
      room.off(RoomEvent.ParticipantConnected, sendChildProfile);
      room.off(RoomEvent.Reconnected, sendChildProfile);
    };
  }, [childProfileImage, isParentViewer, room]);

  const sendModeMessage = useCallback(
    (message: CallModeMessage) => {
      const payload = new TextEncoder().encode(JSON.stringify(message));
      void room.localParticipant
        .publishData(payload, {
          reliable: true,
          topic: CALL_MODE_DATA_TOPIC,
        })
        .catch(() => {
          // 연결 전 미리보기에서는 로컬 모드만 변경합니다.
        });
    },
    [room],
  );

  const replaceStickers = useCallback((next: PlacedSticker[]) => {
    stickersRef.current = next;
    setStickers(next);
  }, []);

  const replaceStickerHistory = useCallback((next: StickerHistoryState) => {
    stickerHistoryRef.current = next;
    setStickerHistory(next);
  }, []);

  const rememberStickerCommand = useCallback((commandId: string) => {
    if (processedStickerCommandIdsRef.current.has(commandId)) return false;
    processedStickerCommandIdsRef.current.add(commandId);
    processedStickerCommandOrderRef.current.push(commandId);
    if (processedStickerCommandOrderRef.current.length > 128) {
      const expired = processedStickerCommandOrderRef.current.shift();
      if (expired) processedStickerCommandIdsRef.current.delete(expired);
    }
    return true;
  }, []);

  const applyMode = useCallback((nextMode: CallMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const sendCurrentMode = useCallback(() => {
    sendModeMessage({
      type: "mode",
      mode: modeRef.current,
      revision: modeVersionRef.current.revision,
      source: modeVersionRef.current.source,
    });
  }, [sendModeMessage]);

  const changeSharedMode = useCallback(
    (nextMode: CallMode) => {
      const nextVersion: CallModeVersion = {
        revision: modeVersionRef.current.revision + 1,
        source: viewerRole,
      };
      modeVersionRef.current = nextVersion;
      applyMode(nextMode);
      sendModeMessage({
        type: "mode",
        mode: nextMode,
        revision: nextVersion.revision,
        source: nextVersion.source,
      });
    },
    [applyMode, sendModeMessage, viewerRole],
  );

  useEffect(() => {
    const handleModeData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== CALL_MODE_DATA_TOPIC) return;

      try {
        const message = JSON.parse(
          new TextDecoder().decode(payload),
        ) as CallModeMessage;
        if (message.type === "mode" && isCallMode(message.mode)) {
          if (
            typeof message.revision === "number" &&
            (message.source === "PARENT" || message.source === "CHILD")
          ) {
            const nextVersion = {
              revision: message.revision,
              source: message.source,
            };
            if (!isNewerModeVersion(nextVersion, modeVersionRef.current)) {
              return;
            }
            modeVersionRef.current = nextVersion;
          } else {
            modeVersionRef.current = {
              revision: modeVersionRef.current.revision + 1,
              source: isParentViewer ? "CHILD" : "PARENT",
            };
          }
          applyMode(message.mode);
          return;
        }
        if (message.type === "mode-request" && isParentViewer) {
          sendCurrentMode();
        }
      } catch {
        // 다른 버전의 클라이언트가 보낸 패킷은 무시합니다.
      }
    };

    const synchronizeMode = () => {
      if (isParentViewer) {
        sendCurrentMode();
        return;
      }

      if (
        modeVersionRef.current.revision > 0 &&
        modeVersionRef.current.source === "CHILD"
      ) {
        sendCurrentMode();
      }
      sendModeMessage({ type: "mode-request" });
    };

    room.on(RoomEvent.DataReceived, handleModeData);
    room.on(RoomEvent.Connected, synchronizeMode);
    room.on(RoomEvent.ParticipantConnected, synchronizeMode);
    room.on(RoomEvent.Reconnected, synchronizeMode);
    const retryTimers = [0, 350, 1200].map((delay) =>
      window.setTimeout(synchronizeMode, delay),
    );
    return () => {
      retryTimers.forEach((timer) => window.clearTimeout(timer));
      room.off(RoomEvent.DataReceived, handleModeData);
      room.off(RoomEvent.Connected, synchronizeMode);
      room.off(RoomEvent.ParticipantConnected, synchronizeMode);
      room.off(RoomEvent.Reconnected, synchronizeMode);
    };
  }, [
    applyMode,
    isParentViewer,
    room,
    sendCurrentMode,
    sendModeMessage,
  ]);

  const sendStickerMessage = useCallback(
    (
      message: StickerSyncMessage,
      reliable = true,
      logContext?: Record<string, unknown>,
    ) => {
      const payload = new TextEncoder().encode(
        JSON.stringify({ ...message, v: STICKER_SYNC_PROTOCOL_VERSION }),
      );
      const sticker = message.type === "sticker" ? message.sticker : null;
      const stateStickers =
        message.type === "sticker-state" ? message.stickers : null;
      const eventId = sticker?.id ??
        (message.type === "sticker-delete"
          ? message.stickerId
          : message.type === "sticker-receipt"
            ? message.eventId
            : message.type === "sticker-action"
              ? message.action.actionId
              : message.type === "sticker-history-command"
                ? message.commandId
            : null);
      const action = message.type === "sticker"
        ? "apply-or-update"
        : message.type === "sticker-delete"
          ? "remove"
          : message.type === "sticker-receipt"
            ? "receipt"
            : message.type === "sticker-action"
              ? message.action.kind
              : message.type === "sticker-history-command"
                ? message.direction
            : message.type;

      console.info("[AnimalFilter][Send]", {
        action,
        callRoomId: callRoomId ?? null,
        canPublishData:
          room.localParticipant.permissions?.canPublishData ?? null,
        connectionState: room.state,
        eventId,
        messageType: message.type,
        reliable,
        roomName: room.name || null,
        senderParticipantIdentity: room.localParticipant.identity || null,
        stickerId: sticker?.id ??
          (message.type === "sticker-delete" ? message.stickerId : null),
        stickerOptionId: sticker?.optionId ?? null,
        targetRole: sticker?.target ??
          ("participant" in message
            ? message.participant
            : message.type === "sticker-receipt"
              ? message.receiverRole
              : null),
        timestamp: Date.now(),
        topic: STICKER_DATA_TOPIC,
        // 상태 방송이 무엇을 실어 보냈는지 남겨, 수신 측에서 스티커가
        // 사라졌을 때 어느 상태 방송이 지웠는지 대조할 수 있게 합니다.
        ...(stateStickers
          ? {
              stickerCountsByTarget: countStickersByTarget(stateStickers),
              stickerIds: stateStickers.map(({ id }) => id),
              stickersCount: stateStickers.length,
            }
          : {}),
        ...(message.type === "sticker-receipt"
          ? {
              receiptReason: message.reason ?? null,
              receiptRefType: message.refType,
              receiptStatus: message.status,
            }
          : {}),
        ...logContext,
      });

      void room.localParticipant
        .publishData(payload, {
          reliable,
          topic: STICKER_DATA_TOPIC,
        })
        .then(() => {
          console.info("[AnimalFilter][Send]", {
            callRoomId: callRoomId ?? null,
            eventId,
            messageType: message.type,
            publishDataResolved: true,
            roomName: room.name || null,
            timestamp: Date.now(),
          });
        })
        .catch((error: unknown) => {
          console.error("[AnimalFilter][Send]", {
            callRoomId: callRoomId ?? null,
            canPublishData:
              room.localParticipant.permissions?.canPublishData ?? null,
            connectionState: room.state,
            error,
            eventId,
            messageType: message.type,
            publishDataResolved: false,
            roomName: room.name || null,
            timestamp: Date.now(),
          });
        });
    },
    [callRoomId, room],
  );

  const sendCurrentStickerState = useCallback(
    (trigger: string) => {
      sendStickerMessage(
        {
          type: "sticker-state",
          participant: localTarget,
          stickers: stickersRef.current,
        },
        true,
        { trigger },
      );
    },
    [localTarget, sendStickerMessage],
  );

  const applyStickerHistoryAction = useCallback(
    (action: StickerHistoryAction) => {
      if (!rememberStickerCommand(action.actionId)) return false;
      replaceStickerHistory(
        recordStickerAction(stickerHistoryRef.current, action),
      );
      replaceStickers(reconcileStickerState(action.after));
      return true;
    },
    [rememberStickerCommand, replaceStickerHistory, replaceStickers],
  );

  const commitStickerAction = useCallback(
    (
      kind: StickerActionKind,
      before: PlacedSticker[],
      after: PlacedSticker[],
    ) => {
      const action = createStickerHistoryAction(
        kind,
        reconcileStickerState(before),
        reconcileStickerState(after),
        createCommandId("sticker-action"),
      );
      applyStickerHistoryAction(action);
      sendStickerMessage({ type: "sticker-action", action }, true);
      if (isParentViewer) {
        window.setTimeout(
          () => sendCurrentStickerState("after-local-history-action"),
          0,
        );
      }
    },
    [
      applyStickerHistoryAction,
      isParentViewer,
      sendCurrentStickerState,
      sendStickerMessage,
    ],
  );

  const applyStickerHistoryCommand = useCallback(
    (direction: "undo" | "redo", commandId: string) => {
      if (!rememberStickerCommand(commandId)) return false;
      const result = direction === "undo"
        ? undoStickerAction(stickerHistoryRef.current)
        : redoStickerAction(stickerHistoryRef.current);
      if (!result.stickers) return false;
      replaceStickerHistory(result.history);
      replaceStickers(reconcileStickerState(result.stickers));
      return true;
    },
    [rememberStickerCommand, replaceStickerHistory, replaceStickers],
  );

  const runStickerHistoryCommand = useCallback(
    (direction: "undo" | "redo") => {
      const commandId = createCommandId(`sticker-${direction}`);
      if (!applyStickerHistoryCommand(direction, commandId)) return;
      sendStickerMessage({
        type: "sticker-history-command",
        commandId,
        direction,
      });
      if (isParentViewer) {
        window.setTimeout(
          () => sendCurrentStickerState(`after-local-${direction}`),
          0,
        );
      }
    },
    [
      applyStickerHistoryCommand,
      isParentViewer,
      sendCurrentStickerState,
      sendStickerMessage,
    ],
  );

  const broadcastStickerMessage = useCallback(
    (message: StickerSyncMessage, reliable = true) => {
      sendStickerMessage(message, reliable);
      if (
        isParentViewer &&
        reliable &&
        (message.type === "sticker" || message.type === "sticker-delete")
      ) {
        window.setTimeout(
          () => sendCurrentStickerState("after-local-commit"),
          0,
        );
      }
    },
    [isParentViewer, sendCurrentStickerState, sendStickerMessage],
  );

  // 카메라가 꺼진 화면은 동물 필터뿐 아니라 배경 스티커까지 모두 초기화합니다.
  const clearStickersForTarget = useCallback(
    (target: StickerTarget) => {
      const removedStickerIds = stickersRef.current
        .filter((sticker) => sticker.target === target)
        .map((sticker) => sticker.id);
      if (removedStickerIds.length === 0) return;

      console.info("[AnimalFilter][Remove]", {
        action: "remove",
        callRoomId: callRoomId ?? null,
        reason: "camera-disabled",
        roomName: room.name || null,
        stickerIds: removedStickerIds,
        targetParticipantIdentity:
          target === localTarget
            ? room.localParticipant.identity || null
            : remoteParticipants[0]?.identity ?? null,
        targetRole: target,
        timestamp: Date.now(),
      });

      replaceStickers(
        stickersRef.current.filter((sticker) => sticker.target !== target),
      );
      removedStickerIds.forEach((stickerId) => {
        sendStickerMessage({ type: "sticker-delete", stickerId });
      });
    },
    [
      callRoomId,
      localTarget,
      remoteParticipants,
      replaceStickers,
      room,
      sendStickerMessage,
    ],
  );

  useEffect(() => {
    const handleStickerData = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== STICKER_DATA_TOPIC) return;

      let decodedPayload = "";
      try {
        decodedPayload = new TextDecoder().decode(payload);
        const message = JSON.parse(decodedPayload) as StickerSyncMessage;
        // 구버전 클라이언트는 이 필드가 없어 null로 남습니다(버전 혼재 감지용).
        const wireProtocolVersion =
          typeof (message as { v?: unknown }).v === "number"
            ? (message as unknown as { v: number }).v
            : null;
        const sticker = message.type === "sticker" ? message.sticker : null;
        const receivedStickerForDelete = message.type === "sticker-delete"
          ? stickersRef.current.find(
              (current) => current.id === message.stickerId,
            ) ?? null
          : null;

        // 커밋된 명령을 어떻게 처리했는지 보낸 쪽에 회신합니다(진단 전용, 상태 불변).
        const sendReceipt = (
          refType: "sticker" | "sticker-delete",
          eventId: string,
          status: StickerReceiptStatus,
          reason?: string,
        ) => {
          sendStickerMessage({
            type: "sticker-receipt",
            eventId,
            refType,
            status,
            ...(reason ? { reason } : {}),
            receiverRole: localTarget,
            originSenderIdentity: participant?.identity ?? null,
          });
        };

        console.info("[AnimalFilter][Receive]", {
          action: message.type === "sticker"
            ? "apply-or-update"
            : message.type === "sticker-delete"
              ? "remove"
              : message.type === "sticker-receipt"
                ? "receipt"
                : message.type,
          callRoomId: callRoomId ?? null,
          connectionState: room.state,
          eventId: sticker?.id ??
            (message.type === "sticker-delete"
              ? message.stickerId
              : message.type === "sticker-receipt"
                ? message.eventId
                : null),
          messageType: message.type,
          protocolVersion: wireProtocolVersion,
          roomName: room.name || null,
          senderParticipantIdentity: participant?.identity ?? null,
          stickerOptionId:
            sticker?.optionId ?? receivedStickerForDelete?.optionId ?? null,
          targetRole:
            sticker?.target ?? receivedStickerForDelete?.target ??
            ("participant" in message ? message.participant : null),
          timestamp: Date.now(),
          topic,
          ...(message.type === "sticker-state" &&
          Array.isArray(message.stickers)
            ? { stickersCount: message.stickers.length }
            : {}),
          ...(message.type === "sticker-receipt"
            ? {
                originSenderIdentity: message.originSenderIdentity ?? null,
                receiptReason: message.reason ?? null,
                receiptRefType: message.refType,
                receiptStatus: message.status,
                receiverRole: message.receiverRole,
              }
            : {}),
        });

        if (message.type === "sticker-receipt") {
          // 내가 보낸 명령이 상대에게 도달했지만 적용되지 못한 경우를 소리 나게 만듭니다.
          if (message.status === "rejected") {
            console.warn("[AnimalFilter][Receipt]", {
              callRoomId: callRoomId ?? null,
              eventId: message.eventId,
              from: participant?.identity ?? null,
              reason: message.reason ?? null,
              receiverRole: message.receiverRole,
              refType: message.refType,
              roomName: room.name || null,
              status: message.status,
              timestamp: Date.now(),
            });
          }
          return;
        }

        if (message.type === "sticker-action") {
          const rawAction = message.action;
          if (
            !rawAction ||
            typeof rawAction.actionId !== "string" ||
            !STICKER_ACTION_KINDS.has(rawAction.kind) ||
            !Array.isArray(rawAction.before) ||
            !Array.isArray(rawAction.after)
          ) {
            return;
          }
          const normalizeSnapshot = (snapshot: PlacedSticker[]) =>
            reconcileStickerState(
              snapshot
                .map((current) => normalizePlacedSticker(current, remoteTarget))
                .filter(
                  (current): current is PlacedSticker => current !== null,
                ),
            );
          const action = createStickerHistoryAction(
            rawAction.kind,
            normalizeSnapshot(rawAction.before),
            normalizeSnapshot(rawAction.after),
            rawAction.actionId,
          );
          const applied = applyStickerHistoryAction(action);
          if (applied && isParentViewer) {
            sendStickerMessage({ type: "sticker-action", action });
            window.setTimeout(
              () => sendCurrentStickerState("after-remote-history-action"),
              0,
            );
          }
          return;
        }

        if (message.type === "sticker-history-command") {
          if (
            typeof message.commandId !== "string" ||
            (message.direction !== "undo" && message.direction !== "redo")
          ) {
            return;
          }
          const applied = applyStickerHistoryCommand(
            message.direction,
            message.commandId,
          );
          if (applied && isParentViewer) {
            sendStickerMessage(message);
            window.setTimeout(
              () => sendCurrentStickerState("after-remote-history-command"),
              0,
            );
          }
          return;
        }

        if (message.type === "sticker-state-request") {
          if (isParentViewer) sendCurrentStickerState("state-request");
          return;
        }

        if (message.type === "sticker-state") {
          if (isParentViewer || message.participant !== "parent") return;
          const interactingStickerId = getInteractingStickerId();
          const interactingSticker = interactingStickerId
            ? stickersRef.current.find(
                ({ id }) => id === interactingStickerId,
              )
            : undefined;
          const nextStickers = reconcileStickerState(message.stickers
            .map((sticker) => normalizePlacedSticker(sticker, remoteTarget))
            .filter(
              (sticker): sticker is PlacedSticker => sticker !== null,
            ))
            // 드래그 중인 스티커는 낡은 상태 방송이 위치를 되돌리지 않도록
            // 로컬 진행 중 버전을 유지합니다.
            .map((sticker) =>
              interactingSticker && sticker.id === interactingSticker.id
                ? interactingSticker
                : sticker,
            );
          // 상태 교체가 로컬 스티커를 지우거나 새로 만들면 그 차이를 남깁니다.
          // "방금 붙인 스티커가 사라졌다"가 어느 상태 방송 때문인지 추적하는 근거입니다.
          const nextStickerIds = new Set(nextStickers.map(({ id }) => id));
          const removedStickerIds = stickersRef.current
            .filter(({ id }) => !nextStickerIds.has(id))
            .map(({ id }) => id);
          const currentStickerIds = new Set(
            stickersRef.current.map(({ id }) => id),
          );
          const addedStickerIds = nextStickers
            .filter(({ id }) => !currentStickerIds.has(id))
            .map(({ id }) => id);
          if (removedStickerIds.length > 0 || addedStickerIds.length > 0) {
            console.info("[AnimalFilter][State]", {
              action: "state-replace",
              addedStickerIds,
              callRoomId: callRoomId ?? null,
              removedStickerIds,
              roomName: room.name || null,
              senderParticipantIdentity: participant?.identity ?? null,
              stickerCountsByTarget: countStickersByTarget(nextStickers),
              stickersCount: nextStickers.length,
              timestamp: Date.now(),
            });
          }
          replaceStickers(nextStickers);
          return;
        }

        if (message.type === "sticker-delete") {
          console.info("[AnimalFilter][Remove]", {
            action: "remove",
            callRoomId: callRoomId ?? null,
            roomName: room.name || null,
            senderParticipantIdentity: participant?.identity ?? null,
            stickerId: message.stickerId,
            stickerOptionId: receivedStickerForDelete?.optionId ?? null,
            targetParticipantIdentity:
              receivedStickerForDelete?.target === localTarget
                ? room.localParticipant.identity || null
                : remoteParticipants[0]?.identity ?? null,
            targetRole: receivedStickerForDelete?.target ?? null,
            timestamp: Date.now(),
          });
          replaceStickers(
            stickersRef.current.filter(
              (sticker) => sticker.id !== message.stickerId,
            ),
          );
          // 이미 없는 ID의 삭제(부모의 재방송을 원 발신자가 다시 받는 정상 경로 포함)는
          // "ignored"로 회신되어 수신 여부만 증명합니다.
          sendReceipt(
            "sticker-delete",
            message.stickerId,
            receivedStickerForDelete ? "applied" : "ignored",
            receivedStickerForDelete ? undefined : "unknown-sticker-id",
          );
          if (isParentViewer) {
            sendStickerMessage(message);
            window.setTimeout(
              () => sendCurrentStickerState("after-remote-delete"),
              0,
            );
          }
          return;
        }

        if (message.type === "sticker") {
          const sticker = normalizePlacedSticker(
            message.sticker,
            remoteTarget,
          );
          if (!sticker) return;
          if (sticker.id === getInteractingStickerId()) {
            // 내가 지금 드래그·리사이즈 중인 스티커의 원격 echo(대부분 내
            // 이동의 지연 복사본)를 적용하면 스티커가 과거 위치로 튕깁니다.
            return;
          }
          console.info("[AnimalFilter][Target]", {
            callRoomId: callRoomId ?? null,
            roomName: room.name || null,
            senderParticipantIdentity: participant?.identity ?? null,
            stickerId: sticker.id,
            stickerOptionId: sticker.optionId,
            targetParticipantIdentity:
              sticker.target === localTarget
                ? room.localParticipant.identity || null
                : remoteParticipants[0]?.identity ?? null,
            targetRole: sticker.target,
            timestamp: Date.now(),
          });
          const exists = stickersRef.current.some(
            (current) => current.id === sticker.id,
          );
          const merged = mergeSynchronizedSticker(stickersRef.current, sticker);
          if (!merged.accepted) {
            // 수신 측 정원 초과 거부는 지금까지 아무 흔적 없이 스티커만 사라지게 했습니다.
            console.warn("[AnimalFilter][Reject]", {
              action: "capacity-reject",
              callRoomId: callRoomId ?? null,
              reason: "background-capacity",
              roomName: room.name || null,
              senderParticipantIdentity: participant?.identity ?? null,
              stickerId: sticker.id,
              stickerOptionId: sticker.optionId,
              targetCounts:
                countStickersByTarget(stickersRef.current)[sticker.target],
              targetRole: sticker.target,
              timestamp: Date.now(),
            });
            if (message.committed !== false) {
              sendReceipt(
                "sticker",
                sticker.id,
                "rejected",
                "background-capacity",
              );
            }
            if (isParentViewer) {
              sendCurrentStickerState("capacity-reject-resync");
            }
            return;
          }
          replaceStickers(merged.stickers);
          // 드래그 중 미커밋 업데이트(committed:false)는 초당 수십 건이라 회신하지 않습니다.
          if (message.committed !== false) {
            sendReceipt("sticker", sticker.id, "applied");
          }
          if (isParentViewer) {
            const committed = message.committed ?? !exists;
            // 미커밋(드래그 중) 업데이트는 재방송하지 않습니다. 2인 통화에서
            // 이 재방송은 원 발신자에게만 되돌아가 드래그 중인 스티커를
            // 과거 위치로 되돌리는 스냅백만 만듭니다.
            if (committed) {
              sendStickerMessage({ type: "sticker", sticker, committed });
              window.setTimeout(
                () => sendCurrentStickerState("after-remote-commit"),
                0,
              );
            }
          }
          return;
        }

        // 스티커 토픽에 도착했지만 알 수 없는 타입(구버전 클라이언트,
        // 같은 토픽을 쓰던 레거시 기능)의 패킷도 흔적을 남깁니다.
        stickerForeignMessageCount += 1;
        if (shouldLogThrottled(stickerForeignMessageCount)) {
          console.info("[AnimalFilter][ReceiveIgnored]", {
            callRoomId: callRoomId ?? null,
            messageType:
              typeof (message as { type?: unknown }).type === "string"
                ? (message as { type: string }).type
                : null,
            occurrence: stickerForeignMessageCount,
            payloadBytes: payload.byteLength,
            protocolVersion: wireProtocolVersion,
            roomName: room.name || null,
            senderParticipantIdentity: participant?.identity ?? null,
            timestamp: Date.now(),
          });
        }
      } catch (error) {
        // 파싱조차 안 되는 패킷은 버리되, 어떤 패킷이었는지는 남깁니다.
        // (전송 실패가 조용히 사라지던 지점)
        stickerPayloadErrorCount += 1;
        if (shouldLogThrottled(stickerPayloadErrorCount)) {
          console.warn("[AnimalFilter][ReceiveError]", {
            callRoomId: callRoomId ?? null,
            error,
            occurrence: stickerPayloadErrorCount,
            payloadBytes: payload.byteLength,
            payloadHead: decodedPayload.slice(0, 120),
            roomName: room.name || null,
            senderParticipantIdentity: participant?.identity ?? null,
            timestamp: Date.now(),
            topic,
          });
        }
      }
    };

    const synchronizeStickers = () => {
      if (isParentViewer) {
        sendCurrentStickerState("participant-sync");
      } else {
        sendStickerMessage({
          type: "sticker-state-request",
          participant: localTarget,
        });
      }
    };

    room.on(RoomEvent.DataReceived, handleStickerData);
    room.on(RoomEvent.Connected, synchronizeStickers);
    room.on(RoomEvent.ParticipantConnected, synchronizeStickers);
    room.on(RoomEvent.Reconnected, synchronizeStickers);
    const retryTimers = [0, 400, 1400].map((delay) =>
      window.setTimeout(synchronizeStickers, delay),
    );

    return () => {
      retryTimers.forEach((timer) => window.clearTimeout(timer));
      room.off(RoomEvent.DataReceived, handleStickerData);
      room.off(RoomEvent.Connected, synchronizeStickers);
      room.off(RoomEvent.ParticipantConnected, synchronizeStickers);
      room.off(RoomEvent.Reconnected, synchronizeStickers);
    };
  }, [
    applyStickerHistoryAction,
    applyStickerHistoryCommand,
    isParentViewer,
    callRoomId,
    localTarget,
    remoteParticipants,
    remoteTarget,
    replaceStickers,
    room,
    sendCurrentStickerState,
    sendStickerMessage,
  ]);

  useEffect(() => {
    if (!isCameraEnabled) clearStickersForTarget(localTarget);
  }, [clearStickersForTarget, isCameraEnabled, localTarget, stickers]);

  useEffect(() => {
    if (!remoteCameraEnabled) clearStickersForTarget(remoteTarget);
  }, [
    clearStickersForTarget,
    remoteCameraEnabled,
    remoteTarget,
    stickers,
  ]);

  const finishParentAfterRemoteEnd = useCallback((skipDiary: boolean) => {
    if (!isParentViewer || callFinishStartedRef.current) return;

    callFinishStartedRef.current = true;
    setFinalSaveRetryNeeded(false);
    setEndCallSkipsDiary(skipDiary);
    const pendingDrawingSave = skipDiary
      ? undefined
      : drawingBoardRef.current?.saveIfNeeded();
    setEndCallPending(false);
    setEndingCall(true);

    void (async () => {
      try {
        await pendingDrawingSave;
        await onBeforeEnd?.();
        await room.disconnect().catch(() => {
          // 원격 참가자가 먼저 나간 경우 이미 연결이 닫혀 있을 수 있습니다.
        });
        if (skipDiary) {
          if (onEnd) onEnd();
          else navigate(ROUTES.home);
        } else {
          setPostCallOpen(true);
        }
      } catch (error) {
        const endError =
          error instanceof Error
            ? error
            : new Error("종료된 통화 정보를 정리하지 못했어요.");
        onError?.(endError);
        setAnnouncement(
          skipDiary
            ? endError.message
            : "최종 그림을 저장하지 못했어요. 다시 시도한 뒤 통화를 종료해 주세요.",
        );
        setFinalSaveRetryNeeded(!skipDiary);
        callFinishStartedRef.current = false;
        setEndingCall(false);
      }
    })();
  }, [isParentViewer, navigate, onBeforeEnd, onEnd, onError, room]);

  const performCallFinish = useCallback(
    async (skipDiary: boolean) => {
      if (callFinishStartedRef.current) return;
      callFinishStartedRef.current = true;
      setFinalSaveRetryNeeded(false);
      setEndingCall(true);
      setAnnouncement(
        isParentViewer
          ? skipDiary
            ? "그림 저장 없이 통화를 종료하고 있어요."
            : "그림 저장이 끝나면 통화를 종료할게요."
          : "통화를 종료하고 있어요.",
      );
      try {
        if (isParentViewer) {
          if (skipDiary) {
            // 최종 저장을 건너뛰더라도 임시 스냅샷은 최대한 남겨,
            // 나중에 복구할 여지를 유지한다.
            await drawingBoardRef.current
              ?.flushTemporarySnapshot()
              .catch(() => undefined);
          } else {
            await drawingBoardRef.current?.saveIfNeeded();
          }
        }
        await onBeforeEnd?.();
        await room.localParticipant.publishData(
          isParentViewer
            ? createCallEndedPayload({ skipDiary })
            : createCallEndRequestPayload({ skipDiary }),
          {
            reliable: true,
            topic: CALL_LIFECYCLE_DATA_TOPIC,
          },
        ).catch(() => {
          // 연결이 이미 닫힌 경우 disconnect 이벤트가 상대 화면을 정리합니다.
        });
        await room.disconnect();
        if (isParentViewer) {
          if (skipDiary) {
            if (onEnd) onEnd();
            else navigate(ROUTES.home);
          } else {
            setPostCallOpen(true);
          }
        } else if (onEnd) {
          onEnd();
        } else {
          navigate(ROUTES.home);
        }
      } catch (error) {
        const endError =
          error instanceof Error
            ? error
            : new Error("통화를 종료하지 못했어요.");
        onError?.(endError);
        setAnnouncement(endError.message);
        if (isParentViewer && !skipDiary) setFinalSaveRetryNeeded(true);
        callFinishStartedRef.current = false;
        setEndingCall(false);
      }
    },
    [isParentViewer, navigate, onBeforeEnd, onEnd, onError, room],
  );
  useEffect(() => {
    if (!isParentViewer) return;

    const handleLifecycleData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (
        topic === CALL_LIFECYCLE_DATA_TOPIC &&
        (isCallEndRequestPayload(payload) || isCallEndedPayload(payload))
      ) {
        // A child sends a call-end-request because only the parent has the
        // authenticated endpoint that changes the call-room status. The
        // call-ended fallback keeps the existing protocol backwards-compatible
        // while older clients are still connected.
        finishParentAfterRemoteEnd(
          getCallEndSkipDiary(payload) ?? isCallTooShortForDiary(duration),
        );
      }
    };
    room.on(RoomEvent.DataReceived, handleLifecycleData);
    return () => {
      room.off(RoomEvent.DataReceived, handleLifecycleData);
    };
  }, [duration, finishParentAfterRemoteEnd, isParentViewer, room]);

  useEffect(() => {
    remoteParticipants.forEach((participant) => {
      participant.setVolume(isSpeakerEnabled ? 1 : 0);
    });
  }, [isSpeakerEnabled, remoteParticipants]);

  useLayoutEffect(() => {
    const layout = callLayoutRef.current;
    const remoteTile = remoteTileRef.current;
    if (!layout || !remoteTile || typeof ResizeObserver === "undefined") return;

    const updateVideoAspectRatio = () => {
      const { width, height } = remoteTile.getBoundingClientRect();
      if (width > 0 && height > 0) {
        layout.style.setProperty("--parent-call-video-aspect", `${width} / ${height}`);
      }
    };

    const observer = new ResizeObserver(updateVideoAspectRatio);
    observer.observe(remoteTile);
    updateVideoAspectRatio();

    return () => {
      observer.disconnect();
      layout.style.removeProperty("--parent-call-video-aspect");
    };
  }, [mode, petOpen]);

  useEffect(() => {
    const closeModeWithEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        mode !== "call" &&
        !endCallPending &&
        !endingCall
      ) {
        changeSharedMode("call");
      }
    };
    window.addEventListener("keydown", closeModeWithEscape);
    return () => window.removeEventListener("keydown", closeModeWithEscape);
  }, [changeSharedMode, endCallPending, endingCall, mode]);

  const updateDevice = async (
    device: "microphone" | "camera" | "speaker",
    label: string,
  ) => {
    try {
      if (device === "speaker") {
        setIsSpeakerEnabled((enabled) => {
          setAnnouncement(`${label}가 ${enabled ? "꺼졌어요" : "켜졌어요"}.`);
          return !enabled;
        });
        return;
      }

      if (device === "camera") {
        const actualEnabled = await camera.toggle();
        if (actualEnabled !== null) {
          setAnnouncement(`${label}가 ${actualEnabled ? "켜졌어요" : "꺼졌어요"}.`);
        }
        return;
      }

      const actualEnabled = await microphone.toggle();
      if (actualEnabled !== null) {
        setAnnouncement(`${label}가 ${actualEnabled ? "켜졌어요" : "꺼졌어요"}.`);
      }
    } catch (error) {
      const mediaError =
        error instanceof Error ? error : new Error(`${label} 상태를 바꾸지 못했어요.`);
      onError?.(mediaError);
      setAnnouncement(mediaError.message);
    }
  };

  const openMode = (nextMode: CallMode) => {
    if (endingCall) return;
    changeSharedMode(nextMode);
    setAnnouncement(
      nextMode === "drawing"
        ? "함께 그리는 그림판을 열었어요."
        : nextMode === "stickers"
          ? "스티커 모드를 열었어요."
          : "영상 통화 화면으로 돌아왔어요.",
    );
  };

  const togglePet = () => {
    const nextOpen = !petOpen;
    setPetOpen(nextOpen);
    setAnnouncement(
      nextOpen
        ? "대화추천 펫을 열었어요."
        : "대화추천 펫을 닫고 아이 화면을 넓혔어요.",
    );
  };

  const conversationPetPanel = isParentViewer ? (
    <ConversationPetPanel
      acting={suggestionActing}
      error={suggestionError}
      loading={suggestionLoading}
      open={petOpen}
      suggestion={currentSuggestion}
      onViewQuestions={() => {
        if (!currentSuggestion) return;
        void decideSuggestion(currentSuggestion, "SELECTED").then((decided) => {
          if (decided) {
            setAnnouncement("선택한 주제의 후속 질문을 준비하고 있어요.");
          }
        });
      }}
      onOtherTopic={() => {
        if (!currentSuggestion) return;
        void decideSuggestion(currentSuggestion, "HIDDEN").then((decided) => {
          if (decided) setAnnouncement("다른 주제를 확인해요.");
        });
      }}
    />
  ) : null;

  if (postCallOpen) {
    return (
      <PostCallFlow
        callRoomId={callRoomId}
        childId={childId}
        childName={activeChildName}
        diaryId={savedDrawing?.diaryId ?? null}
        onComplete={() => {
          if (onEnd) onEnd();
          else navigate(ROUTES.home);
        }}
        onViewDiary={() => {
          if (onViewDiary) onViewDiary();
          else navigate(ROUTES.diary);
        }}
      />
    );
  }

  return (
    <main
      className={`parent-video-call-page is-${mode}-mode${isParentViewer ? "" : " is-child-viewer"}`}
      data-viewer-role={viewerRole}
    >
      <div aria-live="polite" className="sr-only">{announcement}</div>
      {PERF_MEASUREMENT_ENABLED && <PerformanceMeasurementPanel />}
      {savedDrawing && (
        <div className="sr-only">
          그림일기 #{savedDrawing.diaryId} 저장 완료
        </div>
      )}
      {isParentViewer && finalSaveRetryNeeded && (
        <div className="role-call-toast is-actionable" role="alert">
          <span>최종 그림 저장에 실패했어요. 임시 그림은 보관되어 있습니다.</span>
          <button
            onClick={() => {
              setEndCallSkipsDiary(isCallTooShortForDiary(duration));
              setEndCallPending(true);
            }}
            type="button"
          >
            저장 다시 시도
          </button>
        </div>
      )}

      <DrawingBoard
        callRoomId={callRoomId}
        childId={childId}
        cameraTransition={camera.transition}
        conversationPet={conversationPetPanel}
        conversationPetOpen={petOpen}
        finalizing={endingCall}
        hidden={mode !== "drawing"}
        interactionAvailable={connectionAvailable}
        localProfileImage={localProfileImage}
        microphoneOn={isMicEnabled}
        onSaved={(result) => {
          setSavedDrawing(result);
          setAnnouncement(`그림일기 #${result.diaryId}에 그림을 저장했어요.`);
        }}
        ref={drawingBoardRef}
        remoteMicrophoneOn={remoteMicrophoneOn}
        remoteName={remoteName}
        remoteProfileImage={remoteProfileImage}
        sessionOverlay={
          mode === "drawing" ? (
            <CallSessionOverlay duration={duration} status={connectionStatus} />
          ) : null
        }
        toolbarHost={drawingToolbarHost}
        viewerRole={viewerRole}
      />

      {mode === "stickers" && (
        <StickerStudio
          canRedo={stickerHistory.future.length > 0}
          canUndo={stickerHistory.past.length > 0}
          cameraTransition={camera.transition}
          childName={activeChildName}
          childProfileImage={sharedChildProfileImage}
          conversationPet={conversationPetPanel}
          conversationPetOpen={petOpen}
          microphoneOn={isMicEnabled}
          parentName={parentName}
          parentProfileImage={parentProfileImage}
          remoteMicrophoneOn={remoteMicrophoneOn}
          sessionOverlay={
            <CallSessionOverlay duration={duration} status={connectionStatus} />
          }
          stickers={stickers}
          toolbarHost={drawingToolbarHost}
          viewerRole={viewerRole}
          onBroadcast={broadcastStickerMessage}
          onChange={replaceStickers}
          onCommitAction={commitStickerAction}
          onHistoryCommand={runStickerHistoryCommand}
        />
      )}

      {mode === "call" && (
        <>
          <section
            aria-label="영상 통화"
            className={`parent-call-main-layout${petOpen ? " is-pet-open" : " is-pet-closed"}`}
            ref={callLayoutRef}
          >
            <VideoTile
              className="is-remote"
              isLocal={false}
              label={remoteName}
              microphoneOn={remoteMicrophoneOn}
              profileImage={remoteProfileImage}
              stickers={[]}
              target={remoteTarget}
              tileRef={remoteTileRef}
            />

            <aside className="parent-call-side-column">
              <VideoTile
                cameraTransition={camera.transition}
                className="is-local"
                isLocal
                label="나"
                microphoneOn={isMicEnabled}
                profileImage={localProfileImage}
                sessionOverlay={
                  <CallSessionOverlay duration={duration} status={connectionStatus} />
                }
                stickers={[]}
                target={localTarget}
              />

              {isParentViewer && conversationPetPanel}
            </aside>
          </section>
        </>
      )}

      <nav aria-label="영상 통화 제어" className="parent-call-toolbar">
        <div className="parent-call-toolbar-group is-device-group">
          <CallControlButton
            active={isMicEnabled}
            ariaDisabled={microphone.pending}
            controlClassName="is-microphone-control"
            icon={microphoneIcon}
            iconClassName="is-microphone-icon"
            label="마이크"
            onClick={() => void updateDevice("microphone", "마이크")}
            status={isMicEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            active={isCameraEnabled}
            ariaDisabled={camera.pending}
            icon={cameraIcon}
            iconClassName="is-camera-icon"
            label="비디오"
            onClick={() => void updateDevice("camera", "비디오")}
            status={isCameraEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            active={isSpeakerEnabled}
            icon={speakerIcon}
            iconClassName="is-speaker-icon"
            label="사운드"
            onClick={() => void updateDevice("speaker", "사운드")}
            status={isSpeakerEnabled ? "켜짐" : "꺼짐"}
          />
          <CallControlButton
            danger
            icon={endCallIcon}
            iconClassName="is-end-call-icon"
            label="통화 종료"
            onClick={() => {
              if (!endingCall) {
                setEndCallSkipsDiary(isCallTooShortForDiary(duration));
                setEndCallPending(true);
              }
            }}
            status={
              endingCall
                ? endCallSkipsDiary
                  ? "통화 종료 중"
                  : "그림 저장 중"
                : undefined
            }
          />
        </div>

        <div
          className="parent-call-toolbar-palette call-toolbar-palette"
          data-palette-viewer={viewerRole}
          ref={setDrawingToolbarHost}
        />

        <div className="parent-call-toolbar-group is-feature-group">
          <CallControlButton
            active={mode === "drawing"}
            feature
            icon={drawingIcon}
            label="그림판"
            onClick={() => openMode(mode === "drawing" ? "call" : "drawing")}
            status={mode === "drawing" ? "닫기" : "함께 그리기"}
            visibleLabel="그림판"
          />
          <CallControlButton
            active={mode === "stickers"}
            feature
            icon={stickerIcon}
            label="스티커"
            onClick={() => openMode(mode === "stickers" ? "call" : "stickers")}
            status={mode === "stickers" ? "닫기" : `${appliedStickerCount}개 적용`}
            visibleLabel="스티커"
          />
          {isParentViewer && (
            <CallControlButton
              active={petOpen}
              feature
              icon={recommendationPetIcon}
              label="대화추천 펫"
              onClick={togglePet}
              status={petOpen ? "추천 중" : "꺼짐"}
              visibleLabel="대화추천 펫"
            />
          )}
        </div>
      </nav>

      <ConfirmModal
        open={endCallPending}
        title={
          endCallSkipsDiary
            ? "1분 미만 통화를 종료할까요?"
            : "통화를 종료할까요?"
        }
        description={
          endCallSkipsDiary
            ? "통화가 1분 미만이라 그림일기가 저장되지 않고 통화가 종료돼요. 그래도 종료할까요?"
            : isParentViewer
              ? "통화가 끝나면 오늘의 대화를 메모하고 관심사를 저장할 수 있어요."
              : "통화 종료 후 초대 화면을 닫을게요."
        }
        cancelLabel="계속 통화하기"
        confirmLabel="통화 종료"
        onCancel={() => {
          setEndCallPending(false);
          setEndCallSkipsDiary(false);
        }}
        onConfirm={() => {
          setEndCallPending(false);
          void performCallFinish(endCallSkipsDiary);
        }}
      />
    </main>
  );
}

type VideoTileProps = {
  cameraTransition?: CameraTransition;
  className?: string;
  isLocal: boolean;
  label: string;
  microphoneOn: boolean;
  profileImage?: string | null;
  sessionOverlay?: ReactNode;
  stickers: PlacedSticker[];
  target: StickerTarget;
  tileRef?: Ref<HTMLDivElement>;
};

function VideoTile({
  cameraTransition = null,
  className = "",
  isLocal,
  label,
  microphoneOn,
  profileImage = null,
  sessionOverlay = null,
  stickers,
  target,
  tileRef,
}: VideoTileProps) {
  return (
    <div
      aria-label={`${label} 영상`}
      className={`parent-call-video-tile ${className}`}
      data-livekit-video-slot={isLocal ? "local" : "remote"}
      ref={tileRef}
    >
      <div className="parent-call-livekit-slot">
        {isLocal ? (
          <LocalVideo
            cameraTransition={cameraTransition}
            label={label}
            profileImage={profileImage}
          />
        ) : (
          <RemoteVideo label={label} profileImage={profileImage} />
        )}
      </div>

      <span className="call-video-name">{label}</span>
      {isLocal && sessionOverlay}
      <MediaStatusBadge
        enabled={microphoneOn}
        isLocal={isLocal}
        kind="microphone"
        label={`${label} 마이크`}
      />

      {stickers.length > 0 && (
        <div
          aria-label={`${label} MediaPipe 얼굴 오버레이`}
          className="call-mediapipe-layer"
          data-mediapipe-overlay={target}
        >
          <StickerLayer stickers={stickers.filter((sticker) => sticker.target === target)} />
        </div>
      )}
    </div>
  );
}

function CallSessionOverlay({
  duration,
  status,
}: {
  duration: number;
  status: ConnectionStatus;
}) {
  return (
    <div
      aria-label="통신 상태 바"
      className="parent-call-session-bar is-video-overlay"
      role="group"
    >
      <div className="parent-call-session-meta">
        <ConnectionIndicator status={status} />
        <time className="parent-call-duration" dateTime={`PT${duration}S`}>
          {formatCallDuration(duration)}
        </time>
      </div>
    </div>
  );
}

type ConversationPetPanelProps = {
  acting: boolean;
  error: string | null;
  loading: boolean;
  open: boolean;
  suggestion: ConversationSuggestion | null;
  onViewQuestions: () => void;
  onOtherTopic: () => void;
};

// 실시간 대화 추천 패널
function ConversationPetPanel({
  acting,
  error,
  loading,
  open,
  suggestion,
  onViewQuestions,
  onOtherTopic,
}: ConversationPetPanelProps) {
  const isQuestionSet = suggestion?.suggestionType === "QUESTION";
  const badge = isQuestionSet
    ? "후속 질문"
    : "대화주제 추천";
  const emptyTitle = loading
    ? "아이의 이야기를 듣고 있어요"
    : "새로운 대화 주제를 기다리고 있어요";

  return (
    <section
      aria-hidden={!open}
      aria-labelledby="conversation-pet-title"
      className={`conversation-pet-panel${open ? "" : " is-hidden"}${isQuestionSet ? " is-question-set" : ""}`}
    >
      <div className="conversation-pet-content">
        <div className="conversation-pet-badges">
          <span>{badge}</span>
        </div>
        <h2 id="conversation-pet-title">
          {suggestion
            ? isQuestionSet
              ? `${suggestion.topicName} 이야기, 이렇게 물어보세요`
              : `${suggestion.topicName} 이야기를 더 해볼까요?`
            : emptyTitle}
        </h2>
        {suggestion && !isQuestionSet && suggestion.evidenceText && (
          <p className="conversation-pet-evidence">
            아이가 방금 <q>{truncateEvidenceQuote(suggestion.evidenceText)}</q>
            라고 말했어요.
          </p>
        )}
        {!suggestion && <p>추천이 도착하면 바로 알려드릴게요.</p>}
        {error && <p className="conversation-pet-error" role="status">{error}</p>}
        {suggestion && isQuestionSet && (
          <ol aria-label="추천 질문 3개" className="conversation-pet-question-list">
            {suggestion.questions.map((question) => (
              <li key={question.questionId}>{question.text}</li>
            ))}
          </ol>
        )}
        {suggestion && !isQuestionSet && (
          <div className="conversation-pet-actions">
            <button
              className="conversation-pet-accept"
              disabled={!open || acting}
              onClick={onViewQuestions}
              type="button"
            >
              이 주제 질문 보기
            </button>
            <button
              aria-label="다른 주제"
              className="conversation-pet-next"
              disabled={!open || acting}
              onClick={onOtherTopic}
              type="button"
            >
              <img aria-hidden="true" src={resetAltIcon} alt="" />
              <span>다른 주제</span>
            </button>
          </div>
        )}
        {suggestion && isQuestionSet && (
          <button
            className="conversation-pet-other-topic-card"
            disabled={!open || acting}
            onClick={onOtherTopic}
            type="button"
          >
            <img aria-hidden="true" src={resetAltIcon} alt="" />
            <span>다른 주제 보기</span>
          </button>
        )}
      </div>
      <img alt="대화 주제를 추천하는 여우 펫" className="conversation-pet-image" src={conversationPet} />
    </section>
  );
}
