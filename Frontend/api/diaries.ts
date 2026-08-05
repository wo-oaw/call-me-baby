import { ApiClientError, requestApiData } from "./apiClient";

export type DiaryStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "CONFIRMED";

export type DiaryFailureCode = "INSUFFICIENT_CHILD_SPEECH";

export type DiarySummary = {
  id: number;
  callRoomId: number;
  childId: number;
  childName: string;
  childProfileImageKey: string | null;
  diaryDate: string;
  body: string | null;
  diaryStatus: DiaryStatus;
  failureCode: DiaryFailureCode | null;
  drawingUrl: string | null;
  hasMemo: boolean;
  callStartedAt: string | null;
  callEndedAt: string | null;
  callDurationSeconds: number | null;
};

export type DiaryDetail = DiarySummary & {
  memoContent: string | null;
  remainingRegenerationAttempts: number;
};

export type DiaryGenerationResult = {
  diaryId: number;
  callRoomId: number;
  diaryStatus: DiaryStatus;
  requestedAt: string;
};

export type DiaryMemo = {
  diaryId: number;
  memoContent: string | null;
};

export type DiaryList = {
  items: DiarySummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export class DiaryApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "DiaryApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === "number";
}

function parseDiaryStatus(value: unknown): DiaryStatus {
  if (
    value === "PENDING" ||
    value === "PROCESSING" ||
    value === "COMPLETED" ||
    value === "FAILED" ||
    value === "CONFIRMED"
  ) {
    return value;
  }
  throw new DiaryApiError("그림일기 상태를 확인하지 못했습니다.", 200);
}

function parseDiaryFailureCode(value: unknown): DiaryFailureCode | null {
  if (value === null || value === undefined) return null;
  if (value === "INSUFFICIENT_CHILD_SPEECH") return value;
  throw new DiaryApiError("그림일기 실패 사유를 확인하지 못했습니다.", 200);
}

function parseDiarySummary(value: unknown): DiarySummary {
  if (
    !isRecord(value) ||
    typeof value.id !== "number" ||
    typeof value.callRoomId !== "number" ||
    typeof value.childId !== "number" ||
    typeof value.childName !== "string" ||
    !isNullableString(value.childProfileImageKey) ||
    typeof value.diaryDate !== "string" ||
    !isNullableString(value.body) ||
    !isNullableString(value.drawingUrl) ||
    typeof value.hasMemo !== "boolean" ||
    !isNullableString(value.callStartedAt) ||
    !isNullableString(value.callEndedAt) ||
    !isNullableNumber(value.callDurationSeconds)
  ) {
    throw new DiaryApiError(
      "그림일기 응답 형식을 확인해 주세요.",
      200,
    );
  }

  return {
    id: value.id,
    callRoomId: value.callRoomId,
    childId: value.childId,
    childName: value.childName,
    childProfileImageKey: value.childProfileImageKey,
    diaryDate: value.diaryDate,
    body: value.body,
    diaryStatus: parseDiaryStatus(value.diaryStatus),
    failureCode: parseDiaryFailureCode(value.failureCode),
    drawingUrl: value.drawingUrl,
    hasMemo: value.hasMemo,
    callStartedAt: value.callStartedAt,
    callEndedAt: value.callEndedAt,
    callDurationSeconds: value.callDurationSeconds,
  };
}

function parseDiaryDetail(value: unknown): DiaryDetail {
  const summary = parseDiarySummary(value);
  if (
    !isRecord(value) ||
    !isNullableString(value.memoContent) ||
    typeof value.remainingRegenerationAttempts !== "number" ||
    !Number.isInteger(value.remainingRegenerationAttempts) ||
    value.remainingRegenerationAttempts < 0
  ) {
    throw new DiaryApiError(
      "그림일기 상세 응답 형식을 확인해 주세요.",
      200,
    );
  }
  return {
    ...summary,
    memoContent: value.memoContent,
    remainingRegenerationAttempts: value.remainingRegenerationAttempts,
  };
}

function parseDiaryGenerationResult(value: unknown): DiaryGenerationResult {
  if (
    !isRecord(value) ||
    typeof value.diaryId !== "number" ||
    typeof value.callRoomId !== "number" ||
    typeof value.requestedAt !== "string"
  ) {
    throw new DiaryApiError(
      "그림일기 생성 응답 형식을 확인해 주세요.",
      200,
    );
  }

  return {
    diaryId: value.diaryId,
    callRoomId: value.callRoomId,
    diaryStatus: parseDiaryStatus(value.diaryStatus),
    requestedAt: value.requestedAt,
  };
}

function parseDiaryMemo(value: unknown): DiaryMemo {
  if (
    !isRecord(value) ||
    typeof value.diaryId !== "number" ||
    !isNullableString(value.memoContent)
  ) {
    throw new DiaryApiError(
      "그림일기 메모 응답 형식을 확인해 주세요.",
      200,
    );
  }

  return {
    diaryId: value.diaryId,
    memoContent: value.memoContent,
  };
}

async function diaryRequest(
  path: string,
  init: RequestInit = {},
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    return await requestApiData(
      path,
      { ...init, signal },
      { requiresAuth: true },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    if (error instanceof DiaryApiError) throw error;
    if (error instanceof ApiClientError) {
      throw new DiaryApiError(error.message, error.status, error.code);
    }
    throw new DiaryApiError(
      error instanceof Error
        ? error.message
        : "그림일기 요청을 처리하지 못했습니다.",
      0,
    );
  }
}

export async function getDiaries(
  filters: {
    childId?: number;
    date?: string;
    page?: number;
    size?: number;
  } = {},
  signal?: AbortSignal,
): Promise<DiaryList> {
  const params = new URLSearchParams({
    page: String(filters.page ?? 0),
    size: String(filters.size ?? 100),
  });
  if (filters.childId !== undefined) {
    params.set("childId", String(filters.childId));
  }
  if (filters.date) params.set("date", filters.date);

  const value = await diaryRequest(
    `/api/diaries?${params.toString()}`,
    {},
    signal,
  );
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== "number" ||
    typeof value.size !== "number" ||
    typeof value.totalElements !== "number" ||
    typeof value.totalPages !== "number"
  ) {
    throw new DiaryApiError(
      "그림일기 목록 응답 형식을 확인해 주세요.",
      200,
    );
  }

  return {
    items: value.items.map(parseDiarySummary),
    page: value.page,
    size: value.size,
    totalElements: value.totalElements,
    totalPages: value.totalPages,
  };
}

export async function getAllDiaries(
  filters: { childId?: number; date?: string } = {},
  signal?: AbortSignal,
): Promise<DiarySummary[]> {
  const firstPage = await getDiaries(
    { ...filters, page: 0, size: 100 },
    signal,
  );
  if (firstPage.totalPages <= 1) return firstPage.items;

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.totalPages - 1 }, (_, index) =>
      getDiaries(
        { ...filters, page: index + 1, size: 100 },
        signal,
      ),
    ),
  );
  return [
    ...firstPage.items,
    ...remainingPages.flatMap((page) => page.items),
  ];
}

export async function getDiaryDetail(
  diaryId: number,
  signal?: AbortSignal,
): Promise<DiaryDetail> {
  return parseDiaryDetail(
    await diaryRequest(`/api/diaries/${diaryId}`, {}, signal),
  );
}

export async function deleteDiary(
  diaryId: number,
  signal?: AbortSignal,
): Promise<void> {
  await diaryRequest(
    `/api/diaries/${diaryId}`,
    { method: "DELETE" },
    signal,
  );
}

export async function regenerateDiaryBody(
  diaryId: number,
  signal?: AbortSignal,
): Promise<DiaryGenerationResult> {
  return parseDiaryGenerationResult(
    await diaryRequest(
      `/api/diaries/${diaryId}/regenerate`,
      { method: "POST" },
      signal,
    ),
  );
}

export async function updateDiaryBody(
  diaryId: number,
  body: string,
  signal?: AbortSignal,
): Promise<DiaryDetail> {
  return parseDiaryDetail(
    await diaryRequest(
      `/api/diaries/${diaryId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ body }),
      },
      signal,
    ),
  );
}

export async function requestDiaryGeneration(
  callRoomId: number,
  memoContent?: string | null,
  signal?: AbortSignal,
): Promise<DiaryGenerationResult> {
  return parseDiaryGenerationResult(
    await diaryRequest(
      `/api/call-rooms/${callRoomId}/diary-generation`,
      {
        method: "POST",
        body:
          memoContent == null
            ? undefined
            : JSON.stringify({ memoContent }),
      },
      signal,
    ),
  );
}

export async function saveDiaryMemo(
  diaryId: number,
  memoContent: string,
  signal?: AbortSignal,
): Promise<DiaryMemo> {
  return parseDiaryMemo(
    await diaryRequest(
      `/api/diaries/${diaryId}/memo`,
      {
        method: "PUT",
        body: JSON.stringify({ memoContent }),
      },
      signal,
    ),
  );
}

export async function deleteDiaryMemo(
  diaryId: number,
  signal?: AbortSignal,
): Promise<void> {
  await diaryRequest(
    `/api/diaries/${diaryId}/memo`,
    { method: "DELETE" },
    signal,
  );
}
