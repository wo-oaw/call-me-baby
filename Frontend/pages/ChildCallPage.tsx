import { useRoomContext } from "@livekit/components-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, type DisconnectReason } from "livekit-client";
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
  connect?: boolean;
  parentName?: string;
  recoveryError?: string | null;
  onBeforeEnd?: () => Promise<void>;
  onConnected?: () => void;
  onConnectionError?: (error: Error) => void;
  onDisconnected?: (reason?: DisconnectReason) => void;
  onEnd: () => void;
  onRetry?: () => void;
};

export function ChildCallPage({
  session,
  childName,
  childProfileImage = null,
  connect = true,
  parentName,
  recoveryError = null,
  onBeforeEnd,
  onConnected,
  onConnectionError,
  onDisconnected,
  onEnd,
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
        onDisconnected={onDisconnected}
        onError={(livekitError) => {
          setError(livekitError.message);
          onConnectionError?.(livekitError);
        }}
        role="CHILD"
      >
        <ChildCallExperience
          childName={childName}
          childProfileImage={childProfileImage}
          onBeforeEnd={onBeforeEnd}
          onEnd={onEnd}
          onError={(livekitError) => setError(livekitError.message)}
          parentName={parentName}
        />
      </LiveKitRoomProvider>
      {(recoveryError || error) && (
        <p className="role-call-toast" role="status">
          {recoveryError ?? error}
          {recoveryError && onRetry && (
            <button onClick={onRetry} type="button">다시 연결</button>
          )}
        </p>
      )}
    </>
  );
}

function ChildCallExperience({
  childName,
  childProfileImage,
  parentName,
  onBeforeEnd,
  onEnd,
  onError,
}: Omit<
  ChildCallPageProps,
  | "session"
  | "connect"
  | "recoveryError"
  | "onConnected"
  | "onConnectionError"
  | "onDisconnected"
  | "onRetry"
> & {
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
      childName={childName}
      childProfileImage={childProfileImage}
      onBeforeEnd={onBeforeEnd}
      onEnd={finishCall}
      onError={onError}
      parentName={parentName}
      viewerRole="CHILD"
    />
  );
}
