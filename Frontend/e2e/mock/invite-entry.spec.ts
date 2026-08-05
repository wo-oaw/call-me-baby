import { expect, test } from "@playwright/test";

const INVITE_TOKEN = "profile-entry-test";

test("아이 초대 화면은 설정한 프로필을 표시하고 같은 비율로 축소된다", async ({
  page,
}) => {
  await page.route(`**/api/call-invites/${INVITE_TOKEN}`, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          valid: true,
          callRoomId: 425,
          child: {
            id: 25,
            name: "민지",
            profileImageUrl: "character-04",
          },
          roomStatus: "WAITING",
          expiresAt: "2026-08-05T14:00:00+09:00",
        },
      },
    }),
  );

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(`/call/invites/${INVITE_TOKEN}`);

  await expect(page.getByText("민지야! 기다리고 있었어")).toBeVisible();
  await expect(page.locator(".child-room-character img")).toHaveAttribute(
    "src",
    /character-04\.png/,
  );

  const originalDialog = await page.locator(".child-room-dialog").boundingBox();
  expect(originalDialog).not.toBeNull();
  expect(originalDialog!.width).toBeCloseTo(1420, 0);
  expect(originalDialog!.height).toBeCloseTo(720, 0);

  await page.setViewportSize({ width: 1265, height: 714 });

  const dialog = await page.locator(".child-room-dialog").boundingBox();
  const actions = await page.locator(".child-room-actions").boundingBox();
  expect(dialog).not.toBeNull();
  expect(actions).not.toBeNull();
  expect(dialog!.width / dialog!.height).toBeCloseTo(1420 / 720, 2);
  expect(actions!.x + actions!.width).toBeLessThanOrEqual(
    dialog!.x + dialog!.width,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
