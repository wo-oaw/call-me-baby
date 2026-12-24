import {
  LiveKitRoom,
  RoomAudioRenderer,
  useRoomContext,
} from "@livekit/components-react";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import type {
  AudioCaptureOptions,
  DisconnectReason,
  MediaDeviceFailure,
  RoomOptions,
} from "livekit-client";
import type { CallRole } from "../../api/callRooms";
import { bindCallConnectionEvents } from "./callConnectionEvents";
import "../../styles/livekit-call.css";

const CALL_AUDIO_CAPTURE_OPTIONS = {
  autoGainControl: true,
  echoCancellation: true,
  noiseSuppression: true,
} satisfies AudioCaptureOptions;

const CALL_ROOM_OPTIONS = {
  audioCaptureDefaults: CALL_AUDIO_CAPTURE_OPTIONS,
} satisfies RoomOptions;

type LiveKitRoomProviderProps = {
  callRoomId?: number;
  className?: string;
  connect?: boolean;
  role: CallRole;
  livekitUrl: string;
  livekitToken: string;
  children: ReactNode;
  onConnecting?: () => void;
  onConnected?: () => void;
  onDisconnected?: (reason?: DisconnectReason) => void;
  onError?: (error: Error) => void;
  onMediaDeviceFailure?: (
    failure?: MediaDeviceFailure,
    kind?: MediaDeviceKind,
  ) => void;
  onReconnected?: () => void;
  onReconnecting?: () => void;
};

function CallConnectionEventBridge({
  onReconnected,
  onReconnecting,
}: Pick<
  LiveKitRoomProviderProps,
  "onReconnected" | "onReconnecting"
>) {
  const room = useRoomContext();
  const callbacksRef = useRef({ onReconnected, onReconnecting });

  useEffect(() => {
    callbacksRef.current = { onReconnected, onReconnecting };
  }, [onReconnected, onReconnecting]);

  useEffect(
    () =>
      bindCallConnectionEvents(room, {
        onReconnected: () => callbacksRef.current.onReconnected?.(),
        onReconnecting: () => callbacksRef.current.onReconnecting?.(),
      }),
    [room],
  );

  return null;
}

export function LiveKitRoomProvider({
  callRoomId,
  className = "",
  connect = true,
  role,
  livekitUrl,
  livekitToken,
  children,
  onConnecting,
  onConnected,
  onDisconnected,
  onError,
  onMediaDeviceFailure,
  onReconnected,
  onReconnecting,
}: LiveKitRoomProviderProps) {
  const onConnectingRef = useRef(onConnecting);

  useEffect(() => {
    onConnectingRef.current = onConnecting;
  }, [onConnecting]);

  useEffect(() => {
    console.info("[CallFlow] LiveKit provider rendered", {
      callRoomId,
      livekitUrl,
      participantRole: role,
      hasToken: Boolean(livekitToken),
      tokenLength: livekitToken.length,
    });
  }, [callRoomId, livekitToken, livekitUrl, role]);

  useEffect(() => {
    if (!connect) return;

    console.info("[CallFlow] LiveKit connection started", {
      livekitUrl,
      callRoomId,
    });
    onConnectingRef.current?.();
  }, [callRoomId, connect, livekitToken, livekitUrl]);

  const handleConnected = useCallback(() => {
    console.info("[CallFlow] LiveKit connection succeeded", {
      callRoomId,
    });
    onConnected?.();
  }, [callRoomId, onConnected]);

  const handleError = useCallback(
    (error: Error) => {
      console.error("[CallFlow] LiveKit connection failed", {
        name: error.name,
        message: error.message,
        stack: error.stack,
        callRoomId,
      });
      onError?.(error);
    },
    [callRoomId, onError],
  );

  return (
    <div
      className={`livekit-call-root${className ? ` ${className}` : ""}`}
      data-participant-role={role}
    >
      <LiveKitRoom
        audio={CALL_AUDIO_CAPTURE_OPTIONS}
        connect={connect}
        onConnected={handleConnected}
        onDisconnected={onDisconnected}
        onError={handleError}
        onMediaDeviceFailure={onMediaDeviceFailure}
        options={CALL_ROOM_OPTIONS}
        serverUrl={livekitUrl}
        token={livekitToken}
        video
      >
        <CallConnectionEventBridge
          onReconnected={onReconnected}
          onReconnecting={onReconnecting}
        />
        <RoomAudioRenderer />
        {children}
      </LiveKitRoom>
    </div>
  );
}
