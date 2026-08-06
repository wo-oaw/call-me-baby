import { useRoomContext } from "@livekit/components-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, type DisconnectReason } from "livekit-client";
import {
  reissueGuestLiveKitToken,
  type GuestCallSession,
} from "../api/callRooms";
import { CallConnectionOverlay } from "../components/video-call/CallConnectionOverlay";
import {
  describeMediaDeviceError,
  isMediaDeviceError,
  type CallConnectionState,
} from "../components/video-call/callConnectionState";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import {
  CALL_LIFECYCLE_DATA_TOPIC,
  isCallEndedPayload,
} from "../components/video-call/callLifecycleChannel";
import { ParentVideoCallExperience } from "./ParentVideoCallPage";

type ChildCallPageProps = {
  session: GuestCallSession;
  childId?: number;
  childName: string;
  childProfileImage?: string | null;
  connect?: boolean;
  connectionState: CallConnectionState | null;
  parentName?: string;
  onBeforeEnd?: () => Promise<void>;
  onConnected?: () => void;
  onConnecting?: () => void;
  onConnectionError?: (error: Error) => void;
  onDisconnected?: (reason?: DisconnectReason) => void;
  onEnd: () => void;
  onHome?: () => void;
  onRecheckInvite?: () => void;
  onReconnected?: () => void;
  onReconnecting?: () => void;
  onRetry?: () => void;
};

export function ChildCallPage({
  session,
  childId,
  childName,
  childProfileImage = null,
  connect = true,
  connectionState,
  parentName,
  onBeforeEnd,
  onConnected,
  onConnecting,
  onConnectionError,
  onDisconnected,
  onEnd,
  onHome,
  onRecheckInvite,
  onReconnected,
  onReconnecting,
  onRetry,
}: ChildCallPageProps) {
  const [error, setError] = useState<string | null>(null);

  if (session.participantRole !== "CHILD") {
    return (
      <div className="role-call-error" role="alert">
        <strong>아이 통화 권한을 확인할 수 없어요.</strong>
        <span>초대 링크를 다시 열어 주세요.</span>
        <button onClick={onEnd} type="button">초대 화면으로</button>
      </div>
    );
  }

  return (
    <>
      <LiveKitRoomProvider
        callRoomId={session.callRoomId}
        connect={connect}
        livekitToken={session.livekitToken}
        livekitUrl={session.livekitUrl}
        onConnected={() => {
          setError(null);
          onConnected?.();
        }}
        onConnecting={onConnecting}
        onDisconnected={onDisconnected}
        onError={(connectionError) => {
          if (isMediaDeviceError(connectionError)) {
            // 권한 거부·장치 실패는 연결 장애가 아니므로 재연결 흐름을 타지
            // 않고, 방 연결을 유지한 채 권한 안내 문구만 보여준다.
            setError(describeMediaDeviceError(connectionError));
            return;
          }
          onConnectionError?.(connectionError);
        }}
        onReconnected={onReconnected}
        onReconnecting={onReconnecting}
        role="CHILD"
      >
        <ChildCallExperience
          callRoomId={session.callRoomId}
          childId={childId}
          childName={childName}
          childProfileImage={childProfileImage}
          onBeforeEnd={onBeforeEnd}
          onEnd={onEnd}
          onError={(livekitError) => setError(livekitError.message)}
          parentName={parentName}
          session={session}
        />
      </LiveKitRoomProvider>
      {error && (
        <p className="role-call-toast" role="status">
          {error}
        </p>
      )}
      <CallConnectionOverlay
        homeLabel="탭 닫기"
        onHome={onHome}
        onRecheckInvite={onRecheckInvite}
        onRetry={onRetry}
        state={connectionState}
      />
    </>
  );
}

function ChildCallExperience({
  callRoomId,
  childId,
  childName,
  childProfileImage,
  parentName,
  onBeforeEnd,
  onEnd,
  onError,
  session,
}: Omit<
  ChildCallPageProps,
  | "connect"
  | "connectionState"
  | "onConnected"
  | "onConnecting"
  | "onConnectionError"
  | "onDisconnected"
  | "onHome"
  | "onRecheckInvite"
  | "onReconnected"
  | "onReconnecting"
  | "onRetry"
> & {
  callRoomId: number;
  onError: (error: Error) => void;
}) {
  const room = useRoomContext();
  const endedRef = useRef(false);
  const finishCall = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    onEnd();
  }, [onEnd]);

  useEffect(() => {
    const handleData = (
      payload: Uint8Array,
      _participant?: unknown,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (
        topic === CALL_LIFECYCLE_DATA_TOPIC &&
        isCallEndedPayload(payload)
      ) {
        finishCall();
      }
    };

    room.on(RoomEvent.DataReceived, handleData);

    return () => {
      room.off(RoomEvent.DataReceived, handleData);
    };
  }, [finishCall, room]);

  return (
    <ParentVideoCallExperience
      callRoomId={callRoomId}
      childId={childId}
      childName={childName}
      childProfileImage={childProfileImage}
      onBeforeEnd={onBeforeEnd}
      onEnd={finishCall}
      onError={onError}
      onResyncTiming={async () =>
        reissueGuestLiveKitToken(session.guestSessionToken)
      }
      parentName={parentName}
      timing={session}
      viewerRole="CHILD"
    />
  );
}
