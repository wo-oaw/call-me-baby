import { useRemoteParticipants } from "@livekit/components-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CallRoomApiError,
  clearCallSessionStorage,
  discardParentCallSession,
  endCallRoom,
  isCallRoomSessionExpired,
  readParentCallSession,
  replaceActiveCallRoom,
  saveParentCallSession,
  type CallRoomSession,
} from "../api/callRooms";
import cameraIcon from "../assets/parent-video-call/camera.svg";
import microphoneIcon from "../assets/parent-video-call/microphone.svg";
import parentCameraOffProfile from "../assets/parent-video-call/parent-camera-off-profile.png";
import copyIcon from "../src/assets/call/copy.svg";
import { Button } from "../components/common/Button";
import { CallControlButton } from "../components/common/CallControlButton";
import { LoadingDots } from "../components/common/LoadingDots";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import { LocalVideo } from "../components/video-call/LocalVideo";
import { useCameraToggle } from "../components/video-call/useCameraToggle";
import { useMicrophoneToggle } from "../components/video-call/useMicrophoneToggle";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";
import { ParentVideoCallExperience } from "./ParentVideoCallPage";

type CallData = {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
};

function isExpiredLiveKitTokenError(error: Error) {
  return /token.*expired|expired.*token|invalid claims.*expired/i.test(
    error.message,
  );
}

export function CallConnectingPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [childJoined, setChildJoined] = useState(false);
  const [connectEnabled, setConnectEnabled] = useState(true);
  const [callData, setCallData] = useState<CallData | null>(() => {
    const storedCallData = readParentCallSession();
    if (
      !storedCallData ||
      isCallRoomSessionExpired(storedCallData.session)
    ) {
      console.error("[CallFlow] stored room data restore failed", {
        callRoomId: storedCallData?.session.callRoomId,
        expiresAt: storedCallData?.session.expiresAt,
        reason: storedCallData ? "EXPIRED" : "MISSING",
      });
      discardParentCallSession(storedCallData?.session.callRoomId);
      return null;
    }

    console.info("[CallFlow] stored room data restored", {
      callRoomId: storedCallData.session.callRoomId,
      livekitUrl: storedCallData.session.livekitUrl,
      participantRole: storedCallData.session.participantRole,
      hasToken: Boolean(storedCallData.session.livekitToken),
      tokenLength: storedCallData.session.livekitToken.length,
    });

    return storedCallData;
  });

  useEffect(() => {
    console.info("[CallFlow] connecting page mounted");
  }, []);

  useEffect(() => {
    if (!callData) navigate(ROUTES.call, { replace: true });
  }, [callData, navigate]);

  useEffect(() => {
    if (!callData) return;

    const callRoomId = callData.session.callRoomId;
    const validateRestoredSession = () => {
      const storedCallData = readParentCallSession();
      if (
        !storedCallData ||
        storedCallData.session.callRoomId !== callRoomId ||
        isCallRoomSessionExpired(storedCallData.session)
      ) {
        discardParentCallSession(callRoomId);
        setConnectEnabled(false);
        navigate(ROUTES.call, { replace: true });
      }
    };
    const discardSessionForHistoryNavigation = () => {
      discardParentCallSession(callRoomId);
      setConnectEnabled(false);
      if (window.location.pathname === ROUTES.callConnecting) {
        navigate(ROUTES.call, { replace: true });
      }
    };
    const discardSessionForPageHide = () => {
      discardParentCallSession(callRoomId);
    };

    window.addEventListener("pagehide", discardSessionForPageHide);
    window.addEventListener("pageshow", validateRestoredSession);
    window.addEventListener("popstate", discardSessionForHistoryNavigation);

    return () => {
      window.removeEventListener("pagehide", discardSessionForPageHide);
      window.removeEventListener("pageshow", validateRestoredSession);
      window.removeEventListener("popstate", discardSessionForHistoryNavigation);
      if (window.location.pathname !== ROUTES.callConnecting) {
        discardParentCallSession(callRoomId);
      }
    };
  }, [callData, navigate]);

  const handleLiveKitError = useCallback(
    (livekitError: Error) => {
      if (isExpiredLiveKitTokenError(livekitError)) {
        discardParentCallSession(callData?.session.callRoomId);
        setConnectEnabled(false);
        setChildJoined(false);
      }
      setError(livekitError.message);
    },
    [callData?.session.callRoomId],
  );

  if (!callData) return null;

  const leaveCall = async () => {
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
      return;
    }

    clearCallSessionStorage();
    navigate(ROUTES.call, { replace: true });
  };

  const endCall = async () => {
    try {
      await endCallRoom(callData.session.callRoomId);
    } catch (endError) {
      if (endError instanceof CallRoomApiError && endError.status === 401) {
        clearCallSessionStorage();
        return;
      }

      throw endError;
    }
  };

  const finishCall = () => {
    clearCallSessionStorage();
    navigate(ROUTES.home, { replace: true });
  };

  const regenerateInvite = async () => {
    setError(null);
    setConnectEnabled(false);
    const session = await replaceActiveCallRoom(callData.session.childId);
    const nextCallData = { ...callData, session };
    saveParentCallSession(nextCallData);
    setChildJoined(false);
    setCallData(nextCallData);
    setConnectEnabled(true);
    return session.inviteUrl;
  };

  return (
    <LiveKitRoomProvider
      key={callData.session.callRoomId}
      callRoomId={callData.session.callRoomId}
      className={`call-connecting-root${childJoined ? " is-call-active" : ""}`}
      connect={connectEnabled}
      livekitToken={callData.session.livekitToken}
      livekitUrl={callData.session.livekitUrl}
      onError={handleLiveKitError}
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
      />
    </LiveKitRoomProvider>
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
