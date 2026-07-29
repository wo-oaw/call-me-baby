import type { CurrentUser } from "./types";

// Keep the development shortcut in one file so it can be removed cleanly.
export const DEV_BYPASS_TOKEN = "codex-local-bypass-token";

export const DEV_BYPASS_USER: CurrentUser = {
  id: 0,
  name: "개발 테스트 사용자",
  nickname: "테스트 계정",
  email: "dev@example.com",
  accountStatus: true,
  provider: null,
};

export function isDevBypassToken(token: string | null) {
  return import.meta.env.DEV && token === DEV_BYPASS_TOKEN;
}
