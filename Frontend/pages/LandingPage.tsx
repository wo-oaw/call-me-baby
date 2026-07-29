import { useEffect, useRef, type CSSProperties } from "react";
import { Button } from "../components/common/Button";
import { ROUTES } from "../constants/routes";
import diaryDrawingPlay from "../src/assets/onboarding/diary-drawing-play.jpg";
import diaryFamilyPortrait from "../src/assets/onboarding/diary-family-portrait.jpg";
import diaryFamilySelfie from "../src/assets/onboarding/diary-family-selfie.jpg";
import diaryMain from "../src/assets/onboarding/diary-main.jpg";
import diaryStarCraft from "../src/assets/onboarding/diary-star-craft.jpg";
import featureAiDiary from "../src/assets/onboarding/feature-ai-diary.jpg";
import featureDrawingTogether from "../src/assets/onboarding/onboarding-feature-live-drawing.png";
import featureFamilyVideoCall from "../src/assets/onboarding/onboarding-feature-family-call.png";
import onboardingHeroDrawingCall from "../src/assets/onboarding/onboarding-hero-drawing-call.png";
import onboardingHeroVideoCall from "../src/assets/onboarding/onboarding-hero-video-call.png";

const features = [
  {
    title: "가족 영상통화",
    description: "통화할 가족을 선택하고 안전하게 연결해요.",
    image: featureFamilyVideoCall,
    imageWidth: 1448,
    imageHeight: 1086,
    imageAlt: "영상통화로 같은 가족 그림을 보여주는 토끼 아이와 여우 부모",
    accent: "yellow",
  },
  {
    title: "실시간 그림판",
    description: "같은 그림판에 동시에 그리고 이야기해요.",
    image: featureDrawingTogether,
    imageWidth: 1448,
    imageHeight: 1086,
    imageAlt: "하나의 태블릿 그림판에서 함께 그림을 완성하는 토끼 아이와 여우 부모",
    accent: "green",
  },
  {
    title: "AI 그림일기",
    description: "대화와 그림을 바탕으로 오늘의 기록을 완성해요.",
    image: featureAiDiary,
    imageWidth: 1448,
    imageHeight: 1086,
    imageAlt: "가족 그림이 담긴 그림일기를 함께 완성하는 펭귄과 AI 로봇",
    accent: "purple",
  },
] as const;

const diaryPreviews = [
  {
    title: "오늘의 얼굴",
    image: diaryFamilySelfie,
    alt: "노란 즉석사진 카메라로 가족사진을 찍는 동물 가족",
  },
  {
    title: "함께 그린 하루",
    image: diaryDrawingPlay,
    alt: "따뜻한 방에서 함께 그림을 그리는 동물 가족",
  },
  {
    title: "반짝이는 별",
    image: diaryStarCraft,
    alt: "별 장식을 만들며 즐거워하는 동물 가족",
  },
  {
    title: "우리 가족",
    image: diaryFamilyPortrait,
    alt: "정원에서 다정하게 모여 있는 동물 가족",
  },
] as const;

export function LandingPage() {
  const serviceReveal = useScrollReveal<HTMLDivElement>();
  const featureReveal = useScrollReveal<HTMLElement>({ scrub: true });
  const memoryReveal = useScrollReveal<HTMLDivElement>();
  const diaryReveal = useScrollReveal<HTMLDivElement>();

  useEffect(() => {
    const revealTargets = document.querySelectorAll<HTMLElement>(
      "[data-onboarding-reveal]",
    );

    if (!("IntersectionObserver" in window)) {
      revealTargets.forEach((target) => target.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      {
        rootMargin: "0px 0px -12% 0px",
        threshold: 0.12,
      },
    );

    revealTargets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  const scrollToIntroduction = () => {
    introductionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  return (
    <div className="onboarding-developed">
      <section
        className="onboarding-developed-section onboarding-developed-hero"
        aria-labelledby="onboarding-title"
      >
        <div
          className="onboarding-developed-copy onboarding-reveal"
          data-onboarding-reveal
        >
          <p className="onboarding-developed-kicker">
            멀리 있어도 이어지는 우리 가족
          </p>
          <h1 id="onboarding-title">
            멀리 있어도,
            <br />
            마음은 늘 가까이
          </h1>
          <p className="onboarding-developed-description">
            영상통화로 이야기를 나누고 함께 그린 오늘을 그림일기로 남겨요.
          </p>
          <div className="onboarding-developed-actions">
            <Button to={ROUTES.login} size="large">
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

        <figure
          className="onboarding-developed-hero-media onboarding-reveal"
          data-onboarding-reveal
        >
          <img
            src={onboardingHeroVideoCall}
            alt="영상통화로 가족 그림을 보여주며 대화하는 토끼 아이와 여우 부모"
            width="1672"
            height="941"
          />
        </figure>
      </section>

      <section
        ref={introductionRef}
        className="onboarding-developed-section onboarding-developed-introduction"
        aria-labelledby="introduction-title"
      >
        <div
          className="onboarding-developed-decorations"
          aria-hidden="true"
        >
          <span className="onboarding-developed-decoration onboarding-developed-decoration-heart">
            ♥
          </span>
          <span className="onboarding-developed-decoration onboarding-developed-decoration-star">
            ★
          </span>
          <span className="onboarding-developed-decoration onboarding-developed-decoration-crayon onboarding-developed-decoration-crayon-lavender" />
          <span className="onboarding-developed-decoration onboarding-developed-decoration-crayon onboarding-developed-decoration-crayon-mint" />
          <span className="onboarding-developed-decoration onboarding-developed-decoration-crayon onboarding-developed-decoration-crayon-yellow" />
          <span className="onboarding-developed-decoration onboarding-developed-decoration-crayon onboarding-developed-decoration-crayon-pink" />
        </div>

        <div
          className="onboarding-developed-heading onboarding-reveal"
          data-onboarding-reveal
        >
          <p className="onboarding-developed-section-label">가족을 잇는 시간</p>
          <h2 id="introduction-title">
            얼굴을 보며 나눈 이야기가
            <br />
            아이의 소중한 하루가 돼요
          </h2>
          <p>
            부모와 아이가 영상통화로 만나 대화하고, 웃고, 함께 그림을 그려요.
          </p>
        </div>

        <figure
          className="onboarding-developed-media onboarding-developed-wide-media onboarding-reveal"
          data-onboarding-reveal
        >
          <img
            src={onboardingHeroDrawingCall}
            alt="영상통화로 함께 그림을 그리는 토끼와 여우"
            width="1536"
            height="1024"
            loading="lazy"
          />
        </figure>
      </section>

      <section
        className="onboarding-developed-section onboarding-developed-features"
        aria-labelledby="features-title"
      >
        <div
          className="onboarding-developed-heading onboarding-reveal"
          data-onboarding-reveal
        >
          <p className="onboarding-developed-section-label">하루의 흐름</p>
          <h2 id="features-title">
            통화부터 기록까지,
            <br />
            한 번에 이어져요
          </h2>
        </div>

        <div className="onboarding-developed-feature-list">
          {features.map((feature, index) => (
            <article
              key={feature.title}
              className={`onboarding-developed-feature-card onboarding-developed-feature-card-${feature.accent} onboarding-reveal`}
              data-onboarding-reveal
              style={{ "--reveal-delay": `${index * 90}ms` } as CSSProperties}
            >
              <span className="onboarding-developed-feature-image">
                <img
                  src={feature.image}
                  alt={feature.imageAlt}
                  width={feature.imageWidth}
                  height={feature.imageHeight}
                  loading="lazy"
                />
              </span>
              <span className="onboarding-developed-feature-content">
                <strong>{feature.title}</strong>
                <span className="onboarding-developed-feature-description">
                  {feature.description}
                </span>
              </span>
            </article>
          ))}
        </div>
      </section>

      <section
        className="onboarding-developed-section onboarding-developed-diary"
        aria-labelledby="diary-title"
      >
        <div
          className="onboarding-developed-diary-decorations"
          aria-hidden="true"
        >
          <span className="onboarding-developed-diary-pencil onboarding-developed-diary-pencil-yellow" />
          <span className="onboarding-developed-diary-pencil onboarding-developed-diary-pencil-lavender" />
          <span className="onboarding-developed-diary-pencil onboarding-developed-diary-pencil-mint" />
          <span className="onboarding-developed-diary-pencil onboarding-developed-diary-pencil-pink" />
        </div>

        <div
          className="onboarding-developed-diary-copy onboarding-reveal"
          data-onboarding-reveal
        >
          <p className="onboarding-developed-section-label">함께 만든 기록</p>
          <h2 id="diary-title">
            <span>오늘 함께 만든 마음을</span>
            <span>오래도록 간직해요</span>
          </h2>
          <p>
            평범한 하루도 우리 가족만의 특별한 그림일기가 됩니다.
          </p>

          <h3>저장된 그림일기</h3>
          <div className="onboarding-developed-diary-previews">
            {diaryPreviews.map((diary) => (
              <article
                key={diary.title}
                className="onboarding-developed-diary-preview"
              >
                <img
                  src={diary.image}
                  alt={diary.alt}
                  width="1254"
                  height="1254"
                  loading="lazy"
                />
                <small>{diary.title}</small>
              </article>
            ))}
          </div>

          <Button
            className="onboarding-developed-diary-cta"
            to={ROUTES.login}
            size="large"
          >
            우리 가족 시작하기
          </Button>
        </div>

        <figure
          className="onboarding-developed-diary-main onboarding-reveal"
          data-onboarding-reveal
        >
          <img
            src={diaryMain}
            alt="우리 가족의 사진과 그림으로 꾸민 보라색 그림일기"
            width="1536"
            height="1024"
            loading="lazy"
          />
        </figure>
      </section>

      <section className="landing-service" id="landing-2" aria-labelledby="landing-service-title">
        <h2 id="landing-service-title">얼굴을 보며 나눈 이야기가<br />아이의 소중한 하루가 돼요</h2>
        <p>부모와 아이가 영상통화로 만나 대화하고, 웃고, 함께 그림을 그려요.</p>
        <div className="landing-service__visual">
          <img className="landing-service__background" src={serviceBackground} alt="" aria-hidden="true" />
          <div ref={serviceReveal.ref} className="landing-service__video-reveal scroll-reveal" style={getScrollRevealStyle(serviceReveal.progress, serviceReveal.distance)} data-figma-node-id="1085:3499" data-figma-animation="Fade-In + Slide up">
            <img className="landing-service__video" src={serviceVideo} alt="부모와 아이의 영상통화 화면" />
          </div>
        </div>
      </section>

      <section ref={featureReveal.ref} className="landing-features" aria-labelledby="landing-features-title">
        <div className="landing-features__pin">
          <h2 id="landing-features-title">통화부터 기록까지, 한 번에 이어져요</h2>
          <div className="landing-features__grid" data-figma-animation="Stagger + Fade-In + Slide Up">
            {features.map((feature, index) => (
              <article className={`landing-feature landing-feature--${feature.tone} scroll-reveal`} key={feature.title} style={getScrollRevealStyle(getStaggerScrollProgress(featureReveal.progress, index), featureReveal.distance)} data-figma-node-id={feature.figmaNodeId} data-figma-animation="Stagger + Fade-In + Slide Up">
                <div className="landing-feature__image"><img src={feature.image} alt="" /></div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="landing-diary" aria-labelledby="landing-diary-title">
        <div className="landing-diary__content">
          <h2 id="landing-diary-title">오늘 함께 만든 마음을<br />오래도록 간직해요</h2>
          <p>평범한 하루도 우리 가족만의 특별한 그림일기가 됩니다.</p>
          <h3>저장된 그림일기</h3>
          <div ref={memoryReveal.ref} className="landing-memory-list scroll-reveal" style={getScrollRevealStyle(memoryReveal.progress, memoryReveal.distance)} aria-label="그림일기 미리보기" data-figma-animation="Fade-In + Slide Up">
            {memoryTones.map((tone) => <div className={`landing-memory landing-memory--${tone}`} key={tone}><img src={diaryThumbnails} alt="" /></div>)}
          </div>
          <Link className="landing-action landing-action--primary landing-action--compact" to={ROUTES.login} data-figma-interaction="Navigate to 소셜 로그인">우리 가족 시작하기</Link>
        </div>
        <div className="landing-diary__visual">
          <img className="landing-diary__background" src={diaryBackground} alt="" aria-hidden="true" />
          <div ref={diaryReveal.ref} className="landing-diary__reveal scroll-reveal" style={getScrollRevealStyle(diaryReveal.progress, diaryReveal.distance)} data-figma-node-id="1085:3465" data-figma-animation="Hover Zoom + Fade-In + Slide Up">
            <div className="landing-thumbnail-effect"><img src={diaryHero} alt="부모와 아이가 함께 만든 그림일기" /></div>
          </div>
        </div>
      </section>
    </main>
  );
}
