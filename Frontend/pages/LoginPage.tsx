import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { setAuthProvider } from "../auth/authStorage";
import type { AuthProvider } from "../auth/types";
import { Button } from "../components/common/Button";
import { DevBypassLoginButton } from "../components/common/DevBypassLoginButton";
import { ROUTES } from "../constants/routes";
import {
  SOCIAL_LOGIN_PROVIDERS,
  type SocialProviderKey,
} from "../constants/socialProviders";
import loginHeroFamilyVideoCall from "../src/assets/onboarding/login-hero-family-video-call.png";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080";

const AUTH_PROVIDER_BY_KEY: Record<SocialProviderKey, AuthProvider> = {
  kakao: "KAKAO",
  naver: "NAVER",
  google: "GOOGLE",
};

const LOGIN_LEGAL_NOTICES = {
  terms: {
    title: "서비스 이용약관",
    description: "서비스 이용약관 내용이 준비 중입니다.",
    tooltip: "서비스 이용 조건을 확인합니다.",
  },
  privacy: {
    title: "개인정보처리방침",
    description: "개인정보처리방침 내용이 준비 중입니다.",
    tooltip: "개인정보 수집 및 처리 내용을 확인합니다.",
  },
} as const;

type LegalNoticeKey = keyof typeof LOGIN_LEGAL_NOTICES;

export function LoginPage() {
  const [activeLegalNotice, setActiveLegalNotice] =
    useState<LegalNoticeKey | null>(null);
  const legalTitleId = useId();
  const legalCloseButtonRef = useRef<HTMLButtonElement>(null);
  const legalTriggerRef = useRef<HTMLButtonElement | null>(null);

  const startSocialLogin = (provider: SocialProviderKey) => {
    window.location.href =
      `${API_BASE_URL}/api/auth/oauth/${provider}/authorize`;
  };

  const openLegalNotice = (
    notice: LegalNoticeKey,
    trigger: HTMLButtonElement,
  ) => {
    legalTriggerRef.current = trigger;
    setActiveLegalNotice(notice);
  };

  const closeLegalNotice = () => {
    setActiveLegalNotice(null);
  };

  useEffect(() => {
    if (!activeLegalNotice) return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLegalNotice();
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    legalCloseButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      legalTriggerRef.current?.focus();
    };
  }, [activeLegalNotice]);

  const legalNotice = activeLegalNotice
    ? LOGIN_LEGAL_NOTICES[activeLegalNotice]
    : null;

  return (
    <main className="login-page">
      <section className="login-visual">
        <div className="login-visual-copy">
          <h1>
            <span>멀리 있어도,</span>
            <span>
              <em>마음은 늘 가까이</em>
            </span>
          </h1>

          <p>아이와 함께한 순간을 통화와 그림일기로 남겨보세요.</p>
        </div>

        <div className="login-pencil-decorations" aria-hidden="true">
          <span className="login-pencil login-pencil-yellow" />
          <span className="login-pencil login-pencil-lavender" />
          <span className="login-pencil login-pencil-mint" />
          <span className="login-pencil login-pencil-pink" />
          <span className="login-pencil login-pencil-sky" />
          <span className="login-pencil login-pencil-yellow-secondary" />
        </div>

        <img
          className="login-hero-image"
          src={loginHeroFamilyVideoCall}
          alt="영상통화를 함께 바라보는 동물 가족"
        />
      </section>

      <section className="login-panel">
        <Link
          className="login-brand"
          to={ROUTES.landing}
          aria-label="콜미베이비 온보딩 페이지로 이동"
        >
          <img
            className="login-brand-logo"
            src="/images/callmebaby-logo.png"
            alt="콜미베이비"
          />
        </Link>

        <div className="login-heading">
          <p className="eyebrow">WELCOME BACK</p>

          <h2>
            우리 가족만의
            <br />
            따뜻한 공간이에요.
          </h2>

          <p>소셜 계정으로 간편하게 시작해보세요.</p>
        </div>

        <div className="social-login-list">
          {SOCIAL_LOGIN_PROVIDERS.map((provider) => (
            <Button
              key={provider.key}
              type="button"
              size="large"
              className={`social-login-button social-login-button-${provider.key}`}
              aria-label={provider.accessibilityLabel}
              onClick={() => startSocialLogin(provider.key)}
            >
              <img src={provider.loginIcon} alt="" />
              <span>{provider.loginLabel}</span>
            </Button>
          ))}
        </div>

        <DevBypassLoginButton />

        <p className="login-legal">
          로그인하면{" "}
          <button
            type="button"
            title={LOGIN_LEGAL_NOTICES.terms.tooltip}
            onClick={(event) =>
              openLegalNotice("terms", event.currentTarget)
            }
          >
            서비스 이용약관
          </button>
          과{" "}
          <button
            type="button"
            title={LOGIN_LEGAL_NOTICES.privacy.tooltip}
            onClick={(event) =>
              openLegalNotice("privacy", event.currentTarget)
            }
          >
            개인정보처리방침
          </button>
          에 동의하게 됩니다.
        </p>
      </section>

      {legalNotice && (
        <div
          className="login-legal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeLegalNotice();
          }}
        >
          <section
            className="login-legal-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={legalTitleId}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="login-legal-modal-header">
              <h2 id={legalTitleId}>{legalNotice.title}</h2>
              <button
                ref={legalCloseButtonRef}
                type="button"
                className="login-legal-modal-close"
                aria-label={`${legalNotice.title} 닫기`}
                onClick={closeLegalNotice}
              >
                ×
              </button>
            </header>

            <div className="login-legal-modal-body" tabIndex={0}>
              <p>{legalNotice.description}</p>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
