import type { AuthProvider } from "./types";

export const ACCESS_TOKEN_STORAGE_KEY = "accessToken";
export const AUTH_PROVIDER_STORAGE_KEY = "authProvider";
export const ACCESS_TOKEN_UPDATED_EVENT =
  "callmebaby:access-token-updated";
export const AUTH_SESSION_EXPIRED_EVENT =
  "callmebaby:auth-session-expired";

export function getAccessToken() {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  localStorage.removeItem("callmebaby.children");
  return sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function setAccessToken(accessToken: string) {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, accessToken);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ACCESS_TOKEN_UPDATED_EVENT));
  }
}

/**
 * Access tokens are JWTs in the API contract, but keep this helper tolerant
 * of opaque tokens so local/dev auth continues to work. A null result means
 * that request-time 401 refresh is the fallback.
 */
export function getAccessTokenExpiresAt(accessToken: string | null) {
  if (!accessToken) return null;

  const parts = accessToken.split(".");
  if (parts.length !== 3 || typeof window === "undefined") return null;

  try {
    const normalizedPayload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload = normalizedPayload.padEnd(
      Math.ceil(normalizedPayload.length / 4) * 4,
      "=",
    );
    const payload = JSON.parse(window.atob(paddedPayload)) as {
      exp?: unknown;
    };

    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp * 1000
      : null;
  } catch {
    return null;
  }
}

export function removeAccessToken() {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function expireAuthSession() {
  removeAccessToken();

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
  }
}

export function getAuthProvider(): AuthProvider | null {
  const provider = localStorage.getItem(AUTH_PROVIDER_STORAGE_KEY);

  if (provider === "KAKAO" || provider === "NAVER" || provider === "GOOGLE") {
    sessionStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
    return provider;
  }

  localStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
  sessionStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
  return null;
}

export function setAuthProvider(provider: AuthProvider) {
  localStorage.setItem(AUTH_PROVIDER_STORAGE_KEY, provider);
  sessionStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
}

export function removeAuthProvider() {
  localStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
  sessionStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
}
