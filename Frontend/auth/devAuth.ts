import type { CurrentUser } from "./types";

/**
 * Local-only auth switch for UI work.
 * `import.meta.env.DEV` keeps this disabled in production builds even if the
 * environment variable is accidentally present there.
 */
export const DEV_AUTH_BYPASS_ENABLED =
  import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === "true";

export const DEV_AUTH_USER: CurrentUser = {
  id: 999999,
  name: "디자인 작업용 사용자",
  nickname: "디자인 작업용 사용자",
  email: "dev@callmebaby.local",
  accountStatus: true,
  provider: "GOOGLE",
};
