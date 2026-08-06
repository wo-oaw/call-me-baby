// 실시간 대화 추천 API

import {
  ApiClientError,
  requestApiData,
  requestApiResponse,
} from "./apiClient";

export type ConversationSuggestionType = "TOPIC_CONFIRMATION" | "QUESTION";
export type ConversationSuggestionStatus = "AVAILABLE" | "SELECTED" | "HIDDEN";

export type ConversationQuestion = {
  questionId: string;
  text: string;
};

export type ConversationSuggestion = {
  suggestionId: string;
  suggestionType: ConversationSuggestionType;
  question: string;
  topicKey: string;
  topicName: string;
  matchType: string | null;
  semanticSimilarity: number | null;
  priority: number;
  evidenceText: string | null;
  questionSetId: string | null;
  parentTopicSuggestionId: string | null;
  questions: ConversationQuestion[];
  status: ConversationSuggestionStatus;
  createdAt: string | null;
  exposedAt: string | null;
  expiresAt: string | null;
  selectedAt: string | null;
};

type SuggestionStreamHandlers = {
  onConnected?: () => void | Promise<void>;
  onSuggestion: (suggestion: ConversationSuggestion) => void;
};

const SUGGESTION_CREATED_EVENT = "CONVERSATION_SUGGESTION_CREATED";

// 객체 형식 확인
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// 추천 유형 확인
function isSuggestionType(value: unknown): value is ConversationSuggestionType {
  return value === "TOPIC_CONFIRMATION" || value === "QUESTION";
}

// 추천 상태 확인
function isSuggestionStatus(value: unknown): value is ConversationSuggestionStatus {
  return value === "AVAILABLE" || value === "SELECTED" || value === "HIDDEN";
}

function nullableString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function nullableNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseQuestions(value: unknown): ConversationQuestion[] {
  if (!Array.isArray(value)) return [];
  const questions = value.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.questionId !== "string" ||
      typeof item.text !== "string"
    ) {
      throw new ApiClientError("질문 묶음 응답 형식을 확인해 주세요.", 200);
    }
    return { questionId: item.questionId, text: item.text };
  });
  return questions;
}

// 추천 응답 변환
export function parseConversationSuggestion(value: unknown): ConversationSuggestion {
  const questions = isRecord(value) ? parseQuestions(value.questions) : [];
  if (
    !isRecord(value) ||
    typeof value.suggestionId !== "string" ||
    !isSuggestionType(value.suggestionType) ||
    typeof value.question !== "string" ||
    typeof value.topicKey !== "string" ||
    typeof value.topicName !== "string" ||
    (value.evidenceText !== null && typeof value.evidenceText !== "string") ||
    (value.questionSetId !== null && typeof value.questionSetId !== "string") ||
    (value.parentTopicSuggestionId !== null &&
      typeof value.parentTopicSuggestionId !== "string") ||
    !isSuggestionStatus(value.status) ||
    (value.createdAt !== null && typeof value.createdAt !== "string") ||
    (value.exposedAt !== undefined &&
      value.exposedAt !== null &&
      typeof value.exposedAt !== "string") ||
    (value.expiresAt !== undefined &&
      value.expiresAt !== null &&
      typeof value.expiresAt !== "string") ||
    (value.selectedAt !== null && typeof value.selectedAt !== "string")
  ) {
    throw new ApiClientError("대화 추천 응답 형식을 확인해 주세요.", 200);
  }
  if (value.suggestionType === "QUESTION" && questions.length !== 3) {
    throw new ApiClientError("후속 질문은 정확히 3개여야 해요.", 200);
  }

  return {
    suggestionId: value.suggestionId,
    suggestionType: value.suggestionType,
    question: value.question,
    topicKey: value.topicKey,
    topicName: value.topicName,
    matchType: nullableString(value.matchType),
    semanticSimilarity: nullableNumber(value.semanticSimilarity),
    priority: nullableNumber(value.priority) ?? 0,
    evidenceText: value.evidenceText,
    questionSetId: value.questionSetId,
    parentTopicSuggestionId: value.parentTopicSuggestionId,
    questions,
    status: value.status,
    createdAt: value.createdAt,
    exposedAt: nullableString(value.exposedAt),
    expiresAt: nullableString(value.expiresAt),
    selectedAt: value.selectedAt,
  };
}

// 추천 이벤트 변환
function parseSuggestionEvent(
  value: unknown,
  callRoomId: number,
): ConversationSuggestion {
  const questions = isRecord(value) ? parseQuestions(value.questions) : [];
  if (
    !isRecord(value) ||
    value.callRoomId !== callRoomId ||
    typeof value.suggestionId !== "string" ||
    !isSuggestionType(value.suggestionType) ||
    typeof value.question !== "string" ||
    typeof value.topicKey !== "string" ||
    typeof value.topicName !== "string" ||
    (value.evidenceText !== null && typeof value.evidenceText !== "string") ||
    (value.questionSetId !== null && typeof value.questionSetId !== "string") ||
    (value.parentTopicSuggestionId !== null &&
      typeof value.parentTopicSuggestionId !== "string")
  ) {
    throw new ApiClientError("대화 추천 이벤트 형식을 확인해 주세요.", 200);
  }
  if (value.suggestionType === "QUESTION" && questions.length !== 3) {
    throw new ApiClientError("후속 질문은 정확히 3개여야 해요.", 200);
  }

  return {
    suggestionId: value.suggestionId,
    suggestionType: value.suggestionType,
    question: value.question,
    topicKey: value.topicKey,
    topicName: value.topicName,
    matchType: nullableString(value.matchType),
    semanticSimilarity: nullableNumber(value.semanticSimilarity),
    priority: nullableNumber(value.priority) ?? 0,
    evidenceText: value.evidenceText,
    questionSetId: value.questionSetId,
    parentTopicSuggestionId: value.parentTopicSuggestionId,
    questions,
    status: "AVAILABLE",
    createdAt: nullableString(value.createdAt),
    exposedAt: nullableString(value.exposedAt),
    expiresAt: nullableString(value.expiresAt),
    selectedAt: null,
  };
}

// SSE 블록 분리
function takeSseBlocks(buffer: string) {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  return {
    blocks: blocks.slice(0, -1),
    remainder: blocks[blocks.length - 1] ?? "",
  };
}

// SSE 블록 처리
function processSseBlock(
  block: string,
  callRoomId: number,
  handlers: SuggestionStreamHandlers,
) {
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventName = line.slice("event:".length).trimStart();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trimStart());
    }
  }

  if (eventName !== SUGGESTION_CREATED_EVENT || dataLines.length === 0) return;
  const payload = JSON.parse(dataLines.join("\n")) as unknown;
  handlers.onSuggestion(parseSuggestionEvent(payload, callRoomId));
}

// 추천 목록 조회
export async function getConversationSuggestions(callRoomId: number) {
  const value = await requestApiData(
    `/api/call-rooms/${callRoomId}/conversation-suggestions`,
  );
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new ApiClientError("대화 추천 목록 형식을 확인해 주세요.", 200);
  }
  return value.items.map(parseConversationSuggestion);
}

// 추천 노출 기록
export async function markConversationSuggestionExposed(
  callRoomId: number,
  suggestionId: string,
) {
  return parseConversationSuggestion(
    await requestApiData(
      `/api/call-rooms/${callRoomId}/conversation-suggestions/${encodeURIComponent(suggestionId)}/exposure`,
      { method: "POST" },
    ),
  );
}

// 추천 상태 변경
export async function updateConversationSuggestion(
  callRoomId: number,
  suggestionId: string,
  status: Exclude<ConversationSuggestionStatus, "AVAILABLE">,
) {
  return parseConversationSuggestion(
    await requestApiData(
      `/api/call-rooms/${callRoomId}/conversation-suggestions/${encodeURIComponent(suggestionId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      },
    ),
  );
}

// 추천 이벤트 스트림 수신
export async function streamConversationSuggestions(
  callRoomId: number,
  handlers: SuggestionStreamHandlers,
  signal: AbortSignal,
) {
  const response = await requestApiResponse(
    `/api/call-rooms/${callRoomId}/events`,
    {
      headers: { Accept: "text/event-stream" },
      signal,
    },
  );
  if (!response.ok) {
    throw new ApiClientError(
      "대화 추천 연결을 시작하지 못했습니다.",
      response.status,
    );
  }
  if (!response.body) {
    throw new ApiClientError("대화 추천 연결을 확인해 주세요.", 200);
  }

  await handlers.onConnected?.();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = takeSseBlocks(buffer);
      buffer = parsed.remainder;
      parsed.blocks.forEach((block) =>
        processSseBlock(block, callRoomId, handlers),
      );
    }
  } finally {
    reader.releaseLock();
  }
}
