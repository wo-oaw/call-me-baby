import { RoomEvent, type Room } from "livekit-client";

type CallConnectionEventCallbacks = {
  onReconnected?: () => void;
  onReconnecting?: () => void;
};

export function bindCallConnectionEvents(
  room: Pick<Room, "off" | "on">,
  callbacks: CallConnectionEventCallbacks,
) {
  const handleReconnecting = () => callbacks.onReconnecting?.();
  const handleReconnected = () => callbacks.onReconnected?.();

  room.on(RoomEvent.Reconnecting, handleReconnecting);
  room.on(RoomEvent.SignalReconnecting, handleReconnecting);
  room.on(RoomEvent.Reconnected, handleReconnected);

  return () => {
    room.off(RoomEvent.Reconnecting, handleReconnecting);
    room.off(RoomEvent.SignalReconnecting, handleReconnecting);
    room.off(RoomEvent.Reconnected, handleReconnected);
  };
}
