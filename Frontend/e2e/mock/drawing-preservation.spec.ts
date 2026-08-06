import { expect, test, type Page } from "@playwright/test";
import {
  CALL_ROOM_ID,
  CHILD_ID,
  INVITE_TOKEN,
  createApiState,
  expectSingleActiveConnection,
  installApi,
  seedGuest,
  seedParent,
} from "../support/callFixtures";

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => console.error(`[browser] ${error.stack ?? error.message}`));
});

async function openDrawing(page: Page) {
  await page.getByRole("button", { name: /그림판/ }).click();
  const canvas = page.locator("canvas.call-drawing-canvas");
  await expect(canvas).toBeVisible();
  return canvas;
}

async function drawStroke(page: Page) {
  const canvas = page.locator("canvas.call-drawing-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("drawing canvas has no bounds");
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.65, { steps: 8 });
  await page.mouse.up();
}

async function canvasData(page: Page) {
  return page.locator("canvas.call-drawing-canvas").evaluate(
    (canvas) => (canvas as HTMLCanvasElement).toDataURL("image/png"),
  );
}

async function localChildSnapshotVersion(page: Page) {
  return page.evaluate(
    ({ key }) =>
      new Promise<number>((resolve, reject) => {
        const openRequest = indexedDB.open("callmebaby-call-canvas", 1);
        openRequest.onerror = () => reject(openRequest.error);
        openRequest.onsuccess = () => {
          const database = openRequest.result;
          const transaction = database.transaction("snapshots", "readonly");
          const request = transaction.objectStore("snapshots").get(key);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            resolve(Number(request.result?.version ?? 0));
            database.close();
          };
        };
      }),
    { key: `${CALL_ROOM_ID}:${CHILD_ID}:CHILD` },
  );
}

async function canvasHash(page: Page) {
  return page.locator("canvas.call-drawing-canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(
      0,
      0,
      canvas.width,
      canvas.height,
    ).data;
    let hash = 2166136261;
    for (let index = 0; index < pixels.length; index += 97) {
      hash = Math.imul(hash ^ pixels[index], 16777619);
    }
    return hash >>> 0;
  });
}

async function canvasInk(page: Page) {
  return page.locator("canvas.call-drawing-canvas").evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    let minX = canvas.width;
    let minY = canvas.height;
    let maxX = -1;
    let maxY = -1;
    for (let offset = 3; offset < pixels.length; offset += 4) {
      if (pixels[offset] === 0) continue;
      const pixel = (offset - 3) / 4;
      const x = pixel % canvas.width;
      const y = Math.floor(pixel / canvas.width);
      count += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { count, minX, minY, maxX, maxY };
  });
}

async function expectCanvasEquivalent(first: Page, second: Page) {
  await expect.poll(async () => (await canvasInk(second)).count).toBeGreaterThan(0);
  const [left, right] = await Promise.all([canvasInk(first), canvasInk(second)]);
  for (const key of ["minX", "minY", "maxX", "maxY"] as const) {
    expect(Math.abs(left[key] - right[key])).toBeLessThanOrEqual(4);
  }
  expect(Math.abs(left.count - right.count) / Math.max(left.count, right.count)).toBeLessThan(0.08);
}

async function relayMessages(source: Page, target: Page, fromIndex: number) {
  await expect.poll(() => source.evaluate(({ start }) => {
    const decoder = new TextDecoder();
    return window.__CALL_E2E_LIVEKIT__!.messages.slice(start).some((message) => {
      if (message.topic !== "callmebaby-drawing") return false;
      try {
        return JSON.parse(decoder.decode(new Uint8Array(message.bytes))).type === "stroke-end";
      } catch {
        return false;
      }
    });
  }, { start: fromIndex })).toBe(true);
  const messages = await source.evaluate(
    ({ start }) => window.__CALL_E2E_LIVEKIT__!.messages.slice(start),
    { start: fromIndex },
  );
  await target.evaluate((items) => {
    for (const message of items) window.__CALL_E2E_LIVEKIT__!.receive(message);
  }, messages);
  return fromIndex + messages.length;
}

test("부모 그림 snapshot을 저장하고 새로고침 후 최신 revision을 복구한다", async ({ page }) => {
  const state = createApiState();
  await seedParent(page);
  await installApi(page, state);
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");
  await openDrawing(page);
  await drawStroke(page);
  await expect.poll(() => state.snapshotWrites, { timeout: 5_000 }).toBe(1);
  const before = await canvasHash(page);
  const savedVersion = Number(state.snapshot?.version);
  expect(savedVersion).toBeGreaterThan(0);

  await page.reload();
  await expectSingleActiveConnection(page, "parent");
  await openDrawing(page);
  await expect.poll(() => canvasHash(page)).toBe(before);
  await page.waitForTimeout(1_700);
  expect(state.snapshotWrites).toBe(1);
  await drawStroke(page);
  await expect.poll(() => state.snapshotWrites, { timeout: 5_000 }).toBe(2);
  expect(Number(state.snapshot?.version)).toBeGreaterThan(savedVersion);
});

test("아이 그림은 guest session과 IndexedDB fallback으로 새로고침 후 복구된다", async ({ page }) => {
  const state = createApiState();
  await seedGuest(page);
  await installApi(page, state);
  await page.goto(`/call/invites/${INVITE_TOKEN}`);
  await expectSingleActiveConnection(page, "child");
  await openDrawing(page);
  await drawStroke(page);
  await expect.poll(() => localChildSnapshotVersion(page), { timeout: 5_000 }).toBeGreaterThan(0);
  await expect(page.locator(".call-drawing-save-toast")).not.toBeVisible();
  const before = await canvasHash(page);

  await page.reload();
  await expectSingleActiveConnection(page, "child");
  await openDrawing(page);
  await expect.poll(() => canvasHash(page)).toBe(before);
  expect(state.inviteChecks).toBe(0);
  expect(state.guestTokens).toBe(2);
});

test("부모와 아이 캔버스는 재접속 후 LiveKit data channel로 양방향 동기화된다", async ({ browser }) => {
  const parentContext = await browser.newContext();
  const childContext = await browser.newContext();
  const parent = await parentContext.newPage();
  const child = await childContext.newPage();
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

  await openDrawing(parent);
  await openDrawing(child);
  let parentMessageIndex = await parent.evaluate(() => window.__CALL_E2E_LIVEKIT__!.messages.length);
  let childMessageIndex = await child.evaluate(() => window.__CALL_E2E_LIVEKIT__!.messages.length);
  await drawStroke(parent);
  parentMessageIndex = await relayMessages(parent, child, parentMessageIndex);
  await expectCanvasEquivalent(parent, child);
  await drawStroke(child);
  childMessageIndex = await relayMessages(child, parent, childMessageIndex);
  await expectCanvasEquivalent(parent, child);
  expect(parentMessageIndex).toBeGreaterThan(0);
  expect(childMessageIndex).toBeGreaterThan(0);

  await parentContext.close();
  await childContext.close();
});

test("명시적 종료는 최신 PNG 업로드, diary 연결, 방 종료 순서를 보장한다", async ({ page }) => {
  const state = createApiState();
  const events: string[] = [];
  await seedParent(page);
  await installApi(page, state, {
    upload: async (route) => {
      events.push("s3-put");
      await route.fulfill({ status: 200, body: "" });
    },
  });
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/drawing/upload-url")) events.push("upload-url");
    if (path.endsWith("/drawing") && request.method() === "PUT") events.push("diary-drawing");
    if (path.endsWith("/end")) events.push("end-room");
  });
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");
  await openDrawing(page);
  await drawStroke(page);
  await expect.poll(() => state.snapshotWrites, { timeout: 5_000 }).toBe(1);

  await page.getByRole("button", { name: /^통화 종료/ }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "통화 종료" }).click();
  await expect.poll(() => state.ended, { timeout: 10_000 }).toBe(1);
  expect(events.indexOf("upload-url")).toBeLessThan(events.indexOf("s3-put"));
  expect(events.indexOf("s3-put")).toBeLessThan(events.indexOf("diary-drawing"));
  expect(events.indexOf("diary-drawing")).toBeLessThan(events.indexOf("end-room"));
});

test("1분 미만 통화는 경고 후 그림을 저장하지 않고 정상 종료한다", async ({ page }) => {
  const state = createApiState();
  state.startedAt = new Date(Date.now() - 30_000).toISOString();
  const drawingRequests: string[] = [];
  await seedParent(page);
  await installApi(page, state);
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith(`/api/call-rooms/${CALL_ROOM_ID}/drawing`)) {
      drawingRequests.push(path);
    }
  });
  await page.goto("/call/connecting");
  await expectSingleActiveConnection(page, "parent");
  await openDrawing(page);
  await drawStroke(page);

  await page.getByRole("button", { name: /^통화 종료/ }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("1분 미만 통화를 종료할까요?");
  await expect(dialog).toContainText("그림일기가 저장되지 않고 통화가 종료돼요");

  await dialog.getByRole("button", { name: "계속 통화하기" }).click();
  await expect(dialog).not.toBeVisible();
  expect(state.ended).toBe(0);

  await page.getByRole("button", { name: /^통화 종료/ }).click();
  await dialog.getByRole("button", { name: "통화 종료" }).click();
  await expect.poll(() => state.ended, { timeout: 10_000 }).toBe(1);
  expect(drawingRequests).toEqual([]);
});

test("최종 업로드 실패 시 임시 그림을 보존하고 단일 재시도로 완료한다", async ({ page }) => {
  const state = createApiState();
  let uploadAttempts = 0;
  await seedParent(page);
  await installApi(page, state, {
    upload: async (route) => {
      uploadAttempts += 1;
      await route.fulfill({ status: uploadAttempts === 1 ? 503 : 200, body: "" });
    },
  });
  await page.goto("/call/connecting");
  await openDrawing(page);
  await drawStroke(page);
  await expect.poll(() => state.snapshotWrites, { timeout: 5_000 }).toBe(1);
  await page.getByRole("button", { name: /^통화 종료/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "통화 종료" }).click();
  await expect(page.getByRole("alert")).toContainText("임시 그림은 보관되어 있습니다");
  expect(state.ended).toBe(0);
  expect(state.snapshot).not.toBeNull();

  await page.getByRole("button", { name: "저장 다시 시도" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "통화 종료" }).click();
  await expect.poll(() => state.ended, { timeout: 10_000 }).toBe(1);
  expect(uploadAttempts).toBe(2);
});
