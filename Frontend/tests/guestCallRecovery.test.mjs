import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import {
  GUEST_CALL_SESSION_STORAGE_KEY,
  readGuestCallSession,
  readGuestCallSessionForAccess,
  restoreGuestCallSession,
  saveGuestCallSession,
  verifyCallInvite,
} from "../node_modules/.tmp/api/callRooms.js";
import {
  classifyGuestCallRecoveryFailure,
} from "../node_modules/.tmp/components/video-call/guestCallRecovery.js";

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
  globalThis.window = { dispatchEvent() {}, setTimeout };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function inviteInfo() {
  return {
    callRoomId: 391,
    childId: 27,
    childName: "서윤",
    childProfileImage: "profile.png",
    roomStatus: "ACTIVE",
    expiresAt: "2026-08-05T02:00:00Z",
  };
}

function joinedSession(livekitToken = "old-livekit-token") {
  return {
    callRoomId: 391,
    guestSessionToken: "guest-session-391",
    livekitToken,
    livekitUrl: "wss://old-livekit.example.test",
    participantRole: "CHILD",
    expiresAt: "2026-08-05T01:00:00Z",
    startedAt: "2026-08-04T23:58:30Z",
    endedAt: null,
    elapsedSeconds: 90,
    serverNow: "2026-08-05T00:00:00Z",
  };
}

function saveSnapshot() {
  return saveGuestCallSession(
    "invite-391",
    inviteInfo(),
    joinedSession(),
    "2026-08-05T00:00:00Z",
  );
}

function successResponse(data) {
  return new Response(JSON.stringify({ success: true, data, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function freshTokenResponse(token = "fresh-livekit-token") {
  return {
    callRoomId: 391,
    livekitToken: token,
    livekitUrl: "wss://fresh-livekit.example.test",
    participantRole: "CHILD",
    expiresAt: "2026-08-05T01:30:00Z",
    startedAt: "2026-08-04T23:58:00Z",
    endedAt: null,
    elapsedSeconds: 120,
    serverNow: "2026-08-05T00:00:00Z",
  };
}

test("guest snapshot keeps recovery identity but excludes LiveKit credentials", () => {
  saveSnapshot();

  const serialized = sessionStorage.getItem(GUEST_CALL_SESSION_STORAGE_KEY);
  assert.ok(serialized);
  assert.equal(serialized.includes("old-livekit-token"), false);
  assert.equal(serialized.includes("old-livekit.example.test"), false);
  assert.deepEqual(readGuestCallSession(), {
    version: 1,
    inviteToken: "invite-391",
    callRoomId: 391,
    childId: 27,
    role: "CHILD",
    guestSessionToken: "guest-session-391",
    guestSessionExpiresAt: "2026-08-05T01:00:00Z",
    inviteExpiresAt: "2026-08-05T02:00:00Z",
    savedAt: "2026-08-05T00:00:00Z",
    childName: "서윤",
    childProfileImage: "profile.png",
    parentName: null,
  });
});

test("invite verification parses the backend nested child DTO", async () => {
  globalThis.fetch = async () =>
    successResponse({
      valid: true,
      callRoomId: 391,
      child: {
        id: 27,
        name: "서윤",
        profileImageUrl: "profile.png",
      },
      roomStatus: "WAITING",
      expiresAt: "2026-08-05T02:00:00Z",
    });

  assert.deepEqual(await verifyCallInvite("invite-391"), {
    callRoomId: 391,
    childId: 27,
    childName: "서윤",
    childProfileImage: "profile.png",
    roomStatus: "WAITING",
    expiresAt: "2026-08-05T02:00:00Z",
  });
});

test("same invite restores while another room or child session is rejected", () => {
  saveSnapshot();
  assert.ok(
    readGuestCallSessionForAccess({
      inviteToken: "invite-391",
      callRoomId: 391,
      childId: 27,
    }),
  );

  assert.equal(
    readGuestCallSessionForAccess({
      inviteToken: "invite-391",
      callRoomId: 999,
      childId: 27,
    }),
    null,
  );
  assert.equal(sessionStorage.getItem(GUEST_CALL_SESSION_STORAGE_KEY), null);

  saveSnapshot();
  assert.equal(
    readGuestCallSessionForAccess({
      inviteToken: "invite-391",
      callRoomId: 391,
      childId: 999,
    }),
    null,
  );
});

test("refresh recovery skips invite verification and joins the same room with a new token", async () => {
  const snapshot = saveSnapshot();
  const requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push({ url: String(url), headers: new Headers(init.headers) });
    return successResponse(freshTokenResponse());
  };

  const restored = await restoreGuestCallSession(snapshot);

  assert.equal(requests.length, 1);
  assert.match(
    requests[0].url,
    /\/api\/call-invites\/guest-session\/livekit-token$/,
  );
  assert.equal(
    requests[0].headers.get("X-Guest-Session-Token"),
    "guest-session-391",
  );
  assert.equal(requests[0].headers.get("Authorization"), null);
  assert.equal(restored.callRoomId, 391);
  assert.equal(restored.livekitToken, "fresh-livekit-token");
  assert.notEqual(restored.livekitToken, joinedSession().livekitToken);
});

test("concurrent guest recovery requests are collapsed into one API call", async () => {
  const snapshot = saveSnapshot();
  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    return successResponse(freshTokenResponse());
  };

  await Promise.all([
    restoreGuestCallSession(snapshot),
    restoreGuestCallSession(snapshot),
  ]);
  assert.equal(requestCount, 1);
});

test("guest expiry does not invoke OAuth refresh and differs from room end", async () => {
  const snapshot = saveSnapshot();
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    return new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: {
          code: "INVALID_GUEST_SESSION",
          message: "expired guest session",
        },
      }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  };

  await assert.rejects(
    restoreGuestCallSession(snapshot),
    (error) => {
      assert.equal(
        classifyGuestCallRecoveryFailure(error),
        "GUEST_SESSION_EXPIRED",
      );
      return true;
    },
  );
  assert.equal(requests.length, 1);
  assert.equal(requests.some((url) => url.endsWith("/api/auth/refresh")), false);
  assert.equal(
    classifyGuestCallRecoveryFailure({
      status: 400,
      code: "INVALID_STATUS_TRANSITION",
    }),
    "ROOM_ENDED",
  );
});

test("transient recovery errors preserve the stored guest session", async () => {
  const snapshot = saveSnapshot();
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: { code: "INTERNAL_SERVER_ERROR", message: "temporary" },
      }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(restoreGuestCallSession(snapshot));
  assert.equal(
    classifyGuestCallRecoveryFailure({ status: 503 }),
    "TRANSIENT",
  );
  assert.ok(readGuestCallSession());
});
