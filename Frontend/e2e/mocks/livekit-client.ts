export const ConnectionState = {
  Disconnected: "disconnected",
  Connecting: "connecting",
  Connected: "connected",
  Reconnecting: "reconnecting",
  SignalReconnecting: "signalReconnecting",
} as const;

export const ConnectionQuality = {
  Excellent: "excellent",
  Good: "good",
  Poor: "poor",
  Lost: "lost",
  Unknown: "unknown",
} as const;

export const RoomEvent = {
  Connected: "connected",
  ConnectionStateChanged: "connectionStateChanged",
  DataReceived: "dataReceived",
  ParticipantConnected: "participantConnected",
  Reconnected: "reconnected",
  Reconnecting: "reconnecting",
  SignalReconnecting: "signalReconnecting",
} as const;

export const ParticipantEvent = {
  IsSpeakingChanged: "isSpeakingChanged",
} as const;

export const DisconnectReason = {
  CLIENT_INITIATED: 1,
} as const;

export const MediaDeviceFailure = {
  PermissionDenied: "PermissionDenied",
  NotFound: "NotFound",
} as const;

export const Track = {
  Source: {
    Camera: "camera",
    Microphone: "microphone",
  },
} as const;

export type DisconnectReason = number;
export type MediaDeviceFailure =
  (typeof MediaDeviceFailure)[keyof typeof MediaDeviceFailure];
export type Room = unknown;
