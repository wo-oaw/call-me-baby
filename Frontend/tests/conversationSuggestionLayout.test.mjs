import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(
  new URL("../styles/parent-video-call.css", import.meta.url),
  "utf8",
);

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule must exist`);
  return match[1];
}

test("긴 추천 근거는 두 줄 안에서 잘리고 공백 없는 문자열도 카드 안에 머문다", () => {
  const evidence = rule(".conversation-pet-evidence");

  assert.match(evidence, /overflow:\s*hidden/);
  assert.match(evidence, /overflow-wrap:\s*anywhere/);
  assert.match(evidence, /word-break:\s*break-word/);
  assert.match(evidence, /-webkit-line-clamp:\s*2/);
  assert.match(evidence, /line-clamp:\s*2/);
});

test("추천 선택 버튼 영역은 근거 길이와 무관하게 카드 하단을 유지한다", () => {
  const actions = rule(".conversation-pet-actions");

  assert.match(actions, /width:\s*100%/);
  assert.match(actions, /flex:\s*0\s+0\s+auto/);
  assert.match(actions, /margin-top:\s*auto/);
});
