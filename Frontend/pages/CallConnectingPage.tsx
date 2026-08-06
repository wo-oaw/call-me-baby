import { useRemoteParticipants } from "@livekit/components-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  DisconnectReason,
  MediaDeviceFailure,
} from "livekit-client";
import {
  CallRoomApiError,
  clearCallSessionStorage,
  endCallRoom,
  getCallRoomTiming,
  readFreshParentCallConnection,
  readParentCallSession,
  reissueParentLiveKitToken,
  replaceActiveCallRoom,
  saveParentCallSession,
  type CallRoomSession,
  type ParentCallData,
} from "../api/callRooms";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import microphoneIcon from "../assets/parent-video-call/microphone.svg";
import parentCameraOffProfile from "../assets/parent-video-call/parent-camera-off-profile.png";
import copyIcon from "../src/assets/call/copy.svg";
import { Button } from "../components/common/Button";
import { CallControlButton } from "../components/common/CallControlButton";
import { LoadingDots } from "../components/common/LoadingDots";
import { CallConnectionOverlay } from "../components/video-call/CallConnectionOverlay";
import {
  connectionStateFromParentRecoveryFailure,
  isMediaPermissionError,
  isRecoverableLiveKitConnectionError,
  mediaPermissionConnectionState,
  shouldFinalizeCall,
  shouldStartCallRecovery,
  type CallConnectionState,
} from "../components/video-call/callConnectionState";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import { LocalVideo } from "../components/video-call/LocalVideo";
import { useCameraToggle } from "../components/video-call/useCameraToggle";
import { useMicrophoneToggle } from "../components/video-call/useMicrophoneToggle";
import {
  PARENT_RECONNECT_DELAYS_MS,
  PARENT_RECONNECT_MAX_ATTEMPTS,
  shouldClearParentCallSession,
  shouldShowParentConnectionOverlay,
} from "../components/video-call/parentCallRecovery";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { ParentVideoCallExperience } from "./ParentVideoCallPage";

type CallData = {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
};

function waitForRecoveryDelay(delay: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, delay));
}

export function CallConnectingPage() {
  const navigate = useNavigate();
  const [initialCallData] = useState<CallData | null>(() =>
    readFreshParentCallConnection(),
  );
  const [error, setError] = useState<string | null>(null);
  const [childJoined, setChildJoined] = useState(false);
  const [connectEnabled, setConnectEnabled] = useState(
    initialCallData !== null,
  );
  const [callData, setCallData] = useState<CallData | null>(initialCallData);
  const [restoring, setRestoring] = useState(initialCallData === null);
  const [roomEnded, setRoomEnded] = useState(false);
  const [connectionState, setConnectionState] =
    useState<CallConnectionState | null>(null);
  const [storedCallData] = useState<ParentCallData | null>(() =>
    readParentCallSession(),
  );
  const currentCallDataRef = useRef<CallData | null>(initialCallData);
  const recoveryPromiseRef = useRef<Promise<void> | null>(null);
  const recoveryAttemptRef = useRef(0);
  const explicitEndRef = useRef(false);
  const roomEndedRef = useRef(false);
  const connectedRef = useRef(false);
  const automaticRecoveryBlockedRef = useRef(false);
  const deniedMediaKindsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!storedCallData) navigate(ROUTES.call, { replace: true });
  }, [navigate, storedCallData]);

  const recoverParentConnection = useCallback(() => {
    if (recoveryPromiseRef.current) return recoveryPromiseRef.current;
    if (
      !storedCallData ||
      automaticRecoveryBlockedRef.current ||
      !shouldStartCallRecovery({
        connected: connectedRef.current,
        explicitLeave: explicitEndRef.current,
        inFlight: false,
        roomEnded: roomEndedRef.current,
      })
    ) {
      return Promise.resolve();
    }

    const recovery = (async () => {
      connectedRef.current = false;
      setConnectEnabled(false);
      setRestoring(currentCallDataRef.current === null);
      setError(null);
      setConnectionState(null);

      while (recoveryAttemptRef.current < PARENT_RECONNECT_MAX_ATTEMPTS) {
        const attempt = recoveryAttemptRef.current;
        recoveryAttemptRef.current += 1;
        const delay = PARENT_RECONNECT_DELAYS_MS[attempt] ?? 0;
        if (delay > 0) await waitForRecoveryDelay(delay);

        try {
          const connection = await reissueParentLiveKitToken(
            storedCallData.session.callRoomId,
          );
          if (explicitEndRef.current || roomEndedRef.current) return;

          const previousSession =
            currentCallDataRef.current?.session ?? storedCallData.session;
          const nextCallData: CallData = {
            childName: storedCallData.childName,
            childProfileImage: storedCallData.childProfileImage,
            session: {
              ...previousSession,
              ...connection,
            },
          };

          saveParentCallSession(nextCallData);
          console.info("[CallFlow] stored room data restored", {
            callRoomId: nextCallData.session.callRoomId,
            childId: nextCallData.session.childId,
            participantRole: nextCallData.session.participantRole,
            hasFreshToken: Boolean(nextCallData.session.livekitToken),
          });
          currentCallDataRef.current = nextCallData;
          automaticRecoveryBlockedRef.current = false;
          setCallData(nextCallData);
          setConnectEnabled(true);
          setRestoring(false);
          return;
        } catch (reissueError) {
          const nextConnectionState =
            connectionStateFromParentRecoveryFailure(reissueError);
          if (nextConnectionState === "room-ended") {
            roomEndedRef.current = true;
            setConnectEnabled(false);
            setRestoring(false);
            setConnectionState("room-ended");
            setRoomEnded(true);
            if (shouldClearParentCallSession("ROOM_ENDED")) {
              clearCallSessionStorage();
            }
            return;
          }

          const retryable = nextConnectionState === "network-error";
          if (
            !retryable ||
            recoveryAttemptRef.current >= PARENT_RECONNECT_MAX_ATTEMPTS
          ) {
            setRestoring(false);
            automaticRecoveryBlockedRef.current = true;
            setConnectionState(nextConnectionState);
            if (nextConnectionState === "forbidden") {
              clearCallSessionStorage();
            }
            return;
          }
        }
      }
    })();

    recoveryPromiseRef.current = recovery;
    const clearRecovery = () => {
      if (recoveryPromiseRef.current === recovery) {
        recoveryPromiseRef.current = null;
      }
    };
    void recovery.then(clearRecovery, clearRecovery);
    return recovery;
  }, [storedCallData]);

  useEffect(() => {
    if (storedCallData && !initialCallData) void recoverParentConnection();
  }, [initialCallData, recoverParentConnection, storedCallData]);

  // LiveKit이 알려준 거부 장치(kind)에 따라 마이크/카메라 안내를 나눈다.
  const blockForMediaPermission = useCallback((kind?: MediaDeviceKind) => {
    if (kind === "audioinput" || kind === "videoinput") {
      deniedMediaKindsRef.current.add(kind);
    }
    connectedRef.current = false;
    automaticRecoveryBlockedRef.current = true;
    setConnectEnabled(false);
    setConnectionState(
      mediaPermissionConnectionState(deniedMediaKindsRef.current),
    );
  }, []);

  const handleMediaDeviceFailure = useCallback(
    (failure?: MediaDeviceFailure, kind?: MediaDeviceKind) => {
      // 장치가 없는 기기(NotFound)도 권한 거부와 같은 안내 팝업으로 유도한다.
      if (
        failure !== MediaDeviceFailure.PermissionDenied &&
        failure !== MediaDeviceFailure.NotFound
      ) {
        return;
      }
      console.warn("[LiveKit] 미디어 장치를 사용할 수 없습니다.", { failure, kind });
      blockForMediaPermission(kind);
    },
    [blockForMediaPermission],
  );

  const handleLiveKitError = useCallback(
    (livekitError: Error) => {
      if (isMediaPermissionError(livekitError)) {
        // 권한 거부는 재연결 실패가 아니므로, 같은 팝업에 권한 안내
        // 문구를 보여준다. 장치 정보는 onMediaDeviceFailure가 채운다.
        console.warn("[LiveKit] 미디어 권한이 거부되었습니다.", livekitError);
        blockForMediaPermission();
        return;
      }
      console.error("[LiveKit] 통화방 연결에 실패했습니다.", livekitError);
      if (
        isRecoverableLiveKitConnectionError(livekitError) &&
        !explicitEndRef.current &&
        !roomEndedRef.current
      ) {
        connectedRef.current = false;
        setConnectEnabled(false);
        void recoverParentConnection();
        return;
      }
      connectedRef.current = false;
      automaticRecoveryBlockedRef.current = true;
      setConnectEnabled(false);
      setConnectionState("unrecoverable-error");
    },
    [blockForMediaPermission, recoverParentConnection],
  );

  const handleLiveKitConnected = useCallback(() => {
    connectedRef.current = true;
    automaticRecoveryBlockedRef.current = false;
    recoveryAttemptRef.current = 0;
    deniedMediaKindsRef.current.clear();
    setError(null);
    setConnectionState(null);
  }, []);

  const handleLiveKitConnecting = useCallback(() => {
    if (
      explicitEndRef.current ||
      roomEndedRef.current ||
      automaticRecoveryBlockedRef.current
    ) {
      return;
    }
    connectedRef.current = false;
  }, []);

  const handleLiveKitReconnecting = useCallback(() => {
    if (
      explicitEndRef.current ||
      roomEndedRef.current ||
      automaticRecoveryBlockedRef.current
    ) {
      return;
    }
    connectedRef.current = false;
  }, []);

  const handleLiveKitReconnected = useCallback(() => {
    if (
      explicitEndRef.current ||
      roomEndedRef.current ||
      automaticRecoveryBlockedRef.current
    ) {
      return;
    }
    connectedRef.current = true;
    automaticRecoveryBlockedRef.current = false;
    recoveryAttemptRef.current = 0;
    setError(null);
    setConnectionState(null);
  }, []);

  const handleLiveKitDisconnected = useCallback(
    (reason?: DisconnectReason) => {
      if (
        shouldFinalizeCall({
          backendRoomEnded: roomEndedRef.current,
          explicitLeave: explicitEndRef.current,
        }) ||
        automaticRecoveryBlockedRef.current ||
        reason === DisconnectReason.CLIENT_INITIATED
      ) {
        return;
      }
      connectedRef.current = false;
      setConnectEnabled(false);
      void recoverParentConnection();
    },
    [recoverParentConnection],
  );

  const retryConnection = () => {
    if (connectedRef.current || recoveryPromiseRef.current) return;
    automaticRecoveryBlockedRef.current = false;
    recoveryAttemptRef.current = 0;
    deniedMediaKindsRef.current.clear();
    setError(null);
    void recoverParentConnection();
  };

  const returnHomeFromConnectionError = () => {
    explicitEndRef.current = true;
    const callRoomId =
      currentCallDataRef.current?.session.callRoomId ??
      storedCallData?.session.callRoomId;
    void (async () => {
      try {
        if (callRoomId) await endCallRoom(callRoomId);
      } catch {
        // This is an explicit leave. A failed best-effort end request must not
        // trap the user on an unrecoverable connection screen.
      } finally {
        clearCallSessionStorage();
        navigate(ROUTES.home, { replace: true });
      }
    })();
  };

  if (roomEnded) {
    return (
      <main className="call-page call-waiting-page" data-status="ended">
        <section className="call-target-state" aria-live="polite">
          <h1>통화가 종료되었어요</h1>
          <p>종료된 통화방의 연결 정보를 정리했어요.</p>
          <Button onClick={() => navigate(ROUTES.home, { replace: true })}>
            확인
          </Button>
        </section>
      </main>
    );
  }

  if (!callData) {
    if (!storedCallData) return null;
    return (
      <main className="call-page call-waiting-page">
        <section className="call-target-state" aria-live="polite">
          <h1>{restoring ? "통화를 다시 연결하고 있어요" : "통화 연결을 복원하지 못했어요"}</h1>
        </section>
        {shouldShowParentConnectionOverlay(connectionState) && (
          <CallConnectionOverlay
            onHome={returnHomeFromConnectionError}
            onLogin={() => navigate(ROUTES.login, { replace: true })}
            onRetry={retryConnection}
            state={connectionState}
          />
        )}
      </main>
    );
  }

  const leaveCall = async () => {
    explicitEndRef.current = true;
    try {
      await endCallRoom(callData.session.callRoomId);
    } catch (leaveError) {
      if (
        leaveError instanceof CallRoomApiError &&
        leaveError.status === 401
      ) {
        clearCallSessionStorage();
        // requestApiData already tried refresh + retry. If the refresh
        // session is also expired, do not leave the user stuck in the room
        // just because the best-effort end request could not be authorized.
        navigate(ROUTES.call, { replace: true });
        return;
      }

      setError(
        leaveError instanceof Error
          ? leaveError.message
          : "통화방을 종료하지 못했어요.",
      );
      explicitEndRef.current = false;
      return;
    }

    if (shouldClearParentCallSession("EXPLICIT_LEAVE")) {
      clearCallSessionStorage();
    }
    navigate(ROUTES.call, { replace: true });
  };

  const endCall = async () => {
    explicitEndRef.current = true;
    try {
      const finalTiming = await endCallRoom(callData.session.callRoomId);
      const endedCallData: CallData = {
        ...callData,
        session: {
          ...callData.session,
          ...finalTiming,
          roomStatus: "ENDED",
        },
      };
      currentCallDataRef.current = endedCallData;
      setCallData(endedCallData);
      if (shouldClearParentCallSession("EXPLICIT_END")) {
        clearCallSessionStorage();
      }
    } catch (endError) {
      if (endError instanceof CallRoomApiError && endError.status === 401) {
        clearCallSessionStorage();
        return;
      }

      explicitEndRef.current = false;
      throw endError;
    }
  };

  const finishCall = () => {
    explicitEndRef.current = true;
    clearCallSessionStorage();
    navigate(ROUTES.home, { replace: true });
  };

  const regenerateInvite = async () => {
    setError(null);
    setConnectEnabled(false);
    explicitEndRef.current = true;
    try {
      const session = await replaceActiveCallRoom(callData.session.childId);
      const nextCallData = { ...callData, session };
      saveParentCallSession(nextCallData);
      currentCallDataRef.current = nextCallData;
      recoveryAttemptRef.current = 0;
      setChildJoined(false);
      setCallData(nextCallData);
      setConnectEnabled(true);
      return session.inviteUrl;
    } finally {
      explicitEndRef.current = false;
    }
  };

  return (
    <>
      <LiveKitRoomProvider
        key={callData.session.callRoomId}
        callRoomId={callData.session.callRoomId}
        className={`call-connecting-root${childJoined ? " is-call-active" : ""}`}
        connect={connectEnabled}
        livekitToken={callData.session.livekitToken}
        livekitUrl={callData.session.livekitUrl}
        onConnected={handleLiveKitConnected}
        onConnecting={handleLiveKitConnecting}
        onDisconnected={handleLiveKitDisconnected}
        onError={handleLiveKitError}
        onMediaDeviceFailure={handleMediaDeviceFailure}
        onReconnected={handleLiveKitReconnected}
        onReconnecting={handleLiveKitReconnecting}
        role="PARENT"
      >
        <CallConnectingExperience
          callData={callData}
          childJoined={childJoined}
          error={error}
          onBeforeEnd={endCall}
          onChildJoined={() => setChildJoined(true)}
          onEnd={finishCall}
          onLeave={() => void leaveCall()}
          onError={(livekitError) => setError(livekitError.message)}
          onRegenerate={regenerateInvite}
          onResyncTiming={() =>
            getCallRoomTiming(callData.session.callRoomId)
          }
        />
      </LiveKitRoomProvider>
      {shouldShowParentConnectionOverlay(connectionState) && (
        <CallConnectionOverlay
          onHome={returnHomeFromConnectionError}
          onLogin={() => navigate(ROUTES.login, { replace: true })}
          onRetry={retryConnection}
          state={connectionState}
        />
      )}
    </>
  );
}

function CallConnectingExperience({
  callData,
  childJoined,
  error,
  onBeforeEnd,
  onChildJoined,
  onEnd,
  onLeave,
  onError,
  onRegenerate,
  onResyncTiming,
}: {
  callData: CallData;
  childJoined: boolean;
  error: string | null;
  onBeforeEnd: () => Promise<void>;
  onChildJoined: () => void;
  onEnd: () => void;
  onLeave: () => void;
  onError: (error: Error) => void;
  onRegenerate: () => Promise<string>;
  onResyncTiming: () => ReturnType<typeof getCallRoomTiming>;
}) {
  const microphone = useMicrophoneToggle();
  const camera = useCameraToggle();
  const remoteParticipants = useRemoteParticipants();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle",
  );
  const [inviteLink, setInviteLink] = useState(callData.session.inviteUrl);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const regenerateInFlightRef = useRef(false);
  const [regenerateStatus, setRegenerateStatus] = useState<
    "idle" | "done" | "error"
  >("idle");
  const profileImage =
    callData.childProfileImage || FIGMA_ASSETS.registerAvatar;

  useEffect(() => {
    if (remoteParticipants.length > 0) onChildJoined();
  }, [onChildJoined, remoteParticipants.length]);

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  };

  const regenerateInviteLink = async () => {
    if (regenerateInFlightRef.current) return;

    regenerateInFlightRef.current = true;
    setIsRegenerating(true);
    setRegenerateStatus("idle");
    try {
      const nextInviteLink = await onRegenerate();
      setInviteLink(nextInviteLink);
      setCopyStatus("idle");
      setRegenerateStatus("done");
    } catch (regenerateError) {
      setRegenerateStatus("error");
      onError(
        regenerateError instanceof Error
          ? regenerateError
          : new Error("링크를 재생성하지 못했어요."),
      );
    } finally {
      regenerateInFlightRef.current = false;
      setIsRegenerating(false);
    }
  };

  const toggleMicrophone = () => {
    void microphone.toggle().catch((microphoneError) => {
      onError(
        microphoneError instanceof Error
          ? microphoneError
          : new Error("마이크 상태를 바꾸지 못했어요."),
      );
    });
  };
  const toggleCamera = () => {
    void camera.toggle().catch((cameraError) => {
      onError(
        cameraError instanceof Error
          ? cameraError
          : new Error("카메라 상태를 바꾸지 못했어요."),
      );
    });
  };

  if (childJoined) {
    return (
      <ParentVideoCallExperience
        callRoomId={callData.session.callRoomId}
        childId={callData.session.childId}
        childName={callData.childName}
        childProfileImage={callData.childProfileImage}
        onBeforeEnd={onBeforeEnd}
        onEnd={onEnd}
        onError={onError}
        onResyncTiming={onResyncTiming}
        timing={callData.session}
        viewerRole="PARENT"
      />
    );
  }

  return (
    <div className="call-page call-waiting-page">
      <header className="call-waiting-heading">
        <div className="call-waiting-child">
          <img src={profileImage} alt="" />
          <h1>{callData.childName}와 연결 중</h1>
        </div>
        <span
          className="call-loading-status"
          role="status"
          aria-live="polite"
        >
          <LoadingDots className="call-loading-dots" />
          <span className="sr-only">
            아이가 들어오기를 기다리고 있어요.
          </span>
        </span>
      </header>

      <section
        className="call-waiting-content"
        aria-label="영상통화 연결 대기 화면"
      >
        <div className="call-waiting-video">
          <div
            className="call-waiting-local-video"
            aria-label="내 카메라 미리보기"
          >
            <LocalVideo
              cameraTransition={camera.transition}
              label="나"
              profileImage={parentCameraOffProfile}
            />
          </div>
          <div
            className="call-waiting-video-controls"
            aria-label="통화 장치 설정"
          >
            <CallControlButton
              active={microphone.enabled}
              aria-disabled={microphone.pending}
              icon={
                <img
                  alt=""
                  className="is-microphone-icon"
                  src={microphoneIcon}
                />
              }
              hideLabel
              label="마이크"
              onClick={toggleMicrophone}
              tooltip={microphone.enabled ? "마이크 끄기" : "마이크 켜기"}
            />
            <CallControlButton
              active={camera.enabled}
              aria-disabled={camera.pending}
              icon={
                <img
                  alt=""
                  className="is-camera-icon"
                  src={cameraIcon}
                />
              }
              hideLabel
              label="카메라"
              onClick={toggleCamera}
              tooltip={camera.enabled ? "카메라 끄기" : "카메라 켜기"}
            />
          </div>
        </div>

        <div className="call-waiting-link-card">
          <strong>영상통화 방 링크</strong>
          <button
            className="call-waiting-copy-link"
            type="button"
            aria-label={
              copyStatus === "copied"
                ? "영상통화 방 링크 복사됨"
                : "영상통화 방 링크 복사"
            }
            onClick={() => void copyInviteLink()}
          >
            <span className="call-waiting-copy-icon" aria-hidden="true">
              <img src={copyIcon} alt="" />
            </span>
            <u>{inviteLink}</u>
          </button>
          <button
            className="call-waiting-regenerate-link"
            type="button"
            aria-label="영상통화 방 링크 재생성"
            disabled={isRegenerating}
            onClick={() => void regenerateInviteLink()}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M20 6v5h-5" />
              <path d="M4 18v-5h5" />
              <path d="M6.1 9a7 7 0 0 1 11.5-2.6L20 9" />
              <path d="m4 15 2.4 2.6A7 7 0 0 0 17.9 15" />
            </svg>
            <span className="call-control-tooltip" aria-hidden="true" role="tooltip">
              링크 재생성
            </span>
          </button>
          <span className="sr-only" aria-live="polite">
            {copyStatus === "copied"
              ? "링크를 복사했어요."
              : copyStatus === "error"
                ? "링크를 복사하지 못했어요."
                : ""}
            {regenerateStatus === "done"
              ? "새 링크를 생성했어요. 기존 링크는 사용할 수 없어요."
              : regenerateStatus === "error"
                ? "링크를 재생성하지 못했어요."
                : ""}
          </span>
        </div>

        {error && (
          <p className="role-call-toast" role="alert">
            {error}
          </p>
        )}

        <Button className="call-waiting-end-button" onClick={onLeave}>
          종료
        </Button>
      </section>
    </div>
  );
}
