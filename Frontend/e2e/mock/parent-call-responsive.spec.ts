import { expect, test, type Page } from "@playwright/test";
import {
  createApiState,
  expectSingleActiveConnection,
  installApi,
  seedParent,
} from "../support/callFixtures";

const VIEWPORT_WIDTHS = [1440, 1024, 768, 600, 480, 390] as const;

type Box = {
  bottom: number;
  height: number;
  left: number;
  right: number;
  top: number;
  width: number;
};

function boxesOverlap(first: Box, second: Box) {
  return (
    first.left < second.right - 1 &&
    first.right > second.left + 1 &&
    first.top < second.bottom - 1 &&
    first.bottom > second.top + 1
  );
}

async function allowResponsiveInspection(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await page.evaluate(() => {
    document.querySelector(".desktop-viewport-backdrop")?.remove();
    document.getElementById("root")?.removeAttribute("inert");
    document.getElementById("root")?.removeAttribute("aria-hidden");
    document.body.classList.remove("desktop-viewport-blocked");
  });
}

async function featureButtons(page: Page) {
  const buttons = page.locator(
    ".parent-call-toolbar-group.is-feature-group .parent-call-control",
  );
  await expect(buttons).toHaveCount(3);
  return buttons;
}

async function setConversationPet(page: Page, open: boolean) {
  const buttons = await featureButtons(page);
  const petButton = buttons.nth(2);
  if ((await petButton.getAttribute("aria-pressed")) !== String(open)) {
    await petButton.click();
  }
}

async function setCallMode(page: Page) {
  if (!(await page.locator(".parent-call-main-layout").isVisible())) {
    await page.keyboard.press("Escape");
  }
  await expect(page.locator(".parent-call-main-layout")).toBeVisible();
}

async function expectPageContained(page: Page, width: number) {
  const metrics = await page.evaluate(() => {
    const toBox = (element: Element | null) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        bottom: rect.bottom,
        height: rect.height,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        width: rect.width,
      };
    };
    const visibleBoxes = (selector: string) =>
      [...document.querySelectorAll(selector)]
        .filter((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
        })
        .map((element) => toBox(element)!);

    const sessionElement = document.querySelector(".parent-call-session-bar");
    return {
      clientWidth: document.documentElement.clientWidth,
      deviceButtons: visibleBoxes(
        ".parent-call-toolbar-group.is-device-group .parent-call-control",
      ),
      featureButtons: visibleBoxes(
        ".parent-call-toolbar-group.is-feature-group .parent-call-control",
      ),
      pageScrollWidth: document.scrollingElement?.scrollWidth ?? 0,
      localVideo: toBox(sessionElement?.closest(
        ".parent-call-video-tile, .call-drawing-mini-video, .call-sticker-video",
      ) ?? null),
      session: toBox(sessionElement),
      toolbarButtons: visibleBoxes(".parent-call-toolbar .parent-call-control"),
      videoTiles: visibleBoxes(
        ".parent-call-main-layout .parent-call-video-tile",
      ),
    };
  });

  expect(metrics.clientWidth).toBe(width);
  expect(metrics.pageScrollWidth).toBeLessThanOrEqual(width);
  expect(metrics.toolbarButtons).not.toHaveLength(0);
  for (const button of metrics.toolbarButtons) {
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect(button.left).toBeGreaterThanOrEqual(-0.5);
    expect(button.right).toBeLessThanOrEqual(width + 0.5);
  }

  if (metrics.session) {
    expect(metrics.localVideo).not.toBeNull();
    expect(metrics.session.top).toBeGreaterThanOrEqual(-0.5);
    expect(metrics.session.left).toBeGreaterThanOrEqual(metrics.localVideo!.left - 0.5);
    expect(metrics.session.right).toBeLessThanOrEqual(metrics.localVideo!.right + 0.5);
    expect(metrics.session.bottom).toBeLessThanOrEqual(metrics.localVideo!.bottom + 0.5);
    for (const button of metrics.toolbarButtons) {
      expect(boxesOverlap(metrics.session, button)).toBe(false);
    }
  }

  if (width <= 820) {
    expect(metrics.deviceButtons).toHaveLength(4);
    expect(metrics.featureButtons).toHaveLength(3);
    expect(Math.min(...metrics.featureButtons.map(({ top }) => top))).toBeGreaterThanOrEqual(
      Math.max(...metrics.deviceButtons.map(({ bottom }) => bottom)) - 1,
    );
  }
}

async function expectCallLayout(page: Page, width: number) {
  await setCallMode(page);
  await setConversationPet(page, false);
  await expect(page.locator(".parent-call-main-layout.is-pet-closed")).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const layout = document.querySelector(".parent-call-main-layout")!.getBoundingClientRect();
    const remote = document.querySelector(".parent-call-video-tile.is-remote")!.getBoundingClientRect();
    return Math.abs(layout.right - remote.right);
  })).toBeLessThan(1);
  await expect.poll(() => page.evaluate(() => {
    const remote = document.querySelector(".parent-call-video-tile.is-remote")!.getBoundingClientRect();
    const preview = document.querySelector(
      ".parent-call-side-column .parent-call-video-tile.is-local",
    )!.getBoundingClientRect();
    return Math.abs(preview.width / preview.height - remote.width / remote.height);
  })).toBeLessThan(0.08);
  await expect.poll(() => page.evaluate(() => {
    const remote = document.querySelector(".parent-call-video-tile.is-remote")!.getBoundingClientRect();
    const preview = document.querySelector(
      ".parent-call-side-column .parent-call-video-tile.is-local",
    )!.getBoundingClientRect();
    return preview.width / remote.width;
  })).toBeLessThan(0.5);
  await expectPageContained(page, width);

  const videoMetrics = await page.evaluate(() => {
    const remote = document.querySelector(".parent-call-video-tile.is-remote")!;
    const preview = document.querySelector(
      ".parent-call-side-column .parent-call-video-tile.is-local",
    )!;
    const remoteRect = remote.getBoundingClientRect();
    const previewRect = preview.getBoundingClientRect();
    return {
      preview: {
        bottom: previewRect.bottom,
        height: previewRect.height,
        left: previewRect.left,
        right: previewRect.right,
        top: previewRect.top,
        width: previewRect.width,
      },
      previewAspect: previewRect.width / previewRect.height,
      remote: {
        bottom: remoteRect.bottom,
        height: remoteRect.height,
        left: remoteRect.left,
        right: remoteRect.right,
        top: remoteRect.top,
        width: remoteRect.width,
      },
      remoteAspect: remoteRect.width / remoteRect.height,
    };
  });

  expect(videoMetrics.preview.width).toBeLessThan(videoMetrics.remote.width * 0.5);
  expect(Math.abs(videoMetrics.previewAspect - videoMetrics.remoteAspect)).toBeLessThan(0.08);
  expect(videoMetrics.preview.left).toBeGreaterThanOrEqual(videoMetrics.remote.left);
  expect(videoMetrics.preview.right).toBeLessThanOrEqual(videoMetrics.remote.right + 0.5);
  expect(videoMetrics.preview.top).toBeGreaterThanOrEqual(videoMetrics.remote.top);
  expect(videoMetrics.preview.bottom).toBeLessThanOrEqual(videoMetrics.remote.bottom + 0.5);
}

async function expectDrawingLayout(page: Page, width: number) {
  await setConversationPet(page, true);
  const buttons = await featureButtons(page);
  await buttons.nth(0).click();
  await expect(page.locator(".call-drawing-layout")).toBeVisible();
  await expect(page.locator(".call-drawing-tool-group")).toHaveCount(3);
  await expect(page.locator(".call-drawing-group-label")).toHaveCount(0);
  const widthDots = page.locator(".call-drawing-width-preview");
  await expect(widthDots).toHaveCount(3);
  expect(await widthDots.evaluateAll((dots) => dots.map((dot) => dot.getBoundingClientRect().width)))
    .toEqual([10, 18, 28]);
  await expectPageContained(page, width);

  const metrics = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return {
        bottom: rect.bottom,
        height: rect.height,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        width: rect.width,
      };
    };
    const drawingTools = [...document.querySelectorAll(
      ".call-drawing-toolbar button",
    )].map((element) => {
      const rect = element.getBoundingClientRect();
      return { height: rect.height, width: rect.width };
    });
    return {
      actions: box(".call-drawing-tool-group.is-action-group"),
      board: box(".call-drawing-board"),
      canvas: box(".call-drawing-canvas-wrap"),
      colors: box(".call-drawing-tool-group.is-color-group"),
      deviceGroup: box(".parent-call-toolbar-group.is-device-group"),
      drawingTools,
      featureGroup: box(".parent-call-toolbar-group.is-feature-group"),
      palette: box(".parent-call-toolbar-palette"),
      participants: box(".call-drawing-participants"),
      pet: box(".call-drawing-pet-rail"),
      tools: box(".call-drawing-tool-group.is-tool-group"),
    };
  });

  expect(metrics.canvas.width / metrics.canvas.height).toBeCloseTo(4 / 3, 1);
  expect(metrics.canvas.width).toBeLessThanOrEqual(metrics.board.width + 0.5);
  if (width > 820) {
    expect(metrics.deviceGroup.right).toBeLessThanOrEqual(metrics.palette.left + 0.5);
    expect(metrics.palette.right).toBeLessThanOrEqual(metrics.featureGroup.left + 0.5);
    expect(metrics.palette.top).toBeLessThan(metrics.deviceGroup.bottom);
    expect(metrics.palette.bottom).toBeGreaterThan(metrics.deviceGroup.top);
    expect(metrics.colors.bottom).toBeLessThanOrEqual(metrics.tools.top + 0.5);
    expect(metrics.actions.top).toBeLessThanOrEqual(metrics.colors.top + 0.5);
    expect(metrics.actions.bottom).toBeGreaterThanOrEqual(metrics.tools.bottom - 0.5);
  }
  if (width <= 820) {
    expect(metrics.participants.bottom).toBeLessThanOrEqual(metrics.board.top + 1);
    expect(metrics.pet.top).toBeGreaterThanOrEqual(metrics.board.bottom - 1);
    for (const tool of metrics.drawingTools) {
      expect(tool.width).toBeGreaterThanOrEqual(44);
      expect(tool.height).toBeGreaterThanOrEqual(44);
    }
  }

  const gradientButton = page.getByRole("button", { name: "더 많은 색상 고르기" });
  await gradientButton.click();
  await expect(page.locator("#drawing-color-popover")).toBeVisible();
  await expect(page.locator(".call-drawing-extra-colors button")).toHaveCount(16);
  await expect(page.locator("#drawing-color-popover input")).toHaveCount(0);
  const popoverBox = await page.locator("#drawing-color-popover").boundingBox();
  expect(popoverBox).not.toBeNull();
  expect(popoverBox!.x).toBeGreaterThanOrEqual(-0.5);
  expect(popoverBox!.x + popoverBox!.width).toBeLessThanOrEqual(width + 0.5);
  await page.locator(".call-drawing-extra-colors button").first().click();
  await expect(page.locator("#drawing-color-popover")).toHaveCount(0);
  await expect(gradientButton).toHaveAttribute("aria-pressed", "true");

  await buttons.nth(0).click();
  await expect(page.locator(".parent-call-main-layout")).toBeVisible();
}

async function expectStickerLayout(page: Page, width: number) {
  const buttons = await featureButtons(page);
  await buttons.nth(1).click();
  await expect(page.locator(".call-sticker-layout")).toBeVisible();
  await expectPageContained(page, width);

  const metrics = await page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return {
        bottom: rect.bottom,
        height: rect.height,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        width: rect.width,
      };
    };
    const videos = [...document.querySelectorAll(".call-sticker-video")].map(
      (element) => {
        const rect = element.getBoundingClientRect();
        return {
          bottom: rect.bottom,
          height: rect.height,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          width: rect.width,
        };
      },
    );
    const palette = document.querySelector(".call-sticker-palette")!;
    return {
      palette: box(".call-sticker-palette-panel"),
      paletteClientWidth: palette.clientWidth,
      paletteScrollWidth: palette.scrollWidth,
      pet: box(".call-sticker-layout > .call-mode-pet-overlay"),
      videos,
    };
  });

  expect(metrics.paletteScrollWidth).toBeGreaterThanOrEqual(metrics.paletteClientWidth);
  if (width <= 820) {
    expect(metrics.palette.top).toBeGreaterThanOrEqual(
      Math.max(...metrics.videos.map(({ bottom }) => bottom)) - 1,
    );
    expect(metrics.pet.top).toBeGreaterThanOrEqual(metrics.palette.bottom - 1);
  }
  if (width <= 600) {
    expect(metrics.videos).toHaveLength(2);
    expect(metrics.videos[1].top).toBeGreaterThanOrEqual(metrics.videos[0].bottom - 1);
  }

  await buttons.nth(1).click();
  await expect(page.locator(".parent-call-main-layout")).toBeVisible();
}

test("parent call stays contained across call, drawing, and sticker modes", async ({ page }) => {
  test.setTimeout(60_000);
  await seedParent(page);
  await installApi(page, createApiState());
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");

  for (const width of VIEWPORT_WIDTHS) {
    await test.step(`${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await allowResponsiveInspection(page);
      await expectCallLayout(page, width);
      await expectDrawingLayout(page, width);
      await expectStickerLayout(page, width);
    });
  }
});
