import { refreshAccessToken } from "./auth";
import { getAccessToken, setAccessToken } from "../auth/authStorage";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

export type CallRole = "PARENT" | "CHILD";

export type CallRoomSession = {
  callRoomId: number;
  childId: number;
  roomStatus: string;
  inviteToken: string;
  inviteUrl: string;
  livekitUrl: string;
  livekitToken: string;
  participantRole: CallRole;
  expiresAt: string;
};

export type CallInviteInfo = {
  callRoomId?: number;
  childId?: number;
  childName?: string;
  childProfileImage?: string | null;
  parentName?: string;
  roomStatus?: string;
  expiresAt?: string;
};

export type GuestCallSession = {
  callRoomId: number;
  guestSessionToken: string;
  livekitToken: string;
  livekitUrl: string;
  participantRole: CallRole;
  expiresAt: string;
};

export type DrawingSaveResult = {
  diaryId: number;
  callRoomId: number;
  childId: number;
  diaryDate: string;
  drawingUrl: string;
  confirmedAt: string;
};

export class CallRoomApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CallRoomApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function getApiError(body: unknown) {
  if (!isRecord(body) || !isRecord(body.error)) return {};

  return {
    code: typeof body.error.code === "string" ? body.error.code : undefined,
    message:
      typeof body.error.message === "string"
        ? body.error.message
        : undefined,
  };
}

function getCsrfToken() {
  if (typeof document === "undefined") return null;

  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith("XSRF-TOKEN="));

  return cookie
    ? decodeURIComponent(cookie.slice("XSRF-TOKEN=".length))
    : null;
}

function createHeaders(accessToken?: string, hasBody = false) {
  const headers = new Headers();
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  if (hasBody) headers.set("Content-Type", "application/json");

  const csrfToken = getCsrfToken();
  if (csrfToken) headers.set("X-XSRF-TOKEN", csrfToken);

  return headers;
}

async function requestData(
  path: string,
  init: RequestInit = {},
  options: { requiresAuth?: boolean } = {},
): Promise<unknown> {
  const requiresAuth = options.requiresAuth ?? false;
  let accessToken: string | undefined = requiresAuth
    ? getAccessToken() ?? undefined
    : undefined;

  if (requiresAuth && !accessToken) {
    throw new CallRoomApiError("로그인이 필요합니다.", 401, "UNAUTHORIZED");
  }

  const send = () =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: createHeaders(accessToken, init.body !== undefined),
    });

  let response = await send();

  if (requiresAuth && response.status === 401) {
    try {
      accessToken = await refreshAccessToken();
      setAccessToken(accessToken);
      response = await send();
    } catch {
      // Keep the original 401 response so the caller receives the API code.
    }
  }

  const body = await readBody(response);
  const apiError = getApiError(body);

  if (!response.ok) {
    throw new CallRoomApiError(
      apiError.message ?? "통화 정보를 불러오지 못했습니다.",
      response.status,
      apiError.code,
    );
  }

  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    throw new CallRoomApiError(
      "통화 API 응답 형식을 확인해 주세요.",
      response.status,
    );
  }

  return body.data;
}

function parseRole(value: unknown): CallRole {
  if (value === "PARENT" || value === "CHILD") return value;
  throw new CallRoomApiError("참여자 역할을 확인할 수 없습니다.", 200);
}

function parseCallRoomSession(value: unknown): CallRoomSession {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    typeof value.childId !== "number" ||
    typeof value.roomStatus !== "string" ||
    typeof value.inviteToken !== "string" ||
    typeof value.inviteUrl !== "string" ||
    typeof value.livekitUrl !== "string" ||
    typeof value.livekitToken !== "string" ||
    typeof value.expiresAt !== "string"
  ) {
    throw new CallRoomApiError("통화방 생성 응답 형식을 확인해 주세요.", 200);
  }

  return {
    callRoomId: value.callRoomId,
    childId: value.childId,
    roomStatus: value.roomStatus,
    inviteToken: value.inviteToken,
    inviteUrl: value.inviteUrl,
    livekitUrl: value.livekitUrl,
    livekitToken: value.livekitToken,
    participantRole: parseRole(value.participantRole),
    expiresAt: value.expiresAt,
  };
}

function parseInviteInfo(value: unknown): CallInviteInfo {
  if (!isRecord(value)) {
    throw new CallRoomApiError("초대 정보 응답 형식을 확인해 주세요.", 200);
  }

  return {
    callRoomId:
      typeof value.callRoomId === "number" ? value.callRoomId : undefined,
    childId: typeof value.childId === "number" ? value.childId : undefined,
    childName: typeof value.childName === "string" ? value.childName : undefined,
    childProfileImage:
      value.childProfileImage === null ||
      typeof value.childProfileImage === "string"
        ? value.childProfileImage
        : undefined,
    parentName: typeof value.parentName === "string" ? value.parentName : undefined,
    roomStatus: typeof value.roomStatus === "string" ? value.roomStatus : undefined,
    expiresAt: typeof value.expiresAt === "string" ? value.expiresAt : undefined,
  };
}

function parseGuestCallSession(value: unknown): GuestCallSession {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    typeof value.guestSessionToken !== "string" ||
    typeof value.livekitToken !== "string" ||
    typeof value.livekitUrl !== "string" ||
    typeof value.expiresAt !== "string"
  ) {
    throw new CallRoomApiError("통화 참여 응답 형식을 확인해 주세요.", 200);
  }

  return {
    callRoomId: value.callRoomId,
    guestSessionToken: value.guestSessionToken,
    livekitToken: value.livekitToken,
    livekitUrl: value.livekitUrl,
    participantRole: parseRole(value.participantRole),
    expiresAt: value.expiresAt,
  };
}

function parseDrawingUpload(value: unknown) {
  if (
    !isRecord(value) ||
    typeof value.uploadUrl !== "string" ||
    typeof value.objectKey !== "string" ||
    !isRecord(value.headers)
  ) {
    throw new CallRoomApiError(
      "그림 업로드 정보를 확인하지 못했습니다.",
      200,
    );
  }

  return {
    uploadUrl: value.uploadUrl,
    objectKey: value.objectKey,
    headers: Object.fromEntries(
      Object.entries(value.headers).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
  };
}

function parseDrawingSaveResult(value: unknown): DrawingSaveResult {
  if (
    !isRecord(value) ||
    typeof value.diaryId !== "number" ||
    typeof value.callRoomId !== "number" ||
    typeof value.childId !== "number" ||
    typeof value.diaryDate !== "string" ||
    typeof value.drawingUrl !== "string" ||
    typeof value.confirmedAt !== "string"
  ) {
    throw new CallRoomApiError(
      "저장된 그림일기 정보를 확인하지 못했습니다.",
      200,
    );
  }

  return {
    diaryId: value.diaryId,
    callRoomId: value.callRoomId,
    childId: value.childId,
    diaryDate: value.diaryDate,
    drawingUrl: value.drawingUrl,
    confirmedAt: value.confirmedAt,
  };
}

export const GUEST_SESSION_TOKEN_STORAGE_KEY = "callmebaby.guest-session-token";
export const PARENT_CALL_SESSION_STORAGE_KEY = "callmebaby.parent-call-session";
const ACTIVE_PARENT_CALL_STORAGE_KEY = "callmebaby.active-parent-call";

type ActiveParentCall = {
  callRoomId: number;
  childId: number;
};

function readActiveParentCall(): ActiveParentCall | null {
  const session = readParentCallSession()?.session;
  if (session) {
    return {
      callRoomId: session.callRoomId,
      childId: session.childId,
    };
  }

  try {
    const stored = localStorage.getItem(ACTIVE_PARENT_CALL_STORAGE_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored) as unknown;
    if (
      !isRecord(parsed) ||
      typeof parsed.callRoomId !== "number" ||
      typeof parsed.childId !== "number"
    ) {
      return null;
    }

    return {
      callRoomId: parsed.callRoomId,
      childId: parsed.childId,
    };
  } catch {
    return null;
  }
}

function clearParentCallSessionStorage() {
  sessionStorage.removeItem(PARENT_CALL_SESSION_STORAGE_KEY);
  try {
    localStorage.removeItem(ACTIVE_PARENT_CALL_STORAGE_KEY);
  } catch {
    // Session storage still covers the current tab when persistent storage is
    // unavailable (for example, due to a browser privacy setting).
  }
}

export async function createCallRoom(childId: number) {
  const data = await requestData(
    "/api/call-rooms",
    {
      method: "POST",
      body: JSON.stringify({ childId }),
    },
    { requiresAuth: true },
  );

  return parseCallRoomSession(data);
}

export async function replaceActiveCallRoom(childId: number) {
  const activeCall = readActiveParentCall();

  if (activeCall) {
    try {
      await endCallRoom(activeCall.callRoomId);
    } catch {
      // The previous room may already be expired or ended. Creating the new
      // room below is the source of truth for whether the child can join.
    } finally {
      clearParentCallSessionStorage();
    }
  }

  return createCallRoom(childId);
}

export async function endCallRoom(callRoomId: number) {
  await requestData(
    `/api/call-rooms/${callRoomId}/end`,
    { method: "POST" },
    { requiresAuth: true },
  );
}

export async function saveDrawingToDiary(
  callRoomId: number,
  drawing: Blob,
): Promise<DrawingSaveResult> {
  const contentType = "image/png";
  const upload = parseDrawingUpload(
    await requestData(
      `/api/call-rooms/${callRoomId}/drawing/upload-url`,
      {
        method: "POST",
        body: JSON.stringify({
          fileName: "drawing.png",
          contentType,
          contentLength: drawing.size,
        }),
      },
      { requiresAuth: true },
    ),
  );

  const uploadHeaders = new Headers(upload.headers);
  if (!uploadHeaders.has("Content-Type")) {
    uploadHeaders.set("Content-Type", contentType);
  }

  const uploadResponse = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: uploadHeaders,
    body: drawing,
  });
  if (!uploadResponse.ok) {
    throw new CallRoomApiError(
      "그림을 업로드하지 못했습니다. 다시 시도해 주세요.",
      uploadResponse.status,
      "DRAWING_UPLOAD_FAILED",
    );
  }

  return parseDrawingSaveResult(
    await requestData(
      `/api/call-rooms/${callRoomId}/drawing`,
      {
        method: "PUT",
        body: JSON.stringify({
          objectKey: upload.objectKey,
          contentType,
        }),
      },
      { requiresAuth: true },
    ),
  );
}

export async function verifyCallInvite(inviteToken: string) {
  const data = await requestData(
    `/api/call-invites/${encodeURIComponent(inviteToken)}`,
  );
  return parseInviteInfo(data);
}

export async function joinCallInvite(inviteToken: string) {
  const data = await requestData(
    `/api/call-invites/${encodeURIComponent(inviteToken)}/join`,
    { method: "POST" },
  );
  const session = parseGuestCallSession(data);

  sessionStorage.setItem(
    GUEST_SESSION_TOKEN_STORAGE_KEY,
    session.guestSessionToken,
  );

  return session;
}

export function saveParentCallSession(value: {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
}) {
  sessionStorage.setItem(PARENT_CALL_SESSION_STORAGE_KEY, JSON.stringify(value));
  try {
    localStorage.setItem(
      ACTIVE_PARENT_CALL_STORAGE_KEY,
      JSON.stringify({
        callRoomId: value.session.callRoomId,
        childId: value.session.childId,
      } satisfies ActiveParentCall),
    );
  } catch {
    // Do not block a successfully created call when persistent storage is
    // unavailable. The session-scoped call data remains usable.
  }
}

export function readParentCallSession() {
  try {
    const stored = sessionStorage.getItem(PARENT_CALL_SESSION_STORAGE_KEY);
    return stored
      ? (JSON.parse(stored) as {
          session: CallRoomSession;
          childName: string;
          childProfileImage: string | null;
        })
      : null;
  } catch {
    return null;
  }
}

export function clearCallSessionStorage() {
  clearParentCallSessionStorage();
  sessionStorage.removeItem(GUEST_SESSION_TOKEN_STORAGE_KEY);
}
