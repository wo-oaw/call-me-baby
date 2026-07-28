import { useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/common/Button";
import { ROUTES } from "../constants/routes";

const features = [
  {
    number: "01",
    icon: "▣",
    title: "가족 영상통화",
    description: "통화할 가족을 선택하고 안전하게 연결해요.",
    to: ROUTES.callChildren,
    accent: "yellow",
  },
  {
    number: "02",
    icon: "✎",
    title: "실시간 그림판",
    description: "같은 그림판에 동시에 그리고 이야기해요.",
    to: ROUTES.drawing,
    accent: "green",
  },
  {
    number: "03",
    icon: "▤",
    title: "AI 그림일기",
    description: "대화와 그림을 바탕으로 오늘의 기록을 완성해요.",
    to: ROUTES.diary,
    accent: "purple",
  },
] as const;

const diaryPreviews = ["오늘의 얼굴", "함께 본 나무", "반짝이는 별", "우리 가족"];

export function HomePage() {
  const introductionRef = useRef<HTMLElement>(null);
  const { status } = useAuth();
  const startRoute =
    status === "authenticated" ? ROUTES.callChildren : ROUTES.login;

  const scrollToIntroduction = () => {
    introductionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <div className="onboarding-page">
      <section
        className="onboarding-section onboarding-hero"
        aria-labelledby="onboarding-title"
      >
        <div className="onboarding-copy">
          <p className="onboarding-kicker">멀리 있어도 이어지는 우리 가족</p>
          <h1 id="onboarding-title">
            멀리 있어도,
            <br />
            마음은 늘 가까이
          </h1>
          <p className="onboarding-description">
            영상통화로 이야기를 나누고 함께 그린 오늘을 그림일기로 남겨요.
          </p>
          <div className="onboarding-actions">
            <Button to={startRoute} size="large">
              서비스 시작하기
            </Button>
            <Button
              variant="secondary"
              size="large"
              onClick={scrollToIntroduction}
              aria-label="서비스 소개로 이동"
            >
              더 알아보기
            </Button>
          </div>
        </div>

        <div
          className="onboarding-visual onboarding-call-art"
          aria-hidden="true"
        >
          <div className="call-screen">
            <div className="call-person call-person-main">☺</div>
            <div className="call-person">●</div>
            <div className="call-person">●</div>
          </div>
        </div>
      </section>

      <section
        ref={introductionRef}
        className="onboarding-section onboarding-introduction"
        aria-labelledby="introduction-title"
      >
        <div className="onboarding-section-heading">
          <h2 id="introduction-title">
            얼굴을 보며 나눈 이야기가
            <br />
            아이의 소중한 하루가 돼요
          </h2>
          <p>
            부모와 아이가 영상통화로 만나 대화하고, 웃고, 함께 그림을 그려요.
          </p>
        </div>

        <div className="onboarding-wide-art" aria-hidden="true">
          <div className="wide-call-screen">
            <div className="wide-call-main">☺</div>
            <div className="wide-call-side">●</div>
            <div className="wide-call-side">●</div>
          </div>
        </div>
      </section>

      <section
        className="onboarding-section onboarding-features"
        aria-labelledby="features-title"
      >
        <div className="onboarding-section-heading">
          <h2 id="features-title">통화부터 기록까지, 한 번에 이어져요</h2>
        </div>

        <div className="feature-list">
          {features.map((feature) => (
            <Link
              key={feature.number}
              className={`feature-card feature-card-${feature.accent}`}
              to={feature.to}
            >
              <span className="feature-icon" aria-hidden="true">
                {feature.icon}
              </span>
              <strong>
                기능 {feature.number} · {feature.title}
              </strong>
              <p>{feature.description}</p>
              <span className="feature-link-copy">페이지로 이동 →</span>
            </Link>
          ))}
        </div>
      </section>

      <section
        className="onboarding-section onboarding-diary"
        aria-labelledby="diary-title"
      >
        <div className="onboarding-diary-copy">
          <h2 id="diary-title">
            오늘 함께 만든 마음을
            <br />
            오래도록 간직해요
          </h2>
          <p>평범한 하루도 우리 가족만의 특별한 그림일기가 됩니다.</p>
          <h3>저장된 그림일기</h3>

          <div className="diary-preview-list">
            {diaryPreviews.map((title, index) => (
              <Link
                key={title}
                to={ROUTES.diary}
                aria-label={`${title} 그림일기 보기`}
              >
                <span aria-hidden="true">
                  {["○", "◇", "☆", "◒"][index]}
                </span>
                <small>{title}</small>
              </Link>
            ))}
          </div>

          <Button to={startRoute} size="large">
            우리 가족 시작하기
          </Button>
        </div>

        <Link className="onboarding-visual diary-book-art" to={ROUTES.diary}>
          <span className="diary-book-picture" aria-hidden="true">
            ☺
          </span>
          <span className="diary-book-lines" aria-hidden="true" />
          <strong>그림일기 보러 가기 →</strong>
        </Link>
      </section>
    </div>
  );
}
