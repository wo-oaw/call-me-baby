import { useRoomContext } from "@livekit/components-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent } from "livekit-client";
import type { GuestCallSession } from "../api/callRooms";
import { LiveKitRoomProvider } from "../components/video-call/LiveKitRoomProvider";
import {
  CALL_LIFECYCLE_DATA_TOPIC,
  isCallEndedPayload,
} from "../components/video-call/callLifecycleChannel";
import { ParentVideoCallExperience } from "./ParentVideoCallPage";

type ChildCallPageProps = {
  session: GuestCallSession;
  childName: string;
  childProfileImage?: string | null;
  parentName?: string;
  onEnd: () => void;
};

export function ChildCallPage({
  session,
  childName,
  childProfileImage = null,
  parentName,
  onEnd,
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
        livekitToken={session.livekitToken}
        livekitUrl={session.livekitUrl}
        onError={(livekitError) => setError(livekitError.message)}
        role="CHILD"
      >
        <ChildCallExperience
          childName={childName}
          childProfileImage={childProfileImage}
          onEnd={onEnd}
          onError={(livekitError) => setError(livekitError.message)}
          parentName={parentName}
        />
      </LiveKitRoomProvider>
      {error && <p className="role-call-toast" role="status">{error}</p>}
    </>
  );
}

function ChildCallExperience({
  childName,
  childProfileImage,
  parentName,
  onEnd,
  onError,
}: Omit<ChildCallPageProps, "session"> & {
  onError: (error: Error) => void;
}) {
  const room = useRoomContext();
  const endedRef = useRef(false);
  const disconnectTimerRef = useRef<number | null>(null);
  const cancelDisconnectTimer = useCallback(() => {
    if (disconnectTimerRef.current === null) return;
    window.clearTimeout(disconnectTimerRef.current);
    disconnectTimerRef.current = null;
  }, []);
  const finishCall = useCallback(() => {
    if (endedRef.current) return;
    cancelDisconnectTimer();
    endedRef.current = true;
    onEnd();
  }, [cancelDisconnectTimer, onEnd]);

  useEffect(() => {
    const handleParticipantDisconnected = () => {
      if (room.remoteParticipants.size > 0) return;
      cancelDisconnectTimer();
      disconnectTimerRef.current = window.setTimeout(
        finishCall,
        4000,
      );
    };
    const handleParticipantConnected = () => cancelDisconnectTimer();
    const handleReconnected = () => {
      if (room.remoteParticipants.size > 0) cancelDisconnectTimer();
    };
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

    room.on(RoomEvent.Disconnected, finishCall);
    room.on(RoomEvent.DataReceived, handleData);
    room.on(RoomEvent.ParticipantConnected, handleParticipantConnected);
    room.on(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);
    room.on(RoomEvent.Reconnected, handleReconnected);

    return () => {
      cancelDisconnectTimer();
      room.off(RoomEvent.Disconnected, finishCall);
      room.off(RoomEvent.DataReceived, handleData);
      room.off(RoomEvent.ParticipantConnected, handleParticipantConnected);
      room.off(
        RoomEvent.ParticipantDisconnected,
        handleParticipantDisconnected,
      );
      room.off(RoomEvent.Reconnected, handleReconnected);
    };
  }, [cancelDisconnectTimer, finishCall, room]);

  return (
    <ParentVideoCallExperience
      childName={childName}
      childProfileImage={childProfileImage}
      onEnd={finishCall}
      onError={onError}
      parentName={parentName}
      viewerRole="CHILD"
    />
  );
}
