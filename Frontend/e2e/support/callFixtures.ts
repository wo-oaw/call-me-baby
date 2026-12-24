import { expect, type Page, type Route } from "@playwright/test";

export const CALL_ROOM_ID = 39401;
export const CHILD_ID = 39402;
export const INVITE_TOKEN = "e2e-invite-394";
export const PARENT_SESSION_KEY = "callmebaby.parent-call-session";
export const GUEST_SESSION_KEY = "callmebaby.guest-call-session";

export type ApiState = {
  ended: number;
  endedAt: string | null;
  guestTokens: number;
  inviteChecks: number;
  inviteJoins: number;
  parentTokens: number;
  snapshot: Record<string, unknown> | null;
  snapshotWrites: number;
  startedAt: string;
  timingReads: number;
};

export function createApiState(): ApiState {
  return {
    ended: 0,
    endedAt: null,
    guestTokens: 0,
    inviteChecks: 0,
    inviteJoins: 0,
    parentTokens: 0,
    snapshot: null,
    snapshotWrites: 0,
    startedAt: new Date(Date.now() - 65_000).toISOString(),
    timingReads: 0,
  };
}

export function timingResponse(state: ApiState) {
  const serverNow = new Date().toISOString();
  const effectiveEnd = state.endedAt ?? serverNow;
  return {
    startedAt: state.startedAt,
    endedAt: state.endedAt,
    elapsedSeconds: Math.max(
      0,
      Math.floor(
        (Date.parse(effectiveEnd) - Date.parse(state.startedAt)) / 1000,
      ),
    ),
    serverNow,
  };
}

export function parentSnapshot() {
  return {
    version: 1,
    session: {
      callRoomId: CALL_ROOM_ID,
      childId: CHILD_ID,
      roomStatus: "ACTIVE",
      inviteToken: INVITE_TOKEN,
      inviteUrl: `http://127.0.0.1:4173/call/invites/${INVITE_TOKEN}`,
      participantRole: "PARENT",
    },
    childName: "회귀아이",
    childProfileImage: null,
  };
}

export function guestSnapshot() {
  const future = new Date(Date.now() + 3_600_000).toISOString();
  return {
    version: 1,
    inviteToken: INVITE_TOKEN,
    callRoomId: CALL_ROOM_ID,
    childId: CHILD_ID,
    role: "CHILD",
    guestSessionToken: "guest-session-394",
    guestSessionExpiresAt: future,
    inviteExpiresAt: future,
    savedAt: new Date().toISOString(),
    childName: "회귀아이",
    childProfileImage: null,
    parentName: "회귀부모",
  };
}

export async function seedParent(page: Page) {
  await page.addInitScript(
    ({ key, session }) => {
      document.cookie = "XSRF-TOKEN=e2e-csrf; path=/";
      sessionStorage.setItem("accessToken", "codex-local-bypass-token");
      sessionStorage.setItem(key, JSON.stringify(session));
    },
    { key: PARENT_SESSION_KEY, session: parentSnapshot() },
  );
}

export async function seedGuest(page: Page, snapshot = guestSnapshot()) {
  await page.addInitScript(
    ({ key, session }) => {
      document.cookie = "XSRF-TOKEN=e2e-csrf; path=/";
      sessionStorage.setItem(key, JSON.stringify(session));
    },
    { key: GUEST_SESSION_KEY, session: snapshot },
  );
}

function success(data: unknown) {
  return { success: true, data };
}

export async function fulfillApi(
  route: Route,
  state: ApiState,
  overrides: {
    guestToken?: (route: Route, state: ApiState) => Promise<void>;
    parentToken?: (route: Route, state: ApiState) => Promise<void>;
    upload?: (route: Route) => Promise<void>;
  } = {},
) {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname;
  const method = request.method();

  if (url.hostname === "e2e-s3.local") {
    if (overrides.upload) return overrides.upload(route);
    return route.fulfill({ status: 200, body: "" });
  }
  if (path === "/api/auth/csrf") {
    return route.fulfill({ json: success({ token: "e2e-csrf" }) });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}/livekit-token`) {
    state.parentTokens += 1;
    if (overrides.parentToken) return overrides.parentToken(route, state);
    return route.fulfill({
      json: success({
        ...timingResponse(state),
        callRoomId: CALL_ROOM_ID,
        livekitToken: `fresh-parent-room-${CALL_ROOM_ID}-${state.parentTokens}`,
        livekitUrl: "wss://e2e-livekit.local",
        participantRole: "PARENT",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
  }
  if (path === "/api/call-invites/guest-session/livekit-token") {
    state.guestTokens += 1;
    if (overrides.guestToken) return overrides.guestToken(route, state);
    expect(request.headers()["x-guest-session-token"]).toBe("guest-session-394");
    return route.fulfill({
      json: success({
        ...timingResponse(state),
        callRoomId: CALL_ROOM_ID,
        livekitToken: `fresh-child-room-${CALL_ROOM_ID}-${state.guestTokens}`,
        livekitUrl: "wss://e2e-livekit.local",
        participantRole: "CHILD",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    });
  }
  if (path === `/api/call-invites/${INVITE_TOKEN}`) {
    state.inviteChecks += 1;
    return route.fulfill({ status: 409, json: { success: false, error: { code: "CHILD_ALREADY_IN_CALL" } } });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}` && method === "GET") {
    state.timingReads += 1;
    return route.fulfill({
      json: success({
        ...timingResponse(state),
        callRoomId: CALL_ROOM_ID,
        roomStatus: state.endedAt ? "ENDED" : "ACTIVE",
      }),
    });
  }
  if (path === `/api/call-invites/${INVITE_TOKEN}/join`) {
    state.inviteJoins += 1;
    return route.fulfill({ status: 409, json: { success: false, error: { code: "CHILD_ALREADY_IN_CALL" } } });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}/canvas-snapshot`) {
    if (method === "GET") {
      return route.fulfill({ json: success(state.snapshot) });
    }
    state.snapshotWrites += 1;
    const body = request.postDataJSON() as Record<string, unknown>;
    state.snapshot = {
      ...body,
      callRoomId: CALL_ROOM_ID,
      savedAt: new Date().toISOString(),
    };
    return route.fulfill({
      json: success({
        callRoomId: CALL_ROOM_ID,
        version: body.version,
        savedAt: state.snapshot.savedAt,
      }),
    });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}/drawing/upload-url`) {
    return route.fulfill({
      json: success({
        uploadUrl: "https://e2e-s3.local/final.png",
        objectKey: `drawings/${CALL_ROOM_ID}/final.png`,
        headers: { "Content-Type": "image/png" },
      }),
    });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}/drawing`) {
    return route.fulfill({
      json: success({
        diaryId: 394,
        callRoomId: CALL_ROOM_ID,
        childId: CHILD_ID,
        diaryDate: "2026-08-05",
        drawingUrl: `https://cdn.e2e.local/drawings/${CALL_ROOM_ID}/final.png`,
        confirmedAt: new Date().toISOString(),
      }),
    });
  }
  if (path === `/api/call-rooms/${CALL_ROOM_ID}/end`) {
    state.ended += 1;
    state.endedAt ??= new Date().toISOString();
    return route.fulfill({
      json: success({
        ...timingResponse(state),
        callRoomId: CALL_ROOM_ID,
        roomStatus: "ENDED",
      }),
    });
  }
  if (path.endsWith("/conversation-suggestions")) {
    return route.fulfill({ json: success({ items: [] }) });
  }
  if (path.endsWith("/events")) {
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: ": e2e stream\n\n",
    });
  }
  return route.fulfill({ json: success({}) });
}

export async function installApi(
  page: Page,
  state: ApiState,
  overrides: Parameters<typeof fulfillApi>[2] = {},
) {
  await page.route("https://e2e-s3.local/**", (route) =>
    fulfillApi(route, state, overrides),
  );
  await page.route("http://localhost:8080/api/**", (route) =>
    fulfillApi(route, state, overrides),
  );
}

export async function expectSingleActiveConnection(
  page: Page,
  role: "parent" | "child",
) {
  await expect.poll(() => page.evaluate(() =>
    window.__CALL_E2E_LIVEKIT__?.connections.filter((item) => item.active).length ?? 0,
  )).toBe(1);
  const connection = await page.evaluate(() =>
    window.__CALL_E2E_LIVEKIT__?.connections.find((item) => item.active),
  );
  expect(connection?.roomId).toBe(CALL_ROOM_ID);
  expect(connection?.token).toContain(`fresh-${role}-room-${CALL_ROOM_ID}`);
  expect(connection?.serverUrl).toBe("wss://e2e-livekit.local");
}

declare global {
  interface Window {
    __CALL_E2E_LIVEKIT__?: {
      connections: Array<{ active: boolean; roomId: number | null; serverUrl: string; token: string }>;
      disconnectCount: number;
      listenerAdds: Record<string, number>;
      listenerRemoves: Record<string, number>;
      messages: Array<{ bytes: number[]; topic?: string }>;
      publishCount: number;
      emit: (event: "reconnecting" | "reconnected" | "disconnected") => void;
      receive: (message: { bytes: number[]; topic?: string }) => void;
    };
  }
}
