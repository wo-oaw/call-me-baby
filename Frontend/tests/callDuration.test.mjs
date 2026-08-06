import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateCallDurationSeconds,
  formatCallDuration,
  isCallTooShortForDiary,
} from "../node_modules/.tmp/useCallDuration.js";

test("서버 기준 경과시간에 performance.now 경과분을 더한다", () => {
  assert.equal(
    calculateCallDurationSeconds(
      { baseElapsedSeconds: 37, receivedAt: 1_000, running: true },
      4_600,
    ),
    40,
  );
});

test("백그라운드에서 interval 틱이 누락되어도 현재 시각으로 복구한다", () => {
  assert.equal(
    calculateCallDurationSeconds(
      { baseElapsedSeconds: 12, receivedAt: 5_000, running: true },
      35_900,
    ),
    42,
  );
});

test("종료된 통화는 서버 최종 경과시간으로 고정한다", () => {
  assert.equal(
    calculateCallDurationSeconds(
      { baseElapsedSeconds: 125, receivedAt: 1_000, running: false },
      100_000,
    ),
    125,
  );
});

test("통화시간을 HH:MM:SS로 공통 포맷팅한다", () => {
  assert.equal(formatCallDuration(3_661), "01:01:01");
});

test("그림일기 최소 통화시간은 60초부터 충족한다", () => {
  assert.equal(isCallTooShortForDiary(59), true);
  assert.equal(isCallTooShortForDiary(60), false);
});
