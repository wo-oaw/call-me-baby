import { expect, test } from "@playwright/test";
import {
  createApiState,
  expectSingleActiveConnection,
  installApi,
  seedGuest,
  seedParent,
  INVITE_TOKEN,
} from "../support/callFixtures";

test("부모와 아이 화면의 필터·스티커를 독립적으로 배치하고 편집한다", async ({ browser }) => {
  const callContext = await browser.newContext();
  const parent = await callContext.newPage();
  const child = await callContext.newPage();
  const parentApi = createApiState();
  const childApi = createApiState();

  await seedParent(parent);
  await seedGuest(child);
  await installApi(parent, parentApi);
  await installApi(child, childApi);

  await Promise.all([
    parent.goto("/call/connecting"),
    child.goto(`/call/invites/${INVITE_TOKEN}`),
  ]);
  await expectSingleActiveConnection(parent, "parent");
  await expectSingleActiveConnection(child, "child");
  await expect.poll(() => parent.evaluate(() =>
    window.__CALL_E2E_LIVEKIT__?.listenerAdds.dataReceived ?? 0,
  )).toBeGreaterThan(0);
  await expect.poll(() => child.evaluate(() =>
    window.__CALL_E2E_LIVEKIT__?.listenerAdds.dataReceived ?? 0,
  )).toBeGreaterThan(0);

  await parent.getByRole("button", { name: /스티커/ }).click();
  await expect(parent.locator(".call-sticker-layout")).toBeVisible();
  await expect(child.locator(".call-sticker-layout")).toBeVisible();

  const parentTiles = parent.locator(".call-sticker-video");
  await parent.locator('[data-sticker-option="animal-pig"]').click();
  await parentTiles.nth(0).click({ position: { x: 80, y: 80 } });
  await parent.locator('[data-sticker-option="animal-rabbit"]').click();
  await parentTiles.nth(1).click({ position: { x: 80, y: 80 } });

  await expect.poll(async () => {
    const messages = await parent.evaluate(() =>
      (window.__CALL_E2E_LIVEKIT__?.messages ?? [])
        .filter(({ topic }) => topic === "callmebaby-tools")
        .map(({ bytes }) =>
          JSON.parse(new TextDecoder().decode(new Uint8Array(bytes))),
        )
        .filter(({ type }) => type === "sticker"),
    );
    return messages
      .filter(({ sticker }) => sticker.optionId.startsWith("animal-"))
      .map(({ sticker }) => sticker.target)
      .sort();
  }).toEqual(["child", "parent"]);

  await parent.locator('[data-sticker-option="background-bubbles"]').click();
  await parentTiles.nth(0).click({ position: { x: 150, y: 150 } });

  const parentBubble = parent.locator(
    '[data-sticker-effect="background-bubbles"]',
  );
  const childBubble = child.locator(
    '[data-sticker-effect="background-bubbles"]',
  );
  await expect(parentBubble).toBeVisible();
  await expect(childBubble).toBeVisible();

  await parent.locator('[data-sticker-option="background-stars"]').click();
  // 배치 직후에는 잔여 클릭 억제로 선택이 차단되므로 억제 시간이 지난 뒤 클릭합니다.
  await parent.waitForTimeout(500);
  await parentBubble.click();
  await expect(parentBubble).toHaveClass(/is-selected/);
  await expect(
    parentBubble.getByRole("button", { name: /크기 조절/ }),
  ).toBeVisible();
  await expect(
    parentBubble.locator("button.call-sticker-handle.is-delete"),
  ).toBeVisible();

  await parentTiles.nth(1).click({ position: { x: 220, y: 180 } });
  await expect(
    parent.locator('[data-sticker-effect="background-stars"]'),
  ).toHaveCount(0);

  await parent.getByRole("button", { name: /스티커.*닫기/ }).click();
  await expect(
    parent.getByRole("button", { name: /스티커.*1개 적용/ }),
  ).toBeVisible();

  await callContext.close();
});
