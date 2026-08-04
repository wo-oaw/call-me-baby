import {
  LiveKitRoom,
  RoomAudioRenderer,
} from "@livekit/components-react";
import { useCallback, useEffect, type ReactNode } from "react";
import type { DisconnectReason } from "livekit-client";
import type { CallRole } from "../../api/callRooms";
import "../../styles/livekit-call.css";

type LiveKitRoomProviderProps = {
  callRoomId?: number;
  className?: string;
  connect?: boolean;
  role: CallRole;
  livekitUrl: string;
  livekitToken: string;
  children: ReactNode;
  onConnected?: () => void;
  onDisconnected?: (reason?: DisconnectReason) => void;
  onError?: (error: Error) => void;
};

export function LiveKitRoomProvider({
  callRoomId,
  className = "",
  connect = true,
  role,
  livekitUrl,
  livekitToken,
  children,
  onConnected,
  onDisconnected,
  onError,
}: LiveKitRoomProviderProps) {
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
  }, [callRoomId, connect, livekitUrl]);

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
        audio
        connect={connect}
        onConnected={handleConnected}
        onDisconnected={onDisconnected}
        onError={handleError}
        serverUrl={livekitUrl}
        token={livekitToken}
        video
      >
        <RoomAudioRenderer />
        {children}
      </LiveKitRoom>
    </div>
  );
}
