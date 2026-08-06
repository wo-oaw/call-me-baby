import test from "node:test";
import assert from "node:assert/strict";

import {
  mergeConversationSuggestions,
  sortConversationSuggestions,
} from "../node_modules/.tmp/conversationSuggestionQueue.mjs";

const NOW = Date.parse("2026-08-06T00:00:20Z");

function suggestion(overrides = {}) {
  return {
    suggestionId: "sug-default",
    suggestionType: "TOPIC_CONFIRMATION",
    question: "이야기를 더 해볼까요?",
    topicKey: "DEFAULT",
    topicName: "기본",
    matchType: "SEMANTIC",
    semanticSimilarity: 0.8,
    priority: 100,
    evidenceText: null,
    status: "AVAILABLE",
    createdAt: "2026-08-06T00:00:00Z",
    exposedAt: null,
    expiresAt: "2026-08-06T00:00:30Z",
    selectedAt: null,
    ...overrides,
  };
}

test("new strong direct topic is ordered before an older semantic topic", () => {
  const sorted = sortConversationSuggestions([
    suggestion({ suggestionId: "semantic-old" }),
    suggestion({
      suggestionId: "direct-new",
      matchType: "DIRECT",
      priority: 300,
      createdAt: "2026-08-06T00:00:10Z",
    }),
  ]);

  assert.deepEqual(sorted.map((item) => item.suggestionId), [
    "direct-new",
    "semantic-old",
  ]);
});

test("an exposed topic stays pinned while new topics arrive", () => {
  const sorted = sortConversationSuggestions([
    suggestion({
      suggestionId: "exposed-old",
      exposedAt: "2026-08-06T00:00:05Z",
      expiresAt: null,
    }),
    suggestion({ suggestionId: "direct-new", priority: 330 }),
  ]);

  assert.equal(sorted[0].suggestionId, "exposed-old");
});

test("a generated question set is shown before remaining topic candidates", () => {
  const sorted = sortConversationSuggestions([
    suggestion({ suggestionId: "remaining-topic", priority: 330 }),
    suggestion({
      suggestionId: "question-set",
      suggestionType: "QUESTION",
      priority: 1000,
      expiresAt: null,
    }),
  ]);

  assert.equal(sorted[0].suggestionId, "question-set");
});

test("expired unseen topics are removed and same id is updated", () => {
  const merged = mergeConversationSuggestions(
    [
      suggestion({
        suggestionId: "expired",
        expiresAt: "2026-08-06T00:00:19Z",
      }),
      suggestion({ suggestionId: "same", evidenceText: "이전 근거" }),
    ],
    [
      suggestion({
        suggestionId: "same",
        evidenceText: "최신 근거",
        createdAt: "2026-08-06T00:00:15Z",
      }),
    ],
    NOW,
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].suggestionId, "same");
  assert.equal(merged[0].evidenceText, "최신 근거");
});
