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
  test.setTimeout(90_000);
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
        .filter(({ type }) => type === "sticker-action"),
    );
    const latest = messages.at(-1);
    return (latest?.action.after ?? [])
      .filter(({ optionId }) => optionId.startsWith("animal-"))
      .map(({ target }) => target)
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

  const starsOption = parent.locator('[data-sticker-option="background-stars"]');
  await starsOption.click();
  // 배치 직후에는 잔여 클릭 억제가 있으므로 억제 시간이 지난 뒤 클릭합니다.
  await parent.waitForTimeout(500);
  // 팔레트에서 스티커를 고른(armed) 상태여도 이미 붙인 스티커를 누르면
  // 새 스티커가 생기지 않고 그 스티커만 선택되어 X 버튼이 나타납니다.
  await parentBubble.click();
  const parentStars = parent.locator(
    '[data-sticker-effect="background-stars"]',
  );
  await expect(parentStars).toHaveCount(0);
  await expect(parentBubble).toHaveClass(/is-selected/);
  await expect(
    parentBubble.locator("button.call-sticker-handle.is-delete"),
  ).toBeVisible();
  await expect(
    parentBubble.getByRole("button", { name: /크기 조절/ }),
  ).toBeVisible();

  // 빈 화면을 누르면 X 선택이 풀리면서 고른 스티커가 새로 생성됩니다.
  await parentTiles.nth(0).click({ position: { x: 430, y: 100 } });
  await expect(parentStars).toHaveCount(1);
  await expect(parentBubble).not.toHaveClass(/is-selected/);
  // 팔레트 선택이 유지되므로 다시 고르지 않아도 연속으로 생성됩니다.
  await expect(starsOption).toHaveClass(/is-armed/);
  await parentTiles.nth(0).click({ position: { x: 430, y: 330 } });
  await expect(parentStars).toHaveCount(2);
  await expect(
    child.locator('[data-sticker-effect="background-stars"]'),
  ).toHaveCount(2);

  // 정원(3개)이 찬 뒤에는 가장 먼저 붙인 스티커가 밀려납니다(FIFO).
  // bubbles -> stars -> stars 순으로 붙였으므로 bubbles가 빠진다.
  const petalsOption = parent.locator('[data-sticker-option="background-petals"]');
  const parentPetals = parent.locator(
    '[data-sticker-effect="background-petals"]',
  );
  await petalsOption.click();
  await parentTiles.nth(0).click({ position: { x: 150, y: 350 } });
  await expect(parentPetals).toHaveCount(1);
  await expect(parentStars).toHaveCount(2);
  await expect(parentBubble).toHaveCount(0);
  await expect(
    child.locator('[data-sticker-effect="background-petals"]'),
  ).toHaveCount(1);
  await expect(
    child.locator('[data-sticker-effect="background-stars"]'),
  ).toHaveCount(2);

  // X 버튼으로 지운 뒤에도 팔레트 선택은 유지되어 이어서 붙일 수 있습니다.
  await parent.waitForTimeout(500);
  await parentStars.first().click();
  await expect(parentStars.first()).toHaveClass(/is-selected/);
  await parentStars
    .first()
    .locator("button.call-sticker-handle.is-delete")
    .click();
  await expect(parentStars).toHaveCount(1);
  await expect(
    child.locator('[data-sticker-effect="background-stars"]'),
  ).toHaveCount(1);
  await expect(petalsOption).toHaveClass(/is-armed/);
  await parentTiles.nth(0).click({ position: { x: 430, y: 330 } });
  await expect(parentPetals).toHaveCount(2);

  await parent.getByRole("button", { name: /스티커.*닫기/ }).click();
  await expect(
    parent.getByRole("button", { name: /스티커.*3개 적용/ }),
  ).toBeVisible();

  await callContext.close();
});

test("스티커 행동 기록과 모두 지우기가 부모·아이 화면에서 동일하게 동작한다", async ({ browser }) => {
  test.setTimeout(60_000);
  const callContext = await browser.newContext();
  const parent = await callContext.newPage();
  const child = await callContext.newPage();

  await seedParent(parent);
  await seedGuest(child);
  await installApi(parent, createApiState());
  await installApi(child, createApiState());

  await Promise.all([
    parent.goto("/call/connecting"),
    child.goto(`/call/invites/${INVITE_TOKEN}`),
  ]);
  await expectSingleActiveConnection(parent, "parent");
  await expectSingleActiveConnection(child, "child");
  await parent.getByRole("button", { name: /스티커/ }).click();
  await expect(parent.locator(".call-sticker-layout")).toBeVisible();
  await expect(child.locator(".call-sticker-layout")).toBeVisible();

  const parentUndo = parent.locator('[data-sticker-history="undo"]');
  const parentRedo = parent.locator('[data-sticker-history="redo"]');
  const childRedo = child.locator('[data-sticker-history="redo"]');
  await expect(parentUndo).toBeDisabled();
  await expect(parentRedo).toBeDisabled();

  for (const button of [parentUndo, parentRedo, parent.locator('[data-sticker-history="clear"]')]) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
  }

  // 스티커 모드 진입 시 .call-sticker-layout에 scale(0.975→1) 등장 애니메이션이
  // 적용되고 boundingBox는 transform이 반영된 크기를 반환하므로, 애니메이션이
  // 끝난 뒤에 타일 크기를 측정해야 이후 측정값과 비교할 수 있습니다.
  await parent.locator(".call-sticker-layout").evaluate((element) =>
    Promise.all(
      element
        .getAnimations()
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
  const videoSizeBefore = await parent.locator(".call-sticker-video").first().boundingBox();
  await parent.locator('[data-sticker-option="background-crown"]').click();
  await parent.locator(".call-sticker-video").first().click({ position: { x: 160, y: 150 } });
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toBeVisible();
  await expect(child.locator('[data-sticker-effect="background-crown"]')).toBeVisible();
  await expect(parentUndo).toBeEnabled();

  await parentUndo.click();
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toHaveCount(0);
  await expect(child.locator('[data-sticker-effect="background-crown"]')).toHaveCount(0);
  await expect(parentRedo).toBeEnabled();

  await childRedo.click();
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toBeVisible();
  await expect(child.locator('[data-sticker-effect="background-crown"]')).toBeVisible();

  await child.locator('[data-sticker-history="clear"]').click();
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toHaveCount(0);
  await expect(child.locator('[data-sticker-effect="background-crown"]')).toHaveCount(0);

  await child.locator('[data-sticker-history="undo"]').click();
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toBeVisible();
  await expect(child.locator('[data-sticker-effect="background-crown"]')).toBeVisible();

  const duplicateUndo = await child.evaluate(() => {
    const messages = window.__CALL_E2E_LIVEKIT__?.messages ?? [];
    return [...messages].reverse().find(({ bytes, topic }) => {
      if (topic !== "callmebaby-tools") return false;
      const message = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
      return message.type === "sticker-history-command" && message.direction === "undo";
    }) ?? null;
  });
  expect(duplicateUndo).not.toBeNull();
  await parent.evaluate((message) => {
    if (message) window.__CALL_E2E_LIVEKIT__?.receive(message);
  }, duplicateUndo);
  await expect(parent.locator('[data-sticker-effect="background-crown"]')).toBeVisible();

  const videoSizeAfter = await parent.locator(".call-sticker-video").first().boundingBox();
  expect(videoSizeAfter?.width).toBe(videoSizeBefore?.width);
  expect(videoSizeAfter?.height).toBe(videoSizeBefore?.height);

  await callContext.close();
});
