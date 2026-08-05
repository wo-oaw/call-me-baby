import { expect, test, type BrowserContext } from "@playwright/test";

const parentAccessToken = process.env.CALL_E2E_PARENT_ACCESS_TOKEN;
const parentSessionJson = process.env.CALL_E2E_PARENT_SESSION_JSON;
const guestSessionJson = process.env.CALL_E2E_GUEST_SESSION_JSON;
const integrationReady = Boolean(
  parentAccessToken && parentSessionJson && guestSessionJson,
);

async function seedSession(
  context: BrowserContext,
  values: Record<string, string>,
) {
  await context.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      sessionStorage.setItem(key, value);
    }
  }, values);
}

test.describe("실제 LiveKit/Redis 통합", () => {
  test.skip(
    !integrationReady,
    "e2e/.env.example의 테스트 전용 세션 환경 변수가 필요합니다.",
  );

  test("부모와 아이가 실제 같은 방에 접속한 뒤 순차 새로고침으로 복귀한다", async ({ browser }) => {
    const parentSession = JSON.parse(parentSessionJson!) as {
      session: { callRoomId: number; childId: number };
    };
    const guestSession = JSON.parse(guestSessionJson!) as {
      inviteToken: string;
      callRoomId: number;
      childId: number;
    };
    expect(parentSession.session.callRoomId).toBe(guestSession.callRoomId);
    expect(parentSession.session.childId).toBe(guestSession.childId);

    const parentContext = await browser.newContext();
    const childContext = await browser.newContext();
    await seedSession(parentContext, {
      accessToken: parentAccessToken!,
      "callmebaby.parent-call-session": parentSessionJson!,
    });
    await seedSession(childContext, {
      "callmebaby.guest-call-session": guestSessionJson!,
    });
    const parent = await parentContext.newPage();
    const child = await childContext.newPage();

    await Promise.all([
      parent.goto("/call/connecting"),
      child.goto(`/call/invites/${guestSession.inviteToken}`),
    ]);
    await expect(parent.locator('.livekit-call-root[data-participant-role="PARENT"]')).toBeVisible();
    await expect(child.locator('.livekit-call-root[data-participant-role="CHILD"]')).toBeVisible();

    await parent.reload();
    await expect(parent.locator('.livekit-call-root[data-participant-role="PARENT"]')).toBeVisible();
    await child.reload();
    await expect(child.locator('.livekit-call-root[data-participant-role="CHILD"]')).toBeVisible();
    await expect(parent.locator('[data-connection-state="room-ended"]')).toHaveCount(0);
    await expect(child.locator('[data-connection-state="room-ended"]')).toHaveCount(0);

    await parentContext.close();
    await childContext.close();
  });
});
