import { useState } from "react";
import { FeatureCard } from "../components/page/FeatureCard";
import { Header } from "../components/page/Header";
import {
  assets,
  featureCards,
  navigationItems,
  type NavigationId,
} from "../mock/mockData";
import "../styles/globals.css";
import "../styles/dashboard.css";

/**
 * Figma 캔버스(980:3719)에서 컨텍스트가 정상 추출된 데스크톱 홈 프레임(980:4461)입니다.
 * 의도적으로 라우터·API·전역 상태에는 연결하지 않습니다.
 */
export function HomeDashboard() {
  const [activeNavigation, setActiveNavigation] = useState<NavigationId | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<Extract<NavigationId, "video-call" | "diary"> | null>(null);

  const selectFeature = (id: Extract<NavigationId, "video-call" | "diary">) => {
    setSelectedFeature(id);
    setActiveNavigation(id);
  };

  return (
    <div className="prototype-app" id="prototype-home">
      <Header
        logoSrc={assets.logo}
        navigationItems={navigationItems}
        activeNavigation={activeNavigation}
        onNavigationChange={setActiveNavigation}
      />

      <main className="home-dashboard">
        <section className="home-dashboard__intro" aria-labelledby="home-dashboard-title">
          <h1 id="home-dashboard-title">
            김수진님
            <br />
            오늘은 아이와
            <br />
            어떤 활동을 해볼까요?
          </h1>
          <p>아이와 얼굴을 보며 다정한 하루를 만들어 보세요.</p>
        </section>

        <section className="home-dashboard__features" aria-label="오늘의 활동">
          {featureCards.map((card) => (
            <FeatureCard
              key={card.id}
              card={card}
              arrowIconSrc={assets.arrowNext}
              isSelected={selectedFeature === card.id}
              onSelect={selectFeature}
            />
          ))}
        </section>
      </main>

      <p className="sr-only" aria-live="polite">
        {selectedFeature
          ? `${featureCards.find((card) => card.id === selectedFeature)?.title}이 선택되었습니다.`
          : ""}
      </p>
    </div>
  );
}
