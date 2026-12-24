import assert from "node:assert/strict";
import test from "node:test";
import {
  ConnectionQuality,
  ConnectionState,
} from "livekit-client";
import {
  isConnectionAvailable,
  resolveConnectionStatus,
} from "../node_modules/.tmp/connectionStatus.mjs";

const connected = {
  localQuality: ConnectionQuality.Excellent,
  recovered: false,
  remoteQualities: [ConnectionQuality.Excellent],
  roomState: ConnectionState.Connected,
};

const statusCases = [
  ["최초 연결", { roomState: ConnectionState.Connecting }, "connecting"],
  ["재연결", { roomState: ConnectionState.Reconnecting }, "reconnecting"],
  [
    "시그널 재연결",
    { roomState: ConnectionState.SignalReconnecting },
    "reconnecting",
  ],
  ["로컬 연결 종료", { roomState: ConnectionState.Disconnected }, "disconnected"],
  ["로컬 품질 유실", { localQuality: ConnectionQuality.Lost }, "disconnected"],
  ["상대방 미접속", { remoteQualities: [] }, "remote-disconnected"],
  [
    "상대방 품질 유실",
    { remoteQualities: [ConnectionQuality.Lost] },
    "remote-disconnected",
  ],
  ["연결 복구", { recovered: true }, "restored"],
  ["양쪽 쾌적", {}, "excellent"],
  ["로컬 양호", { localQuality: ConnectionQuality.Good }, "good"],
  ["상대방 양호", { remoteQualities: [ConnectionQuality.Good] }, "good"],
  ["로컬 불량", { localQuality: ConnectionQuality.Poor }, "poor"],
  ["상대방 불량", { remoteQualities: [ConnectionQuality.Poor] }, "poor"],
  ["로컬 품질 미확인", { localQuality: ConnectionQuality.Unknown }, "poor"],
  [
    "상대방 품질 미확인",
    { remoteQualities: [ConnectionQuality.Unknown] },
    "poor",
  ],
];

for (const [name, overrides, expected] of statusCases) {
  test(name, () => {
    assert.equal(
      resolveConnectionStatus({ ...connected, ...overrides }),
      expected,
    );
  });
}

test("양쪽이 연결된 경우에만 복구 가능한 상태로 판정한다", () => {
  assert.equal(isConnectionAvailable(connected), true);
  assert.equal(
    isConnectionAvailable({
      ...connected,
      remoteQualities: [ConnectionQuality.Lost],
    }),
    false,
  );
  assert.equal(
    isConnectionAvailable({
      ...connected,
      roomState: ConnectionState.Reconnecting,
    }),
    false,
  );
});
