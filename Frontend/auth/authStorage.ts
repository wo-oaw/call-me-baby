import type { AuthProvider } from "./types";

export const ACCESS_TOKEN_STORAGE_KEY = "accessToken";
export const AUTH_PROVIDER_STORAGE_KEY = "authProvider";

export function getAccessToken() {
  return sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function setAccessToken(accessToken: string) {
  sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, accessToken);
}

export function removeAccessToken() {
  sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function getAuthProvider(): AuthProvider | null {
  const provider =
    localStorage.getItem(AUTH_PROVIDER_STORAGE_KEY) ??
    sessionStorage.getItem(AUTH_PROVIDER_STORAGE_KEY);

  if (provider === "KAKAO" || provider === "NAVER" || provider === "GOOGLE") {
    localStorage.setItem(AUTH_PROVIDER_STORAGE_KEY, provider);
    sessionStorage.removeItem(AUTH_PROVIDER_STORAGE_KEY);
    return provider;
  }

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
