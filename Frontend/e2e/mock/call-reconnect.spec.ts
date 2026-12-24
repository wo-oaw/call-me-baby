import { expect, test } from "@playwright/test";
import {
  CALL_ROOM_ID,
  CHILD_ID,
  GUEST_SESSION_KEY,
  INVITE_TOKEN,
  PARENT_SESSION_KEY,
  createApiState,
  expectSingleActiveConnection,
  fulfillApi,
  guestSnapshot,
  installApi,
  seedGuest,
  seedParent,
  timingResponse,
} from "../support/callFixtures";

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => console.error(`[browser] ${error.stack ?? error.message}`));
});

function durationSeconds(value: string | null) {
  const [hours, minutes, seconds] = (value ?? "").split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

test("부모 새로고침은 저장 세션을 복원하고 새 토큰으로 같은 방에 한 번만 연결한다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state);

  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");
  expect(state.parentTokens).toBe(1);
  expect(state.ended).toBe(0);

  const stored = await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)!), PARENT_SESSION_KEY);
  expect(stored.session.callRoomId).toBe(CALL_ROOM_ID);
  expect(stored.session.childId).toBe(CHILD_ID);
  expect(stored.session.participantRole).toBe("PARENT");
  expect(stored.session.livekitToken).toBeUndefined();

  await page.reload();
  await expectSingleActiveConnection(page, "parent");
  expect(state.parentTokens).toBe(2);
  expect(state.ended).toBe(0);
  expect(await page.evaluate((key) => sessionStorage.getItem(key) !== null, PARENT_SESSION_KEY)).toBe(true);
});

test("아이 새로고침은 초대 재검증 없이 guest session 토큰으로 복원한다", async ({ page }) => {
  const state = createApiState();
  await seedGuest(page);
  await installApi(page, state);

  await page.goto(`/call/invites/${INVITE_TOKEN}`);
  await expectSingleActiveConnection(page, "child");
  expect(state.guestTokens).toBe(1);
  expect(state.inviteChecks).toBe(0);
  expect(state.inviteJoins).toBe(0);

  await page.reload();
  await expectSingleActiveConnection(page, "child");
  expect(state.guestTokens).toBe(2);
  expect(state.inviteChecks).toBe(0);
  expect(state.inviteJoins).toBe(0);
  const stored = await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)!), GUEST_SESSION_KEY);
  expect(stored).toMatchObject({ callRoomId: CALL_ROOM_ID, childId: CHILD_ID, role: "CHILD" });
});

test("서로 다른 방 또는 아이의 guest session은 재사용하지 않는다", async ({ page }) => {
  const state = createApiState();
  await seedGuest(page, { ...guestSnapshot(), inviteToken: "different-invite", childId: CHILD_ID + 1 });
  await installApi(page, state);

  await page.goto(`/call/invites/${INVITE_TOKEN}`);
  await expect.poll(() => state.inviteChecks).toBe(1);
  expect(state.guestTokens).toBe(0);
  expect(await page.evaluate((key) => sessionStorage.getItem(key), GUEST_SESSION_KEY)).toBeNull();
});

test("부모와 아이의 연속 새로고침은 동일 방과 단일 활성 Room을 유지한다", async ({ browser }) => {
  const parentContext = await browser.newContext();
  const childContext = await browser.newContext();
  const parent = await parentContext.newPage();
  const child = await childContext.newPage();
  const parentState = createApiState();
  const childState = createApiState();
  await seedParent(parent);
  await seedGuest(child);
  await installApi(parent, parentState);
  await installApi(child, childState);

  await Promise.all([
    parent.goto("/call/connecting"),
    child.goto(`/call/invites/${INVITE_TOKEN}`),
  ]);
  await expectSingleActiveConnection(parent, "parent");
  await expectSingleActiveConnection(child, "child");
  await parent.reload();
  await child.reload();
  await expectSingleActiveConnection(parent, "parent");
  await expectSingleActiveConnection(child, "child");
  expect(parentState.parentTokens).toBe(2);
  expect(childState.guestTokens).toBe(2);
  expect(parentState.ended + childState.ended).toBe(0);

  for (const activePage of [parent, child]) {
    const metrics = await activePage.evaluate(() => window.__CALL_E2E_LIVEKIT__!);
    expect(metrics.connections.filter((connection) => connection.active)).toHaveLength(1);
    expect(metrics.listenerAdds.dataReceived ?? 0).toBeGreaterThan(0);

    await activePage.evaluate(() =>
      window.__CALL_E2E_LIVEKIT__!.emit("reconnecting"),
    );
    const connectionIndicator = activePage.locator(
      '[data-connection-status="reconnecting"]',
    );
    await expect(connectionIndicator).toBeVisible();
    await expect(
      connectionIndicator.locator(".parent-call-connection-icon svg"),
    ).toBeVisible();
    await expect(connectionIndicator.locator("img")).toHaveCount(0);
    await activePage.evaluate(() =>
      window.__CALL_E2E_LIVEKIT__!.emit("reconnected"),
    );
  }
  await parentContext.close();
  await childContext.close();
});

test("부모와 아이는 같은 서버 시작시간을 표시하고 새로고침 후에도 0초로 초기화하지 않는다", async ({ browser }) => {
  const parentContext = await browser.newContext();
  const childContext = await browser.newContext();
  const parent = await parentContext.newPage();
  const child = await childContext.newPage();
  const parentState = createApiState();
  const childState = createApiState();
  childState.startedAt = parentState.startedAt;
  await seedParent(parent);
  await seedGuest(child);
  await installApi(parent, parentState);
  await installApi(child, childState);

  await Promise.all([
    parent.goto("/call/connecting"),
    child.goto(`/call/invites/${INVITE_TOKEN}`),
  ]);
  await expectSingleActiveConnection(parent, "parent");
  await expectSingleActiveConnection(child, "child");

  const parentTimer = parent.locator(".parent-call-duration");
  const childTimer = child.locator(".parent-call-duration");
  await expect(parentTimer).toBeVisible();
  await expect(childTimer).toBeVisible();
  await expect.poll(async () => {
    const parentSeconds = durationSeconds(await parentTimer.textContent());
    const childSeconds = durationSeconds(await childTimer.textContent());
    return Math.abs(parentSeconds - childSeconds);
  }).toBeLessThanOrEqual(1);

  const beforeRefresh = durationSeconds(await parentTimer.textContent());
  expect(beforeRefresh).toBeGreaterThan(60);
  await parent.reload();
  await expectSingleActiveConnection(parent, "parent");
  await expect.poll(async () =>
    durationSeconds(await parent.locator(".parent-call-duration").textContent()),
  ).toBeGreaterThanOrEqual(beforeRefresh);

  const timingReadsBeforeVisibilityRestore = parentState.timingReads;
  await parent.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => parentState.timingReads).toBeGreaterThan(
    timingReadsBeforeVisibilityRestore,
  );

  await parentContext.close();
  await childContext.close();
});

test("LiveKit reconnecting/reconnected UI는 종료 요청 없이 기존 화면을 유지한다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state);
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");

  await page.evaluate(() => window.__CALL_E2E_LIVEKIT__!.emit("reconnecting"));
  await expect(page.locator(".call-connection-overlay")).toHaveCount(0);
  await expect(page.locator(".parent-video-call-page")).toBeVisible();
  const connectionIndicator = page.locator(
    '[data-connection-status="reconnecting"]',
  );
  await expect(connectionIndicator).toBeVisible();
  await expect(
    connectionIndicator.locator(".parent-call-connection-icon svg"),
  ).toBeVisible();
  await expect(connectionIndicator.locator("img")).toHaveCount(0);
  expect(state.ended).toBe(0);
  await page.evaluate(() => window.__CALL_E2E_LIVEKIT__!.emit("reconnected"));
  await expect.poll(() => state.timingReads).toBeGreaterThanOrEqual(2);
  await expect(page.locator(".call-connection-overlay")).toHaveCount(0);
  await expect(page.locator(".parent-video-call-page")).toBeVisible();
  expect(state.ended).toBe(0);
});

test("동시 disconnect 이벤트는 LiveKit 토큰 재발급을 단일 요청으로 합친다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state, {
    parentToken: async (route, current) => {
      await new Promise((resolve) => setTimeout(resolve, current.parentTokens === 1 ? 0 : 150));
      await route.fulfill({ json: { success: true, data: {
        ...timingResponse(current),
        callRoomId: CALL_ROOM_ID,
        livekitToken: `fresh-parent-room-${CALL_ROOM_ID}-${current.parentTokens}`,
        livekitUrl: "wss://e2e-livekit.local",
        participantRole: "PARENT",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      } } });
    },
  });
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");
  await page.evaluate(() => {
    window.__CALL_E2E_LIVEKIT__!.emit("disconnected");
    window.__CALL_E2E_LIVEKIT__!.emit("disconnected");
  });
  await expect.poll(() => state.parentTokens).toBe(2);
  await expectSingleActiveConnection(page, "parent");
});

test("access token refresh 최종 실패는 로그인 만료 UI이며 무한 재요청하지 않는다", async ({ page }) => {
  const state = createApiState();
  let refreshRequests = 0;
  await seedParent(page);
  await installApi(page, state, {
    parentToken: async (route) => route.fulfill({ status: 401, json: { success: false, error: { code: "UNAUTHORIZED" } } }),
  });
  await page.route("http://localhost:8080/api/auth/refresh", async (route) => {
    refreshRequests += 1;
    await route.fulfill({ status: 401, json: { success: false, error: { code: "INVALID_REFRESH_TOKEN" } } });
  });
  await page.goto("/call/connecting");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "우리 가족만의 따뜻한 공간이에요." })).toBeVisible();
  expect(refreshRequests).toBe(1);
  expect(state.parentTokens).toBe(1);
});

test("guest session 만료와 방 종료를 각각 구분한다", async ({ page }) => {
  const state = createApiState();
  await seedGuest(page);
  await installApi(page, state, {
    guestToken: async (route) => route.fulfill({ status: 401, json: {
      success: false,
      error: { code: "INVALID_GUEST_SESSION", message: "게스트 세션이 만료되었습니다." },
    } }),
  });
  await page.goto(`/call/invites/${INVITE_TOKEN}`);
  await expect(page.getByText("보호자에게 새 초대 링크를 부탁해 주세요.")).toBeVisible();
  await expect(page.getByText("다시 로그인")).toHaveCount(0);
  await expect(page.getByText("CHILD_ALREADY_IN_CALL")).toHaveCount(0);
});

test("일시 API 오류는 종료 처리나 세션 삭제 없이 재시도 UI를 표시한다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state, {
    parentToken: async (route) => route.fulfill({ status: 503, json: {
      success: false,
      error: { code: "INTERNAL_SERVER_ERROR", message: "temporary" },
    } }),
  });
  await page.goto("/call/connecting");
  await expect(page.locator('[data-connection-state="network-error"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "다시 연결" })).toBeVisible();
  expect(state.ended).toBe(0);
  expect(await page.evaluate((key) => sessionStorage.getItem(key) !== null, PARENT_SESSION_KEY)).toBe(true);
});

test("명확한 방 종료 응답만 종료 화면과 세션 정리를 수행한다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state, {
    parentToken: async (route) => route.fulfill({ status: 409, json: {
      success: false,
      error: { code: "INVALID_STATUS_TRANSITION", message: "ended" },
    } }),
  });
  await page.goto("/call/connecting");
  await expect(page.getByRole("heading", { name: "통화가 종료되었어요" })).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), PARENT_SESSION_KEY)).toBeNull();
});
