import assert from "node:assert/strict";
import { test } from "node:test";

import {
  MINIMUM_PC_VIEWPORT_WIDTH,
  isDesktopViewportTooNarrow,
} from "../node_modules/.tmp/DesktopViewportGuard.mjs";

test("1920px 화면을 3분의 1 줄인 1280px부터 PC 화면으로 허용한다", () => {
  assert.equal(MINIMUM_PC_VIEWPORT_WIDTH, 1280);
  assert.equal(isDesktopViewportTooNarrow(1279), true);
  assert.equal(isDesktopViewportTooNarrow(1280), false);
});
