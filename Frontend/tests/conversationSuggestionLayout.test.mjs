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

test("패널 높이가 부족하면 질문 목록이 줄어들고 다른 주제 버튼은 남는다", () => {
  // 통화 모드 패널 높이는 사이드 컬럼이 정해서 창이 낮으면 컨텐츠가 넘친다.
  // 넘치는 몫은 질문 목록이 흡수해야 한다.
  const list = rule(".conversation-pet-question-list");

  assert.match(list, /min-height:\s*0/);
  assert.match(list, /flex:\s*0\s+1\s+auto/);
  assert.match(list, /overflow-y:\s*auto/);

  const otherTopic = rule(".conversation-pet-panel .conversation-pet-other-topic-card");

  assert.match(otherTopic, /flex:\s*0\s+0\s+auto/);
});
