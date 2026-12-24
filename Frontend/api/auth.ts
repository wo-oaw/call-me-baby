import type { AuthProvider, CurrentUser } from "../auth/types";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

type ApiErrorBody = {
  code?: string;
  message?: string;
};

let refreshRequest: Promise<string> | null = null;
let csrfRequest: Promise<void> | null = null;

export class AuthApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function getApiError(body: unknown): ApiErrorBody {
  if (!isRecord(body) || !isRecord(body.error)) {
    return {};
  }

  return {
    code: typeof body.error.code === "string" ? body.error.code : undefined,
    message:
      typeof body.error.message === "string" ? body.error.message : undefined,
  };
}

function getSuccessData(
  response: Response,
  body: unknown,
  fallbackMessage: string,
) {
  const apiError = getApiError(body);
  const isSuccess = isRecord(body) && body.success === true;

  if (!response.ok || !isSuccess || !isRecord(body.data)) {
    throw new AuthApiError(
      apiError.message ?? fallbackMessage,
      response.status,
      apiError.code,
    );
  }

  return body.data;
}

function optionalString(
  value: unknown,
): string | null | undefined {
  if (value === null) {
    return null;
  }

  return typeof value === "string" ? value : undefined;
}

function optionalProvider(value: unknown): AuthProvider | null | undefined {
  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const normalizedProvider = value.toUpperCase();

  if (
    normalizedProvider === "KAKAO" ||
    normalizedProvider === "NAVER" ||
    normalizedProvider === "GOOGLE"
  ) {
    return normalizedProvider;
  }

  return undefined;
}

function getCsrfToken() {
  if (typeof document === "undefined") {
    return null;
  }

  const csrfCookie = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith("XSRF-TOKEN="));

  if (!csrfCookie) {
    return null;
  }

  return decodeURIComponent(csrfCookie.slice("XSRF-TOKEN=".length));
}

function createMutationHeaders(accessToken?: string) {
  const headers = new Headers();
  const csrfToken = getCsrfToken();

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  if (csrfToken) {
    headers.set("X-XSRF-TOKEN", csrfToken);
  }

  return headers;
}

export function ensureCsrfToken() {
  if (getCsrfToken()) {
    return Promise.resolve();
  }

  if (!csrfRequest) {
    csrfRequest = fetch(`${API_BASE_URL}/api/auth/csrf`, {
      credentials: "include",
    })
      .then(async (response) => {
        const body = await readResponseBody(response);
        getSuccessData(response, body, "CSRF 토큰을 발급받지 못했습니다.");

        if (!getCsrfToken()) {
          throw new AuthApiError(
            "CSRF 쿠키를 발급받지 못했습니다.",
            response.status,
          );
        }
      })
      .finally(() => {
        csrfRequest = null;
      });
  }

  return csrfRequest;
}

export function getKakaoAuthorizeUrl() {
  return `${API_BASE_URL}/api/auth/oauth/kakao/authorize`;
}

export async function exchangeOAuthLoginCode(loginCode: string) {
  const response = await fetch(`${API_BASE_URL}/api/auth/oauth/exchange`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      loginCode,
      termsAgreed: true,
    }),
  });
  const body = await readResponseBody(response);
  const data = getSuccessData(response, body, "로그인에 실패했습니다.");

  if (typeof data.accessToken !== "string" || !data.accessToken) {
    throw new AuthApiError(
      "Access Token을 전달받지 못했습니다.",
      response.status,
    );
  }

  return {
    accessToken: data.accessToken,
    parentId: typeof data.parentId === "number" ? data.parentId : null,
    isNewAccount: data.isNewAccount === true,
  };
}

export async function requestCurrentUser(
  accessToken: string,
): Promise<CurrentUser> {
  const response = await fetch(`${API_BASE_URL}/api/parents/me`, {
    credentials: "include",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const body = await readResponseBody(response);
  const data = getSuccessData(
    response,
    body,
    "로그인 사용자 정보를 불러오지 못했습니다.",
  );
  const provider = optionalProvider(data.provider);

  if (
    typeof data.id !== "number" ||
    typeof data.name !== "string" ||
    typeof data.accountStatus !== "boolean" ||
    provider === undefined
  ) {
    throw new AuthApiError(
      "사용자 정보 응답 형식을 확인해 주세요.",
      response.status,
    );
  }

  return {
    id: data.id,
    name: data.name,
    accountStatus: data.accountStatus,
    nickname: optionalString(data.nickname),
    email: optionalString(data.email),
    provider,
  };
}

async function requestRefreshedAccessToken() {
  await ensureCsrfToken();

  const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: createMutationHeaders(),
  });
  const body = await readResponseBody(response);
  const data = getSuccessData(
    response,
    body,
    "로그인 세션을 갱신하지 못했습니다.",
  );

  if (typeof data.accessToken !== "string" || !data.accessToken) {
    throw new AuthApiError(
      "갱신된 Access Token을 전달받지 못했습니다.",
      response.status,
    );
  }

  return data.accessToken;
}

export function refreshAccessToken() {
  if (!refreshRequest) {
    refreshRequest = requestRefreshedAccessToken().finally(() => {
      refreshRequest = null;
    });
  }

  return refreshRequest;
}

export async function requestLogout(accessToken?: string) {
  await ensureCsrfToken();

  const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: createMutationHeaders(accessToken),
  });

  if (response.ok) {
    return;
  }

  const body = await readResponseBody(response);
  const apiError = getApiError(body);

  throw new AuthApiError(
    apiError.message ?? "로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    response.status,
    apiError.code,
  );
}
