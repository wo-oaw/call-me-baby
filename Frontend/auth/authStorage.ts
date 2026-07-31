import type { AuthProvider } from "./types";

export const ACCESS_TOKEN_STORAGE_KEY = "accessToken";
export const AUTH_PROVIDER_STORAGE_KEY = "authProvider";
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
