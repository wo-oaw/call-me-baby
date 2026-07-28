import { Link } from "react-router-dom";
import { ROUTES } from "../constants/routes";
import { getScrollRevealStyle, getStaggerScrollProgress, useScrollReveal } from "../hooks/useScrollReveal";
import heroShapes from "../assets/landing/hero-shapes.svg";
import heroVideo from "../assets/landing/hero-video.svg";
import logo from "../assets/landing/logo.png";
import navCall from "../assets/landing/nav-call.svg";
import navChildren from "../assets/landing/nav-children.svg";
import navDiary from "../assets/landing/nav-diary.svg";
import navLogin from "../assets/landing/nav-login.svg";
import featureCall from "../assets/landing/feature-call.svg";
import featureDiary from "../assets/landing/feature-diary.svg";
import featureDrawing from "../assets/landing/feature-drawing.svg";
import serviceBackground from "../assets/landing/service-background.svg";
import serviceVideo from "../assets/landing/service-video.svg";
import diaryBackground from "../assets/landing/diary-background.svg";
import diaryHero from "../assets/landing/diary-hero.svg";
import diaryThumbnails from "../assets/landing/diary-thumbnails.svg";

const features = [
  { title: "기능 01 · 가족 영상통화", description: "통화할 가족을 선택하고 안전하게 연결해요", image: featureCall, tone: "yellow", figmaNodeId: "1085:3412" },
  { title: "기능 02 · 실시간 그림판", description: "같은 그림판에 동시에 그리고 이야기해요", image: featureDrawing, tone: "green", figmaNodeId: "1085:3416" },
  { title: "기능 03 · AI 그림일기", description: "대화와 그림을 바탕으로 오늘의 기록을 완성해요", image: featureDiary, tone: "purple", figmaNodeId: "1085:3420" },
] as const;

const navigationItems = [
  { label: "영상통화", icon: navCall },
  { label: "그림일기", icon: navDiary },
  { label: "아이관리", icon: navChildren },
  { label: "로그인", icon: navLogin },
] as const;

const memoryTones = ["yellow", "green", "purple", "beige"] as const;

export function LandingPage() {
  const serviceReveal = useScrollReveal<HTMLDivElement>();
  const featureReveal = useScrollReveal<HTMLElement>({ scrub: true });
  const memoryReveal = useScrollReveal<HTMLDivElement>();
  const diaryReveal = useScrollReveal<HTMLDivElement>();

  const scrollToLandingTwo = () => {
    document.getElementById("landing-2")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <main className="landing-page">
      <header className="landing-header">
        <div className="landing-header__inner">
          <button className="landing-brand" type="button" onClick={() => window.location.reload()} aria-label="CallMeBaby 페이지 새로고침" data-figma-interaction="Page Refresh">
            <img src={logo} alt="CallMeBaby" />
          </button>
          <nav className="landing-nav" aria-label="주요 서비스">
            {navigationItems.map((item) => (
              <Link className="landing-nav__item" key={item.label} to={ROUTES.login} data-figma-interaction="Navigate to 소셜 로그인">
                <img src={item.icon} alt="" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero__content">
          <h1 id="landing-title">멀리 있어도,<br />마음은 늘 가까이</h1>
          <p>영상통화로 이야기를 나누고 함께 그린 오늘을 그림일기로 남겨요.</p>
          <div className="landing-actions">
            <Link className="landing-action landing-action--primary" to={ROUTES.login} data-figma-interaction="Navigate to 소셜 로그인">서비스 시작하기</Link>
            <button className="landing-action landing-action--secondary" type="button" onClick={scrollToLandingTwo} data-figma-interaction="Smooth Scroll to 랜딩 2">더 알아보기</button>
          </div>
        </div>
        <div className="landing-hero__art" aria-hidden="true">
          <img className="landing-hero__shapes" src={heroShapes} alt="" />
          <img className="landing-hero__video" src={heroVideo} alt="" />
        </div>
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
