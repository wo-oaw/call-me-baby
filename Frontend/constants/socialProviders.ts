import type { AuthProvider } from "../auth/types";
import googleIcon from "../src/assets/social/google-icon.png.png";
import kakaoIcon from "../src/assets/social/kakao-icon.png.png";
import kakaoMyPageIcon from "../src/assets/social/kakao-mypage-icon.png";
import naverIcon from "../src/assets/social/naver-icon.png.png";

export type SocialProviderKey = Lowercase<AuthProvider>;

type SocialProviderConfig = {
  key: SocialProviderKey;
  providerName: "카카오" | "네이버" | "구글";
  loginIcon: string;
  profileIcon: string;
  loginLabel: string;
  accessibilityLabel: string;
};

export const SOCIAL_PROVIDER_CONFIG: Record<
  SocialProviderKey,
  SocialProviderConfig
> = {
  kakao: {
    key: "kakao",
    providerName: "카카오",
    loginIcon: kakaoIcon,
    profileIcon: kakaoMyPageIcon,
    loginLabel: "카카오 로그인",
    accessibilityLabel: "카카오 계정으로 로그인",
  },
  naver: {
    key: "naver",
    providerName: "네이버",
    loginIcon: naverIcon,
    profileIcon: naverIcon,
    loginLabel: "네이버 로그인",
    accessibilityLabel: "네이버 계정으로 로그인",
  },
  google: {
    key: "google",
    providerName: "구글",
    loginIcon: googleIcon,
    profileIcon: googleIcon,
    loginLabel: "Google 로그인",
    accessibilityLabel: "Google 계정으로 로그인",
  },
};

export const SOCIAL_LOGIN_PROVIDERS = [
  SOCIAL_PROVIDER_CONFIG.kakao,
  SOCIAL_PROVIDER_CONFIG.naver,
  SOCIAL_PROVIDER_CONFIG.google,
];

export function normalizeSocialProvider(
  provider: unknown,
): SocialProviderKey | null {
  const normalizedProvider = String(provider ?? "").toLowerCase();

  if (
    normalizedProvider === "kakao" ||
    normalizedProvider === "naver" ||
    normalizedProvider === "google"
  ) {
    return normalizedProvider;
  }

  return null;
}
