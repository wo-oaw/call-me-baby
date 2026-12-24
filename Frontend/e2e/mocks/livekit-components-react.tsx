import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  ParticipantEvent,
  RoomEvent,
  Track,
} from "livekit-client";

type Listener = (...args: unknown[]) => void;
type ConnectionRecord = {
  active: boolean;
  roomId: number | null;
  serverUrl: string;
  token: string;
};
type Instrumentation = {
  connections: ConnectionRecord[];
  disconnectCount: number;
  listenerAdds: Record<string, number>;
  listenerRemoves: Record<string, number>;
  messages: Array<{ bytes: number[]; topic?: string }>;
  publishCount: number;
  emit: (event: "reconnecting" | "reconnected" | "disconnected") => void;
  receive: (message: { bytes: number[]; topic?: string }) => void;
};

declare global {
  interface Window {
    __CALL_E2E_LIVEKIT__?: Instrumentation;
  }
}

function instrumentation(): Instrumentation {
  if (!window.__CALL_E2E_LIVEKIT__) {
    window.__CALL_E2E_LIVEKIT__ = {
      connections: [],
      disconnectCount: 0,
      listenerAdds: {},
      listenerRemoves: {},
      messages: [],
      publishCount: 0,
      emit: () => undefined,
      receive: () => undefined,
    };
  }
  return window.__CALL_E2E_LIVEKIT__;
}

class FakeEmitter {
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, listener: Listener) {
    const listeners = this.listeners.get(event) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    const metrics = instrumentation();
    metrics.listenerAdds[event] = (metrics.listenerAdds[event] ?? 0) + 1;
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    const metrics = instrumentation();
    metrics.listenerRemoves[event] = (metrics.listenerRemoves[event] ?? 0) + 1;
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
}

class FakeParticipant extends FakeEmitter {
  identity: string;
  isLocal: boolean;
  isCameraEnabled = true;
  isMicrophoneEnabled = true;
  isSpeaking = false;
  connectionQuality = ConnectionQuality.Excellent;
  audioTrackPublications = new Map();
  publishData: (
    payload: Uint8Array,
    options?: { topic?: string },
  ) => Promise<void> = async () => undefined;

  constructor(identity: string, isLocal: boolean) {
    super();
    this.identity = identity;
    this.isLocal = isLocal;
  }

  getTrackPublication(source: string) {
    return {
      isMuted: false,
      source,
      track: {
        source,
        mediaStreamTrack: {
          id: `${this.identity}-${source}-media`,
          readyState: "live",
          stop() {},
        },
      },
      trackSid: `${this.identity}-${source}`,
    };
  }

  setVolume() {}
  async setCameraEnabled(enabled: boolean) { this.isCameraEnabled = enabled; }
  async setMicrophoneEnabled(enabled: boolean) { this.isMicrophoneEnabled = enabled; }
  async unpublishTrack(track: { mediaStreamTrack?: { readyState: string; stop: () => void } }) {
    if (track.mediaStreamTrack) {
      track.mediaStreamTrack.stop();
      track.mediaStreamTrack.readyState = "ended";
    }
    this.isMicrophoneEnabled = false;
  }
}

class FakeRoom extends FakeEmitter {
  state = ConnectionState.Disconnected;
  localParticipant = new FakeParticipant("local-e2e", true);
  remoteParticipant = new FakeParticipant("remote-e2e", false);
  remoteParticipants = new Map([["remote-e2e", this.remoteParticipant]]);
  connectedToken: string | null = null;
  record: ConnectionRecord | null = null;
  private channel: BroadcastChannel | null = null;

  constructor() {
    super();
    this.localParticipant.publishData = async (
      payload: Uint8Array,
      options?: { topic?: string },
    ) => {
      instrumentation().publishCount += 1;
      const message = { bytes: Array.from(payload), topic: options?.topic };
      instrumentation().messages.push(message);
      this.channel?.postMessage(message);
    };
  }

  connect(token: string, serverUrl: string, onConnected?: () => void) {
    if (this.connectedToken === token && this.state === ConnectionState.Connected) return;
    this.connectedToken = token;
    const roomIdMatch = token.match(/room-(\d+)/);
    const roomId = roomIdMatch ? Number(roomIdMatch[1]) : null;
    const metrics = instrumentation();
    for (const connection of metrics.connections) connection.active = false;
    this.record = { active: true, roomId, serverUrl, token };
    metrics.connections.push(this.record);
    this.channel?.close();
    this.channel = new BroadcastChannel(`call-e2e-room-${roomId ?? token}`);
    this.channel.onmessage = (message) => {
      const data = message.data as { bytes?: number[]; topic?: string };
      if (!Array.isArray(data.bytes)) return;
      this.emit(
        RoomEvent.DataReceived,
        new Uint8Array(data.bytes),
        this.remoteParticipant,
        undefined,
        data.topic,
      );
    };
    this.state = ConnectionState.Connected;
    this.emit(RoomEvent.ConnectionStateChanged, this.state);
    this.emit(RoomEvent.Connected);
    // The real SDK completes asynchronously. Deferring avoids an impossible
    // ordering where the provider's "connecting" effect runs after success.
    queueMicrotask(() => onConnected?.());
  }

  async disconnect(reason = DisconnectReason.CLIENT_INITIATED) {
    instrumentation().disconnectCount += 1;
    if (this.record) this.record.active = false;
    this.state = ConnectionState.Disconnected;
    this.emit(RoomEvent.ConnectionStateChanged, this.state);
    this.channel?.close();
    this.channel = null;
    return reason;
  }

  simulate(event: "reconnecting" | "reconnected" | "disconnected") {
    if (event === "reconnecting") {
      this.state = ConnectionState.Reconnecting;
      this.emit(RoomEvent.ConnectionStateChanged, this.state);
      this.emit(RoomEvent.Reconnecting);
      return;
    }
    if (event === "reconnected") {
      this.state = ConnectionState.Connected;
      this.emit(RoomEvent.ConnectionStateChanged, this.state);
      this.emit(RoomEvent.Reconnected);
      return;
    }
    this.state = ConnectionState.Disconnected;
    if (this.record) this.record.active = false;
    this.emit(RoomEvent.ConnectionStateChanged, this.state);
  }
}

const RoomContext = createContext<FakeRoom | null>(null);
const rooms = new Map<string, FakeRoom>();

function roomForToken(token: string) {
  let room = rooms.get(token);
  if (!room) {
    room = new FakeRoom();
    rooms.set(token, room);
  }
  return room;
}

export function LiveKitRoom({
  children,
  connect = true,
  onConnected,
  onDisconnected,
  onError,
  serverUrl,
  token,
}: {
  children: ReactNode;
  connect?: boolean;
  onConnected?: () => void;
  onDisconnected?: (reason?: number) => void;
  onError?: (error: Error) => void;
  serverUrl: string;
  token: string;
}) {
  const room = useMemo(() => roomForToken(token), [token]);
  const [, rerender] = useState(0);

  useEffect(() => {
    const metrics = instrumentation();
    metrics.emit = (event) => {
      room.simulate(event);
      if (event === "disconnected") onDisconnected?.();
      rerender((value) => value + 1);
    };
    metrics.receive = (message) => {
      room.emit(
        RoomEvent.DataReceived,
        new Uint8Array(message.bytes),
        room.remoteParticipant,
        undefined,
        message.topic,
      );
    };
  }, [onDisconnected, room]);

  useEffect(() => {
    if (!connect) return;
    try {
      room.connect(token, serverUrl, onConnected);
      rerender((value) => value + 1);
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error("mock connect failed"));
    }
  }, [connect, onConnected, onError, room, serverUrl, token]);

  return <RoomContext.Provider value={room}>{children}</RoomContext.Provider>;
}

export function useRoomContext() {
  const room = useContext(RoomContext);
  if (!room) throw new Error("LiveKitRoom mock context is missing");
  return room;
}

export function useRemoteParticipants() {
  return Array.from(useRoomContext().remoteParticipants.values());
}

export function useLocalParticipant() {
  return { localParticipant: useRoomContext().localParticipant };
}

export function useConnectionQualityIndicator() {
  return { quality: ConnectionQuality.Excellent };
}

export function useTrackVolume() { return 0; }

export function useTracks(sources: string[]) {
  const room = useRoomContext();
  return sources.flatMap((source) => [room.localParticipant, room.remoteParticipant].map(
    (participant) => ({ participant, publication: participant.getTrackPublication(source) }),
  ));
}

export const VideoTrack = forwardRef<HTMLVideoElement, Record<string, unknown>>(
  function MockVideoTrack(props, ref) {
    const { trackRef: _trackRef, ...videoProps } = props;
    return <video {...videoProps} ref={ref} />;
  },
);

export function RoomAudioRenderer() { return null; }

export type TrackReference = {
  participant: FakeParticipant;
  publication: ReturnType<FakeParticipant["getTrackPublication"]>;
};

void ParticipantEvent;
void Track;
