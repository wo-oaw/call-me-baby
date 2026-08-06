import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createCallEndRequestPayload,
  createCallEndedPayload,
  getCallEndSkipDiary,
  isCallEndRequestPayload,
  isCallEndedPayload,
} from "../node_modules/.tmp/callLifecycleChannel.mjs";

test("짧은 통화 종료 결정을 상대 참가자에게 전달한다", () => {
  const request = createCallEndRequestPayload({ skipDiary: true });
  const ended = createCallEndedPayload({ skipDiary: false });

  assert.equal(isCallEndRequestPayload(request), true);
  assert.equal(getCallEndSkipDiary(request), true);
  assert.equal(isCallEndedPayload(ended), true);
  assert.equal(getCallEndSkipDiary(ended), false);
});

test("기존 종료 메시지는 수신자의 통화시간 판단을 사용한다", () => {
  assert.equal(getCallEndSkipDiary(createCallEndRequestPayload()), null);
  assert.equal(getCallEndSkipDiary(new TextEncoder().encode("invalid")), null);
});
