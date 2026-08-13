import { expect, test } from "@playwright/test";
import {
  INVITE_TOKEN,
  createApiState,
  expectSingleActiveConnection,
  installApi,
  seedGuest,
} from "../support/callFixtures";

const VIEWPORT_WIDTHS = [1440, 1024, 768, 390] as const;

async function allowResponsiveInspection(page: import("@playwright/test").Page) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await page.evaluate(() => {
    document.querySelector(".desktop-viewport-backdrop")?.remove();
    document.getElementById("root")?.removeAttribute("inert");
    document.getElementById("root")?.removeAttribute("aria-hidden");
    document.body.classList.remove("desktop-viewport-blocked");
  });
}

test("아이 그림판 팔레트는 부모와 같은 그룹과 터치 크기를 유지한다", async ({
  page,
}) => {
  await seedGuest(page);
  await installApi(page, createApiState());
  await page.goto(`/call/invites/${INVITE_TOKEN}`);
  await expectSingleActiveConnection(page, "child");

  await page.getByRole("button", { name: /그림판/ }).click();
  await expect(page.locator(".call-drawing-layout.is-child-viewer")).toBeVisible();

  const palette = page.locator(
    '.call-toolbar-palette[data-palette-viewer="CHILD"]',
  );
  await expect(palette.locator(".call-drawing-tool-group")).toHaveCount(3);
  await expect(palette.locator(".call-drawing-group-label")).toHaveCount(0);
  const widthDots = palette.locator(".call-drawing-width-preview");
  await expect(widthDots).toHaveCount(3);
  expect(await widthDots.evaluateAll((dots) => dots.map((dot) => dot.getBoundingClientRect().width)))
    .toEqual([10, 18, 28]);
  await expect(palette.getByRole("button", { name: "펜" })).toBeVisible();
  await expect(palette.getByRole("button", { name: "지우개" })).toBeVisible();
  await expect(palette.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await expect(palette.getByRole("button", { name: "다시 실행" })).toBeVisible();
  await expect(palette.getByRole("button", { name: "전체 지우기" })).toBeVisible();

  const orangeButton = palette.locator(".call-drawing-colors > button").nth(2);
  const moreColorsButton = palette.locator(".call-drawing-gradient-color");
  await orangeButton.click();
  await expect(orangeButton).toHaveAttribute("aria-pressed", "true");
  await moreColorsButton.click();
  await expect(orangeButton).toHaveAttribute("aria-pressed", "false");
  await expect(moreColorsButton).toHaveAttribute("aria-pressed", "true");
  await palette.locator(".call-drawing-extra-colors button").first().click();

  for (const width of VIEWPORT_WIDTHS) {
    await test.step(`${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await allowResponsiveInspection(page);

      const metrics = await palette.evaluate((element) => {
        const paletteRect = element.getBoundingClientRect();
        const deviceRect = document
          .querySelector(".parent-call-toolbar-group.is-device-group")!
          .getBoundingClientRect();
        const featureRect = document
          .querySelector(".parent-call-toolbar-group.is-feature-group")!
          .getBoundingClientRect();
        const sessionRect = document
          .querySelector(".call-drawing-mini-video[data-livekit-video-slot='local'] .parent-call-session-bar")!
          .getBoundingClientRect();
        const localVideoRect = document
          .querySelector(".call-drawing-mini-video[data-livekit-video-slot='local']")!
          .getBoundingClientRect();
        const controls = [
          ...element.querySelectorAll(
            ".call-drawing-tool, .call-drawing-widths button",
          ),
        ].map((control) => {
          const rect = control.getBoundingClientRect();
          return { height: rect.height, width: rect.width };
        });
        return {
          controls,
          deviceRight: deviceRect.right,
          featureLeft: featureRect.left,
          localVideoBottom: localVideoRect.bottom,
          localVideoLeft: localVideoRect.left,
          localVideoRight: localVideoRect.right,
          paletteLeft: paletteRect.left,
          paletteRight: paletteRect.right,
          sessionBottom: sessionRect.bottom,
          sessionRight: sessionRect.right,
          sessionTop: sessionRect.top,
          scrollWidth: document.scrollingElement?.scrollWidth ?? 0,
        };
      });

      expect(metrics.scrollWidth).toBeLessThanOrEqual(width);
      expect(metrics.paletteLeft).toBeGreaterThanOrEqual(-0.5);
      expect(metrics.paletteRight).toBeLessThanOrEqual(width + 0.5);
      expect(metrics.sessionTop).toBeGreaterThanOrEqual(-0.5);
      expect(metrics.sessionRight).toBeLessThanOrEqual(metrics.localVideoRight + 0.5);
      expect(metrics.sessionBottom).toBeLessThanOrEqual(metrics.localVideoBottom + 0.5);
      expect(metrics.sessionTop).toBeLessThan(metrics.localVideoBottom);
      expect(metrics.sessionRight).toBeGreaterThan(metrics.localVideoLeft);
      if (width > 820) {
        expect(metrics.deviceRight).toBeLessThanOrEqual(metrics.paletteLeft + 0.5);
        expect(metrics.paletteRight).toBeLessThanOrEqual(metrics.featureLeft + 0.5);
      }
      const minimumControlSize = width > 820 && width <= 1160 ? 44 : 52;
      for (const control of metrics.controls) {
        expect(control.width).toBeGreaterThanOrEqual(minimumControlSize);
        expect(control.height).toBeGreaterThanOrEqual(minimumControlSize);
      }

      const gradientButton = palette.getByRole("button", {
        name: "더 많은 색상 고르기",
      });
      await gradientButton.click();
      const popover = palette.locator("#drawing-color-popover");
      await expect(popover).toBeVisible();
      await expect(popover.locator(".call-drawing-extra-colors button")).toHaveCount(16);
      await expect(popover.locator("input")).toHaveCount(0);
      const popoverBox = await popover.boundingBox();
      expect(popoverBox).not.toBeNull();
      expect(popoverBox!.x).toBeGreaterThanOrEqual(-0.5);
      expect(popoverBox!.x + popoverBox!.width).toBeLessThanOrEqual(width + 0.5);
      await popover.locator(".call-drawing-extra-colors button").first().click();
      await expect(popover).toHaveCount(0);
    });
  }
});
