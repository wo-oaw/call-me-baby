import { ApiClientError, requestApiData } from "./apiClient";

export type CallRole = "PARENT" | "CHILD";

export type CallTiming = {
  startedAt: string | null;
  endedAt: string | null;
  elapsedSeconds: number;
  serverNow: string;
};

export type CallRoomSession = CallTiming & {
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

export type ParentCallSessionSnapshot = {
  callRoomId: number;
  childId: number;
  roomStatus: string;
  inviteToken: string;
  inviteUrl: string;
  participantRole: "PARENT";
};

export type ParentCallData = {
  session: ParentCallSessionSnapshot;
  childName: string;
  childProfileImage: string | null;
};

export type ParentCallConnectionData = {
  session: CallRoomSession;
  childName: string;
  childProfileImage: string | null;
};

type ParentCallDataInput = ParentCallConnectionData;

export type CallRoomLiveKitToken = CallTiming & {
  callRoomId: number;
  livekitToken: string;
  livekitUrl: string;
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

export type GuestCallSession = CallTiming & {
  callRoomId: number;
  guestSessionToken: string;
  livekitToken: string;
  livekitUrl: string;
  participantRole: CallRole;
  expiresAt: string;
};

export type GuestCallSessionSnapshot = {
  version: 1;
  inviteToken: string;
  callRoomId: number;
  childId: number;
  role: "CHILD";
  guestSessionToken: string;
  guestSessionExpiresAt: string;
  inviteExpiresAt: string | null;
  savedAt: string;
  childName: string;
  childProfileImage: string | null;
  parentName: string | null;
};

export type DrawingSaveResult = {
  diaryId: number;
  callRoomId: number;
  childId: number;
  diaryDate: string;
  drawingUrl: string;
  confirmedAt: string;
};

export type CanvasSnapshotObject = Record<string, unknown>;

export type CanvasSnapshotRequest = {
  version: number;
  width: number;
  height: number;
  objects: CanvasSnapshotObject[];
};

export type CanvasSnapshot = CanvasSnapshotRequest & {
  callRoomId: number;
  savedAt: string;
};

export type CanvasSnapshotSaveResult = {
  callRoomId: number;
  version: number;
  savedAt: string;
};

// 통화 후 관심사 분석 상태
export type PostCallInterestAnalysisStatus =
  | "PENDING"
  | "RUNNING"
  | "SUCCEEDED"
  | "FAILED";

// 통화 후 관심사 분석 후보
export type PostCallInterestAnalysisCandidate = {
  interestId: number;
  name: string;
  category: string;
  confidence: number | null;
  decision: "APPROVED" | "REJECTED" | null;
};

// 통화 후 관심사 분석 결과
export type PostCallInterestAnalysis = {
  callRoomId: number;
  childId: number;
  status: PostCallInterestAnalysisStatus;
  errorCode: string | null;
  dismissed: boolean;
  reviewed: boolean;
  candidates: PostCallInterestAnalysisCandidate[];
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

async function requestData(
  path: string,
  init: RequestInit = {},
  options: {
    requiresAuth?: boolean;
    onResponse?: (response: Response) => void;
  } = {},
): Promise<unknown> {
  try {
    const data = await requestApiData(path, init, {
      requiresAuth: options.requiresAuth ?? false,
      onResponse: options.onResponse,
    });
    if (!isRecord(data)) {
      throw new CallRoomApiError(
        "통화 API 응답 형식을 확인해 주세요.",
        200,
      );
    }
    return data;
  } catch (error) {
    if (error instanceof CallRoomApiError) throw error;
    if (error instanceof ApiClientError) {
      throw new CallRoomApiError(error.message, error.status, error.code);
    }
    throw error;
  }
}

function parseRole(value: unknown): CallRole {
  if (value === "PARENT" || value === "CHILD") return value;
  throw new CallRoomApiError("참여자 역할을 확인할 수 없습니다.", 200);
}

function parseCallTiming(value: unknown): CallTiming {
  if (!isRecord(value)) {
    throw new CallRoomApiError(
      "통화 시간 응답 형식을 확인할 수 없습니다.",
      200,
      "INVALID_CALL_TIMING_RESPONSE",
    );
  }
  const startedAt = value.startedAt;
  const endedAt = value.endedAt;
  const serverNow = value.serverNow;
  const elapsedSeconds = value.elapsedSeconds;
  if (
    (startedAt !== null &&
      (typeof startedAt !== "string" || !Number.isFinite(Date.parse(startedAt)))) ||
    (endedAt !== null &&
      (typeof endedAt !== "string" || !Number.isFinite(Date.parse(endedAt)))) ||
    typeof serverNow !== "string" ||
    !Number.isFinite(Date.parse(serverNow)) ||
    typeof elapsedSeconds !== "number" ||
    !Number.isInteger(elapsedSeconds) ||
    elapsedSeconds < 0
  ) {
    throw new CallRoomApiError(
      "통화 시간 응답 형식을 확인할 수 없습니다.",
      200,
      "INVALID_CALL_TIMING_RESPONSE",
    );
  }

  return { startedAt, endedAt, elapsedSeconds, serverNow };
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
    ...parseCallTiming(value),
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

function parseCallRoomLiveKitToken(value: unknown): CallRoomLiveKitToken {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    typeof value.livekitToken !== "string" ||
    typeof value.livekitUrl !== "string" ||
    typeof value.expiresAt !== "string"
  ) {
    throw new CallRoomApiError(
      "LiveKit 연결 정보를 확인하지 못했습니다.",
      200,
    );
  }

  return {
    ...parseCallTiming(value),
    callRoomId: value.callRoomId,
    livekitToken: value.livekitToken,
    livekitUrl: value.livekitUrl,
    participantRole: parseRole(value.participantRole),
    expiresAt: value.expiresAt,
  };
}

function parseInviteInfo(value: unknown): CallInviteInfo {
  if (!isRecord(value) || !isRecord(value.child)) {
    throw new CallRoomApiError("초대 정보 응답 형식을 확인해 주세요.", 200);
  }

  return {
    callRoomId:
      typeof value.callRoomId === "number" ? value.callRoomId : undefined,
    childId:
      typeof value.child.id === "number" ? value.child.id : undefined,
    childName:
      typeof value.child.name === "string" ? value.child.name : undefined,
    childProfileImage:
      value.child.profileImageUrl === null ||
      typeof value.child.profileImageUrl === "string"
        ? value.child.profileImageUrl
        : undefined,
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
    ...parseCallTiming(value),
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

function parseCanvasSnapshotRequest(value: unknown): CanvasSnapshotRequest {
  if (
    !isRecord(value) ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version <= 0 ||
    typeof value.width !== "number" ||
    !Number.isInteger(value.width) ||
    value.width <= 0 ||
    typeof value.height !== "number" ||
    !Number.isInteger(value.height) ||
    value.height <= 0 ||
    !Array.isArray(value.objects) ||
    !value.objects.every(isRecord)
  ) {
    throw new CallRoomApiError(
      "캔버스 임시 저장 응답 형식을 확인하지 못했습니다.",
      200,
      "INVALID_CANVAS_SNAPSHOT_RESPONSE",
    );
  }

  return {
    version: value.version,
    width: value.width,
    height: value.height,
    objects: value.objects,
  };
}

function parseCanvasSnapshot(value: unknown): CanvasSnapshot {
  const snapshot = parseCanvasSnapshotRequest(value);
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    !Number.isInteger(value.callRoomId) ||
    value.callRoomId <= 0 ||
    typeof value.savedAt !== "string" ||
    !Number.isFinite(Date.parse(value.savedAt))
  ) {
    throw new CallRoomApiError(
      "캔버스 임시 저장 응답 형식을 확인하지 못했습니다.",
      200,
      "INVALID_CANVAS_SNAPSHOT_RESPONSE",
    );
  }

  return {
    ...snapshot,
    callRoomId: value.callRoomId,
    savedAt: value.savedAt,
  };
}

function parseCanvasSnapshotSaveResult(
  value: unknown,
): CanvasSnapshotSaveResult {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    !Number.isInteger(value.callRoomId) ||
    value.callRoomId <= 0 ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version <= 0 ||
    typeof value.savedAt !== "string" ||
    !Number.isFinite(Date.parse(value.savedAt))
  ) {
    throw new CallRoomApiError(
      "캔버스 임시 저장 결과를 확인하지 못했습니다.",
      200,
      "INVALID_CANVAS_SNAPSHOT_RESPONSE",
    );
  }

  return {
    callRoomId: value.callRoomId,
    version: value.version,
    savedAt: value.savedAt,
  };
}

// 관심사 분석 상태 검증
function parseInterestAnalysisStatus(value: unknown): PostCallInterestAnalysisStatus {
  if (
    value === "PENDING" ||
    value === "RUNNING" ||
    value === "SUCCEEDED" ||
    value === "FAILED"
  ) {
    return value;
  }
  throw new CallRoomApiError("관심사 분석 상태를 확인할 수 없어요.", 200);
}

// 관심사 분석 결과 검증
function parsePostCallInterestAnalysis(value: unknown): PostCallInterestAnalysis {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    typeof value.childId !== "number" ||
    typeof value.dismissed !== "boolean" ||
    typeof value.reviewed !== "boolean" ||
    !Array.isArray(value.candidates)
  ) {
    throw new CallRoomApiError("관심사 분석 응답 형식을 확인해 주세요.", 200);
  }

  const candidates = value.candidates.map((candidate) => {
    if (
      !isRecord(candidate) ||
      typeof candidate.interestId !== "number" ||
      typeof candidate.name !== "string" ||
      typeof candidate.category !== "string" ||
      (candidate.confidence !== null && typeof candidate.confidence !== "number") ||
      (candidate.decision !== null &&
        candidate.decision !== "APPROVED" &&
        candidate.decision !== "REJECTED")
    ) {
      throw new CallRoomApiError("관심사 후보 응답 형식을 확인해 주세요.", 200);
    }
    return {
      interestId: candidate.interestId,
      name: candidate.name,
      category: candidate.category,
      confidence: candidate.confidence,
      decision: candidate.decision,
    } satisfies PostCallInterestAnalysisCandidate;
  });

  return {
    callRoomId: value.callRoomId,
    childId: value.childId,
    status: parseInterestAnalysisStatus(value.status),
    errorCode: typeof value.errorCode === "string" ? value.errorCode : null,
    dismissed: value.dismissed,
    reviewed: value.reviewed,
    candidates,
  };
}

export const GUEST_SESSION_TOKEN_STORAGE_KEY = "callmebaby.guest-session-token";
export const GUEST_CALL_SESSION_STORAGE_KEY = "callmebaby.guest-call-session";
export const PARENT_CALL_SESSION_STORAGE_KEY = "callmebaby.parent-call-session";
const ACTIVE_PARENT_CALL_STORAGE_KEY = "callmebaby.active-parent-call";
const PARENT_CALL_SESSION_VERSION = 1;
const GUEST_CALL_SESSION_VERSION = 1;

// Keep the freshly-created session available for the next client-side route
// even when browser privacy settings block sessionStorage. This fallback is
// intentionally memory-only so LiveKit credentials never enter browser
// history and disappear on a full page reload.
let volatileParentCallSession: ParentCallData | null = null;
let volatileParentCallConnection: ParentCallConnectionData | null = null;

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
  volatileParentCallSession = null;
  volatileParentCallConnection = null;
  try {
    sessionStorage.removeItem(PARENT_CALL_SESSION_STORAGE_KEY);
  } catch {
    // The in-memory session has still been cleared.
  }
  try {
    localStorage.removeItem(ACTIVE_PARENT_CALL_STORAGE_KEY);
  } catch {
    // Session storage still covers the current tab when persistent storage is
    // unavailable (for example, due to a browser privacy setting).
  }
}

export async function createCallRoom(childId: number) {
  console.info("[CallFlow] create room request started");

  let responseStatus: number | undefined;
  const data = await requestData(
    "/api/call-rooms",
    {
      method: "POST",
      body: JSON.stringify({ childId }),
    },
    {
      requiresAuth: true,
      onResponse: (response) => {
        responseStatus = response.status;
      },
    },
  );

  const livekitToken = isRecord(data) ? data.livekitToken : undefined;
  console.info("[CallFlow] create room response received", {
    status: responseStatus,
    callRoomId: isRecord(data) ? data.callRoomId : undefined,
    livekitUrl: isRecord(data) ? data.livekitUrl : undefined,
    participantRole: isRecord(data) ? data.participantRole : undefined,
    hasToken: typeof livekitToken === "string" && livekitToken.length > 0,
    tokenLength:
      typeof livekitToken === "string" ? livekitToken.length : undefined,
  });

  return parseCallRoomSession(data);
}

export async function reconnectCallRoom(childId: number) {
  return parseCallRoomSession(
    await requestData(
      "/api/call-rooms/reconnect",
      {
        method: "POST",
        body: JSON.stringify({ childId }),
      },
      { requiresAuth: true },
    ),
  );
}

export async function getCallRoomTiming(callRoomId: number): Promise<CallTiming> {
  const data = await requestData(
    `/api/call-rooms/${callRoomId}`,
    {},
    { requiresAuth: true },
  );
  return parseCallTiming(data);
}

const parentLiveKitTokenRequests = new Map<
  number,
  Promise<CallRoomLiveKitToken>
>();

export function reissueParentLiveKitToken(callRoomId: number) {
  const pendingRequest = parentLiveKitTokenRequests.get(callRoomId);
  if (pendingRequest) return pendingRequest;

  const request = requestData(
    `/api/call-rooms/${callRoomId}/livekit-token`,
    { method: "POST" },
    { requiresAuth: true },
  )
    .then(parseCallRoomLiveKitToken)
    .then((connection) => {
      if (
        connection.callRoomId !== callRoomId ||
        connection.participantRole !== "PARENT"
      ) {
        throw new CallRoomApiError(
          "부모 통화 연결 정보가 일치하지 않습니다.",
          200,
          "INVALID_LIVEKIT_TOKEN_RESPONSE",
        );
      }
      return connection;
    });

  parentLiveKitTokenRequests.set(callRoomId, request);
  const clearPendingRequest = () => {
    if (parentLiveKitTokenRequests.get(callRoomId) === request) {
      parentLiveKitTokenRequests.delete(callRoomId);
    }
  };
  void request.then(clearPendingRequest, clearPendingRequest);
  return request;
}

const guestLiveKitTokenRequests = new Map<
  string,
  Promise<CallRoomLiveKitToken>
>();

export function reissueGuestLiveKitToken(guestSessionToken: string) {
  const normalizedToken = guestSessionToken.trim();
  if (!normalizedToken) {
    return Promise.reject(
      new CallRoomApiError(
        "아이 게스트 세션을 확인하지 못했습니다.",
        401,
        "INVALID_GUEST_SESSION",
      ),
    );
  }

  const pendingRequest = guestLiveKitTokenRequests.get(normalizedToken);
  if (pendingRequest) return pendingRequest;

  const request = requestData(
    "/api/call-invites/guest-session/livekit-token",
    {
      method: "POST",
      headers: { "X-Guest-Session-Token": normalizedToken },
    },
    { requiresAuth: false },
  )
    .then(parseCallRoomLiveKitToken)
    .then((connection) => {
      if (connection.participantRole !== "CHILD") {
        throw new CallRoomApiError(
          "아이 통화 연결 정보가 일치하지 않습니다.",
          200,
          "INVALID_GUEST_SESSION_RESPONSE",
        );
      }
      return connection;
    });

  guestLiveKitTokenRequests.set(normalizedToken, request);
  const clearPendingRequest = () => {
    if (guestLiveKitTokenRequests.get(normalizedToken) === request) {
      guestLiveKitTokenRequests.delete(normalizedToken);
    }
  };
  void request.then(clearPendingRequest, clearPendingRequest);
  return request;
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
  const data = await requestData(
    `/api/call-rooms/${callRoomId}/end`,
    { method: "POST" },
    { requiresAuth: true },
  );
  return parseCallTiming(data);
}

// 관심사 분석 상태 조회
export async function getPostCallInterestAnalysis(
  callRoomId: number,
): Promise<PostCallInterestAnalysis> {
  return parsePostCallInterestAnalysis(
    await requestData(
      `/api/call-rooms/${callRoomId}/interest-analysis`,
      {},
      { requiresAuth: true },
    ),
  );
}

// 관심사 분석 후보 일괄 결정
export async function decidePostCallInterestAnalysis(
  callRoomId: number,
  selectedInterestIds: number[],
): Promise<PostCallInterestAnalysis> {
  return parsePostCallInterestAnalysis(
    await requestData(
      `/api/call-rooms/${callRoomId}/interest-analysis/decision`,
      {
        method: "PUT",
        body: JSON.stringify({ selectedInterestIds }),
      },
      { requiresAuth: true },
    ),
  );
}

// 관심사 분석 화면 종료
export async function dismissPostCallInterestAnalysis(
  callRoomId: number,
  keepalive = false,
): Promise<PostCallInterestAnalysis> {
  return parsePostCallInterestAnalysis(
    await requestData(
      `/api/call-rooms/${callRoomId}/interest-analysis/dismiss`,
      { method: "POST", keepalive },
      { requiresAuth: true },
    ),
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

export async function getCanvasSnapshot(
  callRoomId: number,
): Promise<CanvasSnapshot | null> {
  const data = await requestApiData(
    `/api/call-rooms/${callRoomId}/canvas-snapshot`,
    {},
    { requiresAuth: true },
  );
  if (data === null) return null;

  const snapshot = parseCanvasSnapshot(data);
  if (snapshot.callRoomId !== callRoomId) {
    throw new CallRoomApiError(
      "다른 통화방의 캔버스 임시 저장 정보가 반환되었습니다.",
      200,
      "INVALID_CANVAS_SNAPSHOT_RESPONSE",
    );
  }
  return snapshot;
}

export async function saveCanvasSnapshot(
  callRoomId: number,
  snapshot: CanvasSnapshotRequest,
): Promise<CanvasSnapshotSaveResult> {
  const result = parseCanvasSnapshotSaveResult(
    await requestData(
      `/api/call-rooms/${callRoomId}/canvas-snapshot`,
      {
        method: "PUT",
        body: JSON.stringify({
          version: snapshot.version,
          width: snapshot.width,
          height: snapshot.height,
          objects: snapshot.objects,
        }),
      },
      { requiresAuth: true },
    ),
  );
  if (result.callRoomId !== callRoomId || result.version !== snapshot.version) {
    throw new CallRoomApiError(
      "캔버스 임시 저장 결과가 요청과 일치하지 않습니다.",
      200,
      "INVALID_CANVAS_SNAPSHOT_RESPONSE",
    );
  }
  return result;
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
  return parseGuestCallSession(data);
}

export function saveGuestCallSession(
  inviteToken: string,
  invite: CallInviteInfo,
  session: GuestCallSession,
  savedAt = new Date().toISOString(),
) {
  if (
    !inviteToken.trim() ||
    !Number.isInteger(invite.callRoomId) ||
    (invite.callRoomId ?? 0) <= 0 ||
    !Number.isInteger(invite.childId) ||
    (invite.childId ?? 0) <= 0 ||
    session.callRoomId !== invite.callRoomId ||
    session.participantRole !== "CHILD" ||
    !session.guestSessionToken.trim() ||
    !Number.isFinite(Date.parse(session.expiresAt)) ||
    !Number.isFinite(Date.parse(savedAt))
  ) {
    throw new CallRoomApiError(
      "아이 통화 세션 정보가 일치하지 않습니다.",
      200,
      "INVALID_GUEST_CALL_SESSION",
    );
  }

  const snapshot: GuestCallSessionSnapshot = {
    version: GUEST_CALL_SESSION_VERSION,
    inviteToken: inviteToken.trim(),
    callRoomId: session.callRoomId,
    childId: invite.childId!,
    role: "CHILD",
    guestSessionToken: session.guestSessionToken,
    guestSessionExpiresAt: session.expiresAt,
    inviteExpiresAt: invite.expiresAt ?? null,
    savedAt,
    childName: invite.childName ?? "아이",
    childProfileImage: invite.childProfileImage ?? null,
    parentName: invite.parentName ?? null,
  };

  sessionStorage.setItem(
    GUEST_CALL_SESSION_STORAGE_KEY,
    JSON.stringify(snapshot),
  );
  sessionStorage.removeItem(GUEST_SESSION_TOKEN_STORAGE_KEY);
  return snapshot;
}

function parseGuestCallSessionSnapshot(
  value: unknown,
): GuestCallSessionSnapshot {
  if (
    !isRecord(value) ||
    value.version !== GUEST_CALL_SESSION_VERSION ||
    typeof value.inviteToken !== "string" ||
    !value.inviteToken.trim() ||
    typeof value.callRoomId !== "number" ||
    !Number.isInteger(value.callRoomId) ||
    value.callRoomId <= 0 ||
    typeof value.childId !== "number" ||
    !Number.isInteger(value.childId) ||
    value.childId <= 0 ||
    value.role !== "CHILD" ||
    typeof value.guestSessionToken !== "string" ||
    !value.guestSessionToken.trim() ||
    typeof value.guestSessionExpiresAt !== "string" ||
    !Number.isFinite(Date.parse(value.guestSessionExpiresAt)) ||
    (value.inviteExpiresAt !== null &&
      (typeof value.inviteExpiresAt !== "string" ||
        !Number.isFinite(Date.parse(value.inviteExpiresAt)))) ||
    typeof value.savedAt !== "string" ||
    !Number.isFinite(Date.parse(value.savedAt)) ||
    typeof value.childName !== "string" ||
    (value.childProfileImage !== null &&
      typeof value.childProfileImage !== "string") ||
    (value.parentName !== null && typeof value.parentName !== "string")
  ) {
    throw new CallRoomApiError(
      "저장된 아이 통화 세션을 확인하지 못했습니다.",
      200,
      "INVALID_GUEST_CALL_SESSION",
    );
  }

  return {
    version: 1,
    inviteToken: value.inviteToken,
    callRoomId: value.callRoomId,
    childId: value.childId,
    role: "CHILD",
    guestSessionToken: value.guestSessionToken,
    guestSessionExpiresAt: value.guestSessionExpiresAt,
    inviteExpiresAt: value.inviteExpiresAt,
    savedAt: value.savedAt,
    childName: value.childName,
    childProfileImage: value.childProfileImage,
    parentName: value.parentName,
  };
}

export function readGuestCallSession() {
  try {
    const stored = sessionStorage.getItem(GUEST_CALL_SESSION_STORAGE_KEY);
    if (!stored) {
      sessionStorage.removeItem(GUEST_SESSION_TOKEN_STORAGE_KEY);
      return null;
    }
    return parseGuestCallSessionSnapshot(JSON.parse(stored) as unknown);
  } catch {
    clearGuestCallSessionStorage();
    return null;
  }
}

export function isGuestCallSessionCompatible(
  snapshot: GuestCallSessionSnapshot,
  access: {
    inviteToken: string;
    callRoomId?: number;
    childId?: number;
  },
) {
  return (
    snapshot.role === "CHILD" &&
    snapshot.inviteToken === access.inviteToken &&
    (access.callRoomId === undefined ||
      snapshot.callRoomId === access.callRoomId) &&
    (access.childId === undefined || snapshot.childId === access.childId)
  );
}

export function readGuestCallSessionForAccess(access: {
  inviteToken: string;
  callRoomId?: number;
  childId?: number;
}) {
  const snapshot = readGuestCallSession();
  if (!snapshot) return null;
  if (isGuestCallSessionCompatible(snapshot, access)) return snapshot;

  clearGuestCallSessionStorage();
  return null;
}

export function guestCallInviteInfo(
  snapshot: GuestCallSessionSnapshot,
): CallInviteInfo {
  return {
    callRoomId: snapshot.callRoomId,
    childId: snapshot.childId,
    childName: snapshot.childName,
    childProfileImage: snapshot.childProfileImage,
    parentName: snapshot.parentName ?? undefined,
    roomStatus: "ACTIVE",
    expiresAt: snapshot.inviteExpiresAt ?? undefined,
  };
}

export async function restoreGuestCallSession(
  snapshot: GuestCallSessionSnapshot,
): Promise<GuestCallSession> {
  const connection = await reissueGuestLiveKitToken(
    snapshot.guestSessionToken,
  );
  if (
    connection.callRoomId !== snapshot.callRoomId ||
    connection.participantRole !== "CHILD"
  ) {
    throw new CallRoomApiError(
      "저장된 아이 통화방과 재연결 정보가 일치하지 않습니다.",
      200,
      "INVALID_GUEST_SESSION_RESPONSE",
    );
  }

  return {
    ...parseCallTiming(connection),
    callRoomId: connection.callRoomId,
    guestSessionToken: snapshot.guestSessionToken,
    livekitToken: connection.livekitToken,
    livekitUrl: connection.livekitUrl,
    participantRole: "CHILD",
    expiresAt: connection.expiresAt,
  };
}

export function saveParentCallSession(value: ParentCallDataInput) {
  if (value.session.participantRole !== "PARENT") {
    throw new CallRoomApiError(
      "부모 통화 세션만 저장할 수 있습니다.",
      200,
      "INVALID_PARENT_CALL_SESSION",
    );
  }
  const snapshot: ParentCallData & { version: number } = {
    version: PARENT_CALL_SESSION_VERSION,
    session: {
      callRoomId: value.session.callRoomId,
      childId: value.session.childId,
      roomStatus: value.session.roomStatus,
      inviteToken: value.session.inviteToken,
      inviteUrl: value.session.inviteUrl,
      participantRole: "PARENT",
    },
    childName: value.childName,
    childProfileImage: value.childProfileImage,
  };
  volatileParentCallConnection = {
    session: { ...value.session },
    childName: value.childName,
    childProfileImage: value.childProfileImage,
  };
  volatileParentCallSession = snapshot;
  try {
    sessionStorage.setItem(
      PARENT_CALL_SESSION_STORAGE_KEY,
      JSON.stringify(snapshot),
    );
    console.info("[CallFlow] room data saved", {
      storageKey: PARENT_CALL_SESSION_STORAGE_KEY,
      callRoomId: value.session.callRoomId,
      storage: "sessionStorage",
    });
  } catch {
    // Client-side navigation can continue with the memory-only fallback.
    console.info("[CallFlow] room data saved", {
      storageKey: PARENT_CALL_SESSION_STORAGE_KEY,
      callRoomId: value.session.callRoomId,
      storage: "memory",
    });
  }
  try {
    localStorage.setItem(
      ACTIVE_PARENT_CALL_STORAGE_KEY,
      JSON.stringify({
        callRoomId: snapshot.session.callRoomId,
        childId: snapshot.session.childId,
      } satisfies ActiveParentCall),
    );
  } catch {
    // Do not block a successfully created call when persistent storage is
    // unavailable. The session-scoped call data remains usable.
  }
}

export function readFreshParentCallConnection() {
  return volatileParentCallConnection;
}

function parseParentCallSessionSnapshot(value: unknown): ParentCallSessionSnapshot {
  if (
    !isRecord(value) ||
    typeof value.callRoomId !== "number" ||
    !Number.isInteger(value.callRoomId) ||
    value.callRoomId <= 0 ||
    typeof value.childId !== "number" ||
    !Number.isInteger(value.childId) ||
    value.childId <= 0 ||
    typeof value.roomStatus !== "string" ||
    typeof value.inviteToken !== "string" ||
    typeof value.inviteUrl !== "string" ||
    value.participantRole !== "PARENT"
  ) {
    throw new CallRoomApiError(
      "저장된 부모 통화 세션을 확인하지 못했습니다.",
      200,
      "INVALID_PARENT_CALL_SESSION",
    );
  }

  return {
    callRoomId: value.callRoomId,
    childId: value.childId,
    roomStatus: value.roomStatus,
    inviteToken: value.inviteToken,
    inviteUrl: value.inviteUrl,
    participantRole: "PARENT",
  };
}

export function readParentCallSession() {
  try {
    const stored = sessionStorage.getItem(PARENT_CALL_SESSION_STORAGE_KEY);
    if (!stored) return volatileParentCallSession;

    const parsed = JSON.parse(stored) as unknown;
    if (
      !isRecord(parsed) ||
      !isRecord(parsed.session) ||
      typeof parsed.childName !== "string" ||
      (parsed.childProfileImage !== null &&
        typeof parsed.childProfileImage !== "string")
    ) {
      return volatileParentCallSession;
    }

    const session: ParentCallData = {
      // Older snapshots contained LiveKit credentials. Parsing only the
      // non-secret metadata migrates them without ever reusing the old token.
      session: parseParentCallSessionSnapshot(parsed.session),
      childName: parsed.childName,
      childProfileImage: parsed.childProfileImage,
    };
    volatileParentCallSession = session;
    return session;
  } catch {
    return volatileParentCallSession;
  }
}

export function discardParentCallSession(callRoomId?: number) {
  const storedSession = readParentCallSession();
  if (
    callRoomId !== undefined &&
    storedSession &&
    storedSession.session.callRoomId !== callRoomId
  ) {
    return;
  }

  // Keep ACTIVE_PARENT_CALL_STORAGE_KEY so replaceActiveCallRoom() can still
  // end the abandoned backend room before creating the next one.
  volatileParentCallSession = null;
  volatileParentCallConnection = null;
  try {
    sessionStorage.removeItem(PARENT_CALL_SESSION_STORAGE_KEY);
  } catch {
    // The in-memory session has still been cleared.
  }
}

export function clearCallSessionStorage() {
  clearParentCallSessionStorage();
  clearGuestCallSessionStorage();
}

export function clearGuestCallSessionStorage() {
  try {
    sessionStorage.removeItem(GUEST_CALL_SESSION_STORAGE_KEY);
    sessionStorage.removeItem(GUEST_SESSION_TOKEN_STORAGE_KEY);
  } catch {
    // The guest session is already unavailable to the current page.
  }
}
