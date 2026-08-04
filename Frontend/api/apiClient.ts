import {
  expireAuthSession,
  getAccessToken,
  setAccessToken,
} from "../auth/authStorage";
import { ensureCsrfToken, refreshAccessToken } from "./auth";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

type ApiErrorBody = {
  code?: string;
  message?: string;
};

type ApiRequestOptions = {
  requiresAuth?: boolean;
  onResponse?: (response: Response) => void;
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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

function createHeaders(
  accessToken: string | undefined,
  initialHeaders: HeadersInit | undefined,
  hasBody: boolean,
) {
  const headers = new Headers(initialHeaders);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  if (hasBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const csrfToken = getCsrfToken();
  if (csrfToken) headers.set("X-XSRF-TOKEN", csrfToken);
  return headers;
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

function getApiError(body: unknown): ApiErrorBody {
  if (!isRecord(body) || !isRecord(body.error)) return {};
  return {
    code: typeof body.error.code === "string" ? body.error.code : undefined,
    message:
      typeof body.error.message === "string"
        ? body.error.message
        : undefined,
  };
}

export async function requestApiData(
  path: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<unknown> {
  const response = await requestApiResponse(path, init, options);
  options.onResponse?.(response);
  const body = await readBody(response);
  const apiError = getApiError(body);
  if (!response.ok) {
    throw new ApiClientError(
      apiError.message ?? "요청을 처리하지 못했습니다.",
      response.status,
      apiError.code,
    );
  }

  if (response.status === 204) return null;
  if (!isRecord(body) || body.success !== true || body.data === undefined) {
    throw new ApiClientError(
      "API 응답 형식을 확인해 주세요.",
      response.status,
    );
  }
  return body.data;
}

// 인증 응답 요청
export async function requestApiResponse(
  path: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<Response> {
  const requiresAuth = options.requiresAuth ?? true;
  let accessToken = requiresAuth
    ? getAccessToken() ?? undefined
    : undefined;

  if (requiresAuth && !accessToken) {
    expireAuthSession();
    throw new ApiClientError("로그인이 필요합니다.", 401, "UNAUTHORIZED");
  }

  const send = () =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: createHeaders(
        accessToken,
        init.headers,
        init.body !== undefined,
      ),
    });

  const method = (init.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    await ensureCsrfToken();
  }

  let response = await send();
  if (requiresAuth && response.status === 401) {
    try {
      // Another request (or the proactive timer) may have refreshed the
      // token while this request was in flight. Reuse it before rotating the
      // HttpOnly refresh token again.
      const latestAccessToken = getAccessToken();
      if (latestAccessToken && latestAccessToken !== accessToken) {
        accessToken = latestAccessToken;
      } else {
        accessToken = await refreshAccessToken();
      }
      setAccessToken(accessToken);
      response = await send();
    } catch {
      // Keep protected-route state in sync with the storage token. Otherwise
      // every follow-up request surfaces the backend's authentication message.
      expireAuthSession();
      throw new ApiClientError(
        "로그인 정보가 만료되었습니다.",
        401,
        "AUTH_REFRESH_FAILED",
      );
    }

    if (response.status === 401) {
      expireAuthSession();
    }
  }
  return response;
}
