import {
  normalizeSocialProvider,
  SOCIAL_PROVIDER_CONFIG,
} from "../../constants/socialProviders";

type SocialProviderIconProps = {
  provider: unknown;
};

export function SocialProviderIcon({
  provider,
}: SocialProviderIconProps) {
  const normalizedProvider = normalizeSocialProvider(provider);

  if (!normalizedProvider) {
    return (
      <span
        className="social-provider-icon social-provider-icon-fallback"
        aria-label="소셜 로그인 제공자 정보 없음"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="4" />
          <path d="M5 21a7 7 0 0 1 14 0" />
        </svg>
      </span>
    );
  }

  const config = SOCIAL_PROVIDER_CONFIG[normalizedProvider];

  return (
    <span
      className={`social-provider-icon social-provider-icon-${normalizedProvider}`}
      aria-label={`${config.providerName} 로그인`}
    >
      <img src={config.profileIcon} alt="" />
    </span>
  );
}
