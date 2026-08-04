import {
  LiveKitRoom,
  RoomAudioRenderer,
} from "@livekit/components-react";
import type { ReactNode } from "react";
import type { CallRole } from "../../api/callRooms";
import "../../styles/livekit-call.css";

type LiveKitRoomProviderProps = {
  className?: string;
  connect?: boolean;
  role: CallRole;
  livekitUrl: string;
  livekitToken: string;
  children: ReactNode;
  onError?: (error: Error) => void;
};

export function LiveKitRoomProvider({
  className = "",
  connect = true,
  role,
  livekitUrl,
  livekitToken,
  children,
  onError,
}: LiveKitRoomProviderProps) {
  return (
    <div
      className={`livekit-call-root${className ? ` ${className}` : ""}`}
      data-participant-role={role}
    >
      <LiveKitRoom
        audio
        connect={connect}
        onError={onError}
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
