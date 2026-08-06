import assert from "node:assert/strict";
import { test } from "node:test";
import { RoomEvent } from "livekit-client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CallConnectionOverlay } from "../node_modules/.tmp/components/video-call/CallConnectionOverlay.js";
import { bindCallConnectionEvents } from "../node_modules/.tmp/components/video-call/callConnectionEvents.js";
import {
  connectionStateFromGuestRecoveryFailure,
  connectionStateFromParentRecoveryFailure,
  describeMediaDeviceError,
  getCallConnectionPresentation,
  isMediaDeviceError,
  isRecoverableLiveKitConnectionError,
  shouldFinalizeCall,
  shouldStartCallRecovery,
} from "../node_modules/.tmp/components/video-call/callConnectionState.js";

test("connection progress states keep the existing call screen unobstructed", () => {
  for (const state of [
    "connecting",
    "reconnecting",
    "livekit-token-refreshing",
    "disconnected",
    "connected",
    "reconnected",
  ]) {
    assert.equal(getCallConnectionPresentation(state).visible, false);
  }
});

test("the shared overlay only renders actionable connection failures", () => {
  const connectingMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, { state: "connecting" }),
  );
  const reconnectingMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, { state: "reconnecting" }),
  );
  const refreshingMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, {
      state: "livekit-token-refreshing",
    }),
  );
  const networkMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, {
      state: "network-error",
      onHome() {},
      onRetry() {},
    }),
  );
  const connectedMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, { state: "connected" }),
  );

  assert.equal(connectingMarkup, "");
  assert.equal(reconnectingMarkup, "");
  assert.equal(refreshingMarkup, "");
  assert.match(networkMarkup, /인터넷 연결이 원활하지 않아요/);
  assert.match(networkMarkup, />다시 연결<\/button>/);
  assert.match(networkMarkup, />홈으로 이동<\/button>/);
  assert.equal(connectedMarkup, "");
});

test("media permission failures are announced separately from reconnect failures", () => {
  const permissionError = new Error("Permission denied");
  permissionError.name = "NotAllowedError";
  assert.equal(isMediaDeviceError(permissionError), true);
  assert.equal(isRecoverableLiveKitConnectionError(permissionError), false);
  assert.equal(
    describeMediaDeviceError(permissionError),
    "마이크 권한이 필요해요. 브라우저 설정에서 마이크 사용을 허용해 주세요.",
  );

  const missingDevice = new Error("Requested device not found");
  missingDevice.name = "NotFoundError";
  assert.equal(isMediaDeviceError(missingDevice), true);
  assert.match(describeMediaDeviceError(missingDevice), /찾지 못했어요/);

  const busyDevice = new Error("Could not start video source");
  busyDevice.name = "NotReadableError";
  assert.equal(isMediaDeviceError(busyDevice), true);
  assert.match(describeMediaDeviceError(busyDevice), /사용하고 있어요/);

  // 실제 연결 오류는 그대로 재연결 실패 흐름("통화 연결을 복구하지 못했어요")을 탄다.
  const connectionError = new Error("could not establish pc connection");
  connectionError.name = "ConnectionError";
  assert.equal(isMediaDeviceError(connectionError), false);
  assert.match(
    getCallConnectionPresentation("unrecoverable-error").title,
    /통화 연결을 복구하지 못했어요/,
  );
});

test("LiveKit token errors remain recoverable instead of becoming login expiry", () => {
  const livekitError = new Error("LiveKit token expired");
  livekitError.name = "ConnectionError";

  assert.equal(isRecoverableLiveKitConnectionError(livekitError), true);
  assert.equal(
    connectionStateFromParentRecoveryFailure({
      status: 401,
      code: "AUTH_REFRESH_FAILED",
    }),
    "auth-expired",
  );
  assert.equal(
    getCallConnectionPresentation("auth-expired").primaryAction,
    "login",
  );
});

test("parent auth expiry and child guest expiry render different recovery actions", () => {
  const authMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, {
      state: "auth-expired",
      onLogin() {},
    }),
  );
  const guestMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, {
      state: "guest-session-expired",
      onRecheckInvite() {},
    }),
  );

  assert.match(authMarkup, /로그인 정보가 만료되었습니다/);
  assert.match(authMarkup, />다시 로그인<\/button>/);
  assert.doesNotMatch(authMarkup, /초대 링크 다시 확인/);
  assert.match(guestMarkup, /통화 연결 정보가 만료되었어요/);
  assert.match(guestMarkup, />초대 링크 다시 확인<\/button>/);
  assert.doesNotMatch(guestMarkup, /다시 로그인/);
});

test("guest expiry, room end, forbidden and transient failures stay distinct", () => {
  assert.equal(
    connectionStateFromGuestRecoveryFailure({
      status: 401,
      code: "INVALID_GUEST_SESSION",
    }),
    "guest-session-expired",
  );
  assert.equal(
    connectionStateFromGuestRecoveryFailure({
      status: 400,
      code: "INVALID_STATUS_TRANSITION",
    }),
    "room-ended",
  );
  assert.equal(
    connectionStateFromGuestRecoveryFailure({
      status: 403,
      code: "FORBIDDEN",
    }),
    "forbidden",
  );
  assert.equal(
    connectionStateFromGuestRecoveryFailure({ status: 503 }),
    "network-error",
  );
  assert.equal(
    getCallConnectionPresentation("guest-session-expired").primaryAction,
    "recheck-invite",
  );
  assert.equal(
    getCallConnectionPresentation("network-error").primaryAction,
    "retry",
  );
});

test("manual recovery is blocked while connected, leaving, ended, or in flight", () => {
  assert.equal(
    shouldStartCallRecovery({
      connected: false,
      explicitLeave: false,
      inFlight: false,
      roomEnded: false,
    }),
    true,
  );

  for (const guard of [
    { connected: true, explicitLeave: false, inFlight: false, roomEnded: false },
    { connected: false, explicitLeave: true, inFlight: false, roomEnded: false },
    { connected: false, explicitLeave: false, inFlight: true, roomEnded: false },
    { connected: false, explicitLeave: false, inFlight: false, roomEnded: true },
  ]) {
    assert.equal(shouldStartCallRecovery(guard), false);
  }
});

test("a temporary disconnect does not finalize the call during the backend grace period", () => {
  assert.equal(shouldFinalizeCall({}), false);
  assert.equal(shouldFinalizeCall({ explicitLeave: true }), true);
  assert.equal(shouldFinalizeCall({ backendRoomEnded: true }), true);
  assert.equal(shouldFinalizeCall({ forbidden: true }), true);
});

test("LiveKit reconnect listeners are registered once and removed by cleanup", () => {
  class MockRoom {
    listeners = new Map();

    on(event, listener) {
      const listeners = this.listeners.get(event) ?? new Set();
      listeners.add(listener);
      this.listeners.set(event, listeners);
      return this;
    }

    off(event, listener) {
      this.listeners.get(event)?.delete(listener);
      return this;
    }

    emit(event) {
      for (const listener of this.listeners.get(event) ?? []) listener();
    }

    count(event) {
      return this.listeners.get(event)?.size ?? 0;
    }
  }

  const room = new MockRoom();
  let reconnectingCount = 0;
  let reconnectedCount = 0;
  const bind = () =>
    bindCallConnectionEvents(room, {
      onReconnected: () => {
        reconnectedCount += 1;
      },
      onReconnecting: () => {
        reconnectingCount += 1;
      },
    });

  const firstCleanup = bind();
  assert.equal(room.count(RoomEvent.Reconnecting), 1);
  assert.equal(room.count(RoomEvent.SignalReconnecting), 1);
  assert.equal(room.count(RoomEvent.Reconnected), 1);
  firstCleanup();

  const secondCleanup = bind();
  room.emit(RoomEvent.Reconnecting);
  room.emit(RoomEvent.SignalReconnecting);
  room.emit(RoomEvent.Reconnected);
  assert.equal(reconnectingCount, 2);
  assert.equal(reconnectedCount, 1);
  secondCleanup();

  assert.equal(room.count(RoomEvent.Reconnecting), 0);
  assert.equal(room.count(RoomEvent.SignalReconnecting), 0);
  assert.equal(room.count(RoomEvent.Reconnected), 0);
});
