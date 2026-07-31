import {
  useRemoteParticipants,
  useTrackToggle,
} from "@livekit/components-react";
import { useEffect, useState } from "react";
import { Track } from "livekit-client";
import { useLocation, useNavigate } from "react-router-dom";
import {
  CallRoomApiError,
  clearCallSessionStorage,
  endCallRoom,
  readParentCallSession,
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
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";

type ParentCallLocationState = {
  session?: CallRoomSession;
  childName?: string;
  childProfileImage?: string | null;
};

type CallData = {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
};

export function CallConnectingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [callData] = useState<CallData | null>(() => {
    const state = location.state as ParentCallLocationState | null;
    if (state?.session && state.childName) {
      return {
        session: state.session,
        childName: state.childName,
        childProfileImage: state.childProfileImage ?? null,
      };
    }

    return readParentCallSession();
  });

  useEffect(() => {
    if (!callData) navigate(ROUTES.call, { replace: true });
  }, [callData, navigate]);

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

  return (
    <LiveKitRoomProvider
      className="call-connecting-root"
      livekitToken={callData.session.livekitToken}
      livekitUrl={callData.session.livekitUrl}
      onError={(livekitError) => setError(livekitError.message)}
      role="PARENT"
    >
      <CallConnectingExperience
        callData={callData}
        error={error}
        onLeave={() => void leaveCall()}
      />
    </LiveKitRoomProvider>
  );
}

function CallConnectingExperience({
  callData,
  error,
  onLeave,
}: {
  callData: CallData;
  error: string | null;
  onLeave: () => void;
}) {
  const navigate = useNavigate();
  const microphone = useTrackToggle({ source: Track.Source.Microphone });
  const camera = useTrackToggle({ source: Track.Source.Camera });
  const remoteParticipants = useRemoteParticipants();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle",
  );
  const profileImage =
    callData.childProfileImage || FIGMA_ASSETS.registerAvatar;

  useEffect(() => {
    if (remoteParticipants.length === 0) return;

    navigate(ROUTES.callWaiting, {
      replace: true,
      state: callData,
    });
  }, [callData, navigate, remoteParticipants.length]);

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(callData.session.inviteUrl);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  };

  const toggleMicrophone = () => void microphone.toggle();
  const toggleCamera = () => void camera.toggle();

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
            <LocalVideo label="나" profileImage={parentCameraOffProfile} />
          </div>
          <div
            className="call-waiting-video-controls"
            aria-label="통화 장치 설정"
          >
            <CallControlButton
              active={microphone.enabled}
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
            <u>{callData.session.inviteUrl}</u>
          </button>
          <span className="sr-only" aria-live="polite">
            {copyStatus === "copied"
              ? "링크를 복사했어요."
              : copyStatus === "error"
                ? "링크를 복사하지 못했어요."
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
