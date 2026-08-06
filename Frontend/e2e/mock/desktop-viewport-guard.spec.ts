import { expect, test } from "@playwright/test";

test("1280px 미만에서는 PC 전용 안내로 사이트 이용을 차단한다", async ({ page }) => {
  await page.setViewportSize({ width: 1279, height: 720 });
  await page.goto("/login");

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("PC 화면에서 이용해 주세요");
  await expect(dialog).toContainText("브라우저 창을 전체 화면으로 넓혀서 이용해 주세요.");
  await expect(page.locator("#root")).toHaveAttribute("inert", "");

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("#root")).not.toHaveAttribute("inert", "");
});
