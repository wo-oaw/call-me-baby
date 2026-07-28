import type { CurrentUser } from "./types";

/** Development-only identity. Never use this token for real API requests. */
export const DEV_BYPASS_TOKEN = "__callmebaby_dev_bypass__";

export const DEV_BYPASS_USER: CurrentUser = {
  id: 0,
  name: "개발용 사용자",
  nickname: "개발자",
  email: "dev@callmebaby.local",
  accountStatus: true,
  provider: "KAKAO",
};

export function isDevBypassToken(token: string | null): boolean {
  return import.meta.env.DEV && token === DEV_BYPASS_TOKEN;
}
