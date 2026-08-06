import assert from "node:assert/strict";
import { test } from "node:test";

import { parseConversationSuggestion } from "../node_modules/.tmp/conversationSuggestions.mjs";

const base = {
  suggestionId: "sug_topic",
  suggestionType: "TOPIC_CONFIRMATION",
  question: "공룡 이야기를 더 이어가 볼까요?",
  topicKey: "DINOSAURS",
  topicName: "공룡",
  evidenceText: "티라노사우루스가 제일 좋아",
  questionSetId: null,
  parentTopicSuggestionId: null,
  questions: [],
  status: "AVAILABLE",
  createdAt: "2026-08-06T04:00:00Z",
  selectedAt: null,
};

test("주제 추천은 이름과 발화 근거를 보존한다", () => {
  const parsed = parseConversationSuggestion(base);

  assert.equal(parsed.topicName, "공룡");
  assert.equal(parsed.evidenceText, "티라노사우루스가 제일 좋아");
  assert.deepEqual(parsed.questions, []);
});

test("질문 추천은 정확히 세 개를 한 묶음으로 파싱한다", () => {
  const parsed = parseConversationSuggestion({
    ...base,
    suggestionId: "sug_question_set",
    suggestionType: "QUESTION",
    questionSetId: "qset_topic",
    parentTopicSuggestionId: "sug_topic",
    questions: [
      { questionId: "q1", text: "어떤 공룡이 제일 좋아?" },
      { questionId: "q2", text: "그 공룡을 만나면 뭘 하고 싶어?" },
      { questionId: "q3", text: "그 공룡은 어떤 소리를 낼까?" },
    ],
  });

  assert.equal(parsed.questionSetId, "qset_topic");
  assert.equal(parsed.questions.length, 3);
});

test("질문이 세 개가 아니면 잘못된 응답으로 거절한다", () => {
  assert.throws(() =>
    parseConversationSuggestion({
      ...base,
      suggestionType: "QUESTION",
      questionSetId: "qset_topic",
      parentTopicSuggestionId: "sug_topic",
      questions: [
        { questionId: "q1", text: "첫 질문" },
        { questionId: "q2", text: "둘째 질문" },
      ],
    }),
  );
});
