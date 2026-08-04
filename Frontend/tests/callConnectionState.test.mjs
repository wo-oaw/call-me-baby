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
  getCallConnectionPresentation,
  isRecoverableLiveKitConnectionError,
  shouldFinalizeCall,
  shouldStartCallRecovery,
} from "../node_modules/.tmp/components/video-call/callConnectionState.js";

test("initial connection and LiveKit reconnecting states show a busy overlay", () => {
  const connecting = getCallConnectionPresentation("connecting");
  const reconnecting = getCallConnectionPresentation("reconnecting");
  const refreshing = getCallConnectionPresentation(
    "livekit-token-refreshing",
  );

  assert.equal(connecting.visible, true);
  assert.equal(connecting.busy, true);
  assert.match(connecting.title, /연결하고/);
  assert.equal(reconnecting.visible, true);
  assert.match(reconnecting.title, /다시 연결/);
  assert.equal(refreshing.visible, true);
  assert.match(refreshing.title, /연결 정보를 새로 확인/);
});

test("connected and reconnected states remove the overlay and old errors", () => {
  assert.equal(getCallConnectionPresentation("connected").visible, false);
  assert.equal(getCallConnectionPresentation("reconnected").visible, false);
});

test("the shared overlay renders reconnect copy and a manual retry button", () => {
  const reconnectingMarkup = renderToStaticMarkup(
    createElement(CallConnectionOverlay, { state: "reconnecting" }),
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

  assert.match(reconnectingMarkup, /data-connection-state="reconnecting"/);
  assert.match(reconnectingMarkup, /통화에 다시 연결하고 있어요/);
  assert.doesNotMatch(reconnectingMarkup, /<button/);
  assert.match(networkMarkup, /인터넷 연결이 원활하지 않아요/);
  assert.match(networkMarkup, />다시 연결<\/button>/);
  assert.match(networkMarkup, />홈으로 이동<\/button>/);
  assert.equal(connectedMarkup, "");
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
