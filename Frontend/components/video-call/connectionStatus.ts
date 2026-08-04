import {
  ConnectionQuality as LiveKitConnectionQuality,
  ConnectionState,
} from "livekit-client";

export type ConnectionQuality = "excellent" | "good" | "poor";

export type ConnectionStatus =
  | ConnectionQuality
  | "connecting"
  | "disconnected"
  | "reconnecting"
  | "remote-disconnected"
  | "restored";

type ResolveConnectionStatusOptions = {
  localQuality: LiveKitConnectionQuality;
  recovered: boolean;
  remoteQualities: LiveKitConnectionQuality[];
  roomState: ConnectionState;
};

function normalizeConnectionQuality(
  quality: LiveKitConnectionQuality,
): ConnectionQuality {
  if (quality === LiveKitConnectionQuality.Excellent) return "excellent";
  if (quality === LiveKitConnectionQuality.Good) return "good";
  return "poor";
}

export function getCombinedConnectionQuality(
  roomState: ConnectionState,
  localQuality: LiveKitConnectionQuality,
  remoteQualities: LiveKitConnectionQuality[],
): ConnectionQuality {
  if (roomState !== ConnectionState.Connected || remoteQualities.length === 0) {
    return "poor";
  }

  const qualities = [localQuality, ...remoteQualities].map(
    normalizeConnectionQuality,
  );
  if (qualities.includes("poor")) return "poor";
  if (qualities.includes("good")) return "good";
  return "excellent";
}

export function isConnectionAvailable({
  localQuality,
  remoteQualities,
  roomState,
}: Omit<ResolveConnectionStatusOptions, "recovered">) {
  return (
    roomState === ConnectionState.Connected &&
    localQuality !== LiveKitConnectionQuality.Lost &&
    remoteQualities.length > 0 &&
    remoteQualities.every(
      (remoteQuality) => remoteQuality !== LiveKitConnectionQuality.Lost,
    )
  );
}

export function resolveConnectionStatus({
  localQuality,
  recovered,
  remoteQualities,
  roomState,
}: ResolveConnectionStatusOptions): ConnectionStatus {
  if (recovered) return "restored";
  if (roomState === ConnectionState.Connecting) return "connecting";
  if (
    roomState === ConnectionState.Reconnecting ||
    roomState === ConnectionState.SignalReconnecting
  ) {
    return "reconnecting";
  }
  if (
    roomState === ConnectionState.Disconnected ||
    localQuality === LiveKitConnectionQuality.Lost
  ) {
    return "disconnected";
  }
  if (
    remoteQualities.length === 0 ||
    remoteQualities.some(
      (remoteQuality) => remoteQuality === LiveKitConnectionQuality.Lost,
    )
  ) {
    return "remote-disconnected";
  }

  return getCombinedConnectionQuality(
    roomState,
    localQuality,
    remoteQualities,
  );
}
