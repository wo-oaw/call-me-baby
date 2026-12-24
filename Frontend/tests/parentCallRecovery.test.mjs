import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import {
  clearCallSessionStorage,
  getCanvasSnapshot,
  PARENT_CALL_SESSION_STORAGE_KEY,
  readFreshParentCallConnection,
  readParentCallSession,
  reissueParentLiveKitToken,
  saveCanvasSnapshot,
  saveParentCallSession,
} from "../node_modules/.tmp/api/callRooms.js";
import {
  classifyParentCallRecoveryFailure,
  shouldClearParentCallSession,
  shouldShowParentConnectionOverlay,
} from "../node_modules/.tmp/components/video-call/parentCallRecovery.js";

class MemoryStorage {
  #values = new Map();

  clear() {
    this.#values.clear();
  }

  getItem(key) {
    return this.#values.get(key) ?? null;
  }

  removeItem(key) {
    this.#values.delete(key);
  }

  setItem(key, value) {
    this.#values.set(key, String(value));
  }
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.localStorage = new MemoryStorage();
  globalThis.document = { cookie: "XSRF-TOKEN=test-csrf" };
  globalThis.window = {
    dispatchEvent() {},
    setTimeout,
  };
  sessionStorage.setItem("accessToken", "spring-access-token");
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function parentCallSession(livekitToken = "old-livekit-token") {
  return {
    callRoomId: 390,
    childId: 15,
    roomStatus: "ACTIVE",
    inviteToken: "invite-390",
    inviteUrl: "https://example.test/call/invites/invite-390",
    livekitUrl: "wss://old-livekit.example.test",
    livekitToken,
    participantRole: "PARENT",
    expiresAt: "2026-08-05T00:00:00Z",
    startedAt: "2026-08-04T23:58:30Z",
    endedAt: null,
    elapsedSeconds: 90,
    serverNow: "2026-08-05T00:00:00Z",
  };
}

function successResponse(data) {
  return new Response(JSON.stringify({ success: true, data, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function tokenResponse(token = "new-livekit-token") {
  return {
    callRoomId: 390,
    livekitToken: token,
    livekitUrl: "wss://fresh-livekit.example.test",
    participantRole: "PARENT",
    expiresAt: "2026-08-05T01:00:00Z",
    startedAt: "2026-08-04T23:58:30Z",
    endedAt: null,
    elapsedSeconds: 90,
    serverNow: "2026-08-05T00:00:00Z",
  };
}

test("stored parent session excludes the previous LiveKit credentials", () => {
  saveParentCallSession({
    session: parentCallSession(),
    childName: "민준",
    childProfileImage: null,
  });

  const serialized = sessionStorage.getItem(PARENT_CALL_SESSION_STORAGE_KEY);
  assert.ok(serialized);
  assert.equal(serialized.includes("old-livekit-token"), false);
  assert.equal(serialized.includes("old-livekit.example.test"), false);
  assert.equal(
    readFreshParentCallConnection()?.session.livekitToken,
    "old-livekit-token",
  );
  assert.deepEqual(readParentCallSession()?.session, {
    callRoomId: 390,
    childId: 15,
    roomStatus: "ACTIVE",
    inviteToken: "invite-390",
    inviteUrl: "https://example.test/call/invites/invite-390",
    participantRole: "PARENT",
  });
});

test("page lifecycle cleanup preserves the parent session, explicit end clears it", () => {
  saveParentCallSession({
    session: parentCallSession(),
    childName: "민준",
    childProfileImage: null,
  });

  assert.equal(shouldClearParentCallSession("PAGE_HIDE"), false);
  assert.equal(shouldClearParentCallSession("REACT_CLEANUP"), false);
  assert.ok(readParentCallSession());

  assert.equal(shouldClearParentCallSession("EXPLICIT_END"), true);
  clearCallSessionStorage();
  assert.equal(sessionStorage.getItem(PARENT_CALL_SESSION_STORAGE_KEY), null);
  assert.equal(readFreshParentCallConnection(), null);
});

test("parent preparation screen never renders a busy connection overlay", () => {
  assert.equal(shouldShowParentConnectionOverlay(null), false);
  assert.equal(shouldShowParentConnectionOverlay("connecting"), false);
  assert.equal(shouldShowParentConnectionOverlay("connected"), false);
  assert.equal(shouldShowParentConnectionOverlay("reconnected"), false);
  assert.equal(shouldShowParentConnectionOverlay("reconnecting"), false);
  assert.equal(
    shouldShowParentConnectionOverlay("livekit-token-refreshing"),
    false,
  );
  assert.equal(shouldShowParentConnectionOverlay("disconnected"), false);
  assert.equal(shouldShowParentConnectionOverlay("network-error"), true);
  assert.equal(shouldShowParentConnectionOverlay("auth-expired"), true);
});

test("concurrent token recovery calls share one request and return a fresh token", async () => {
  let tokenRequestCount = 0;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /\/api\/call-rooms\/390\/livekit-token$/);
    tokenRequestCount += 1;
    return successResponse(tokenResponse());
  };

  const [first, second] = await Promise.all([
    reissueParentLiveKitToken(390),
    reissueParentLiveKitToken(390),
  ]);

  assert.equal(tokenRequestCount, 1);
  assert.equal(first.livekitToken, "new-livekit-token");
  assert.equal(second.livekitToken, "new-livekit-token");
  assert.notEqual(first.livekitToken, parentCallSession().livekitToken);
});

test("token recovery uses the existing Spring access-token refresh and retries", async () => {
  let tokenRequestCount = 0;
  let refreshRequestCount = 0;
  const authorizationHeaders = [];

  globalThis.fetch = async (url, init = {}) => {
    const path = String(url);
    if (path.endsWith("/api/auth/refresh")) {
      refreshRequestCount += 1;
      return successResponse({ accessToken: "refreshed-spring-access-token" });
    }

    if (path.endsWith("/api/call-rooms/390/livekit-token")) {
      tokenRequestCount += 1;
      authorizationHeaders.push(new Headers(init.headers).get("Authorization"));
      if (tokenRequestCount === 1) {
        return new Response(
          JSON.stringify({
            success: false,
            data: null,
            error: { code: "UNAUTHORIZED", message: "expired" },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        );
      }
      return successResponse(tokenResponse("token-after-spring-refresh"));
    }

    throw new Error(`Unexpected request: ${path}`);
  };

  const result = await reissueParentLiveKitToken(390);

  assert.equal(result.livekitToken, "token-after-spring-refresh");
  assert.equal(refreshRequestCount, 1);
  assert.equal(tokenRequestCount, 2);
  assert.deepEqual(authorizationHeaders, [
    "Bearer spring-access-token",
    "Bearer refreshed-spring-access-token",
  ]);
});

test("canvas snapshot API sends the backend DTO through authenticated refresh flow", async () => {
  let snapshotRequestCount = 0;
  let refreshRequestCount = 0;
  const authorizationHeaders = [];
  let requestBody;

  globalThis.fetch = async (url, init = {}) => {
    const path = String(url);
    if (path.endsWith("/api/auth/refresh")) {
      refreshRequestCount += 1;
      return successResponse({ accessToken: "snapshot-refreshed-token" });
    }
    if (path.endsWith("/api/call-rooms/390/canvas-snapshot")) {
      snapshotRequestCount += 1;
      authorizationHeaders.push(new Headers(init.headers).get("Authorization"));
      if (snapshotRequestCount === 1) {
        return new Response(
          JSON.stringify({
            success: false,
            data: null,
            error: { code: "UNAUTHORIZED", message: "expired" },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        );
      }
      requestBody = JSON.parse(String(init.body));
      return successResponse({
        callRoomId: 390,
        version: 2,
        savedAt: "2026-08-05T00:00:00Z",
      });
    }
    throw new Error(`Unexpected request: ${path}`);
  };

  const result = await saveCanvasSnapshot(390, {
    version: 2,
    width: 1600,
    height: 1200,
    objects: [{ type: "raster", dataUrl: "data:image/png;base64,AAAA", hasDrawing: true }],
  });

  assert.equal(result.version, 2);
  assert.equal(refreshRequestCount, 1);
  assert.equal(snapshotRequestCount, 2);
  assert.deepEqual(authorizationHeaders, [
    "Bearer spring-access-token",
    "Bearer snapshot-refreshed-token",
  ]);
  assert.deepEqual(Object.keys(requestBody).sort(), [
    "height",
    "objects",
    "version",
    "width",
  ]);
});

test("canvas snapshot API accepts an empty backend snapshot", async () => {
  globalThis.fetch = async (url, init = {}) => {
    assert.match(String(url), /\/api\/call-rooms\/390\/canvas-snapshot$/);
    assert.equal(init.method, undefined);
    return successResponse(null);
  };

  assert.equal(await getCanvasSnapshot(390), null);
});

test("final Spring refresh failure is exposed as auth expiry", async () => {
  let tokenRequestCount = 0;
  let refreshRequestCount = 0;

  globalThis.fetch = async (url) => {
    const path = String(url);
    if (path.endsWith("/api/auth/refresh")) {
      refreshRequestCount += 1;
      return new Response(
        JSON.stringify({
          success: false,
          data: null,
          error: { code: "INVALID_REFRESH_TOKEN", message: "expired" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }
    if (path.endsWith("/api/call-rooms/390/livekit-token")) {
      tokenRequestCount += 1;
      return new Response(
        JSON.stringify({
          success: false,
          data: null,
          error: { code: "UNAUTHORIZED", message: "expired" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected request: ${path}`);
  };

  await assert.rejects(reissueParentLiveKitToken(390), (error) => {
    assert.equal(error.status, 401);
    assert.equal(error.code, "AUTH_REFRESH_FAILED");
    assert.equal(classifyParentCallRecoveryFailure(error), "AUTH_REFRESH_FAILED");
    return true;
  });
  assert.equal(tokenRequestCount, 1);
  assert.equal(refreshRequestCount, 1);
});

test("only the backend terminal status is classified as an ended room", () => {
  assert.equal(
    classifyParentCallRecoveryFailure({
      status: 400,
      code: "INVALID_STATUS_TRANSITION",
    }),
    "ROOM_ENDED",
  );
  assert.equal(
    classifyParentCallRecoveryFailure({ status: 503 }),
    "TRANSIENT",
  );
  assert.equal(
    classifyParentCallRecoveryFailure({ status: 401, code: "UNAUTHORIZED" }),
    "AUTH_REFRESH_FAILED",
  );
  assert.equal(
    classifyParentCallRecoveryFailure({ status: 403, code: "FORBIDDEN" }),
    "ACCESS_DENIED",
  );
});
