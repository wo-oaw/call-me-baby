import assert from "node:assert/strict";
import { test } from "node:test";

import { formatDiaryDate } from "../utils/diaryFormat.ts";

test("그림일기 통화 시각은 브라우저 현지 시간대로 표시한다", () => {
  const originalTimeZone = process.env.TZ;
  process.env.TZ = "America/Los_Angeles";

  try {
    assert.equal(
      formatDiaryDate("2026-01-01", "2026-01-01T16:30:00Z"),
      "2026년 1월 1일 08:30",
    );
  } finally {
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  }
});

test("잘못된 통화 시각은 서버의 날짜 표시로 안전하게 대체한다", () => {
  assert.equal(
    formatDiaryDate("2026-01-01", "not-a-timestamp"),
    "2026년 1월 1일",
  );
});
