import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/common/Button";
import { DiaryCard } from "../components/common/DiaryCard";
import { ProfileSetupModal } from "../components/common/ProfileSetupModal";
import { mockChildren } from "../data/mockChildren";
import { mockDiaries } from "../data/mockDiaries";
import { ROUTES } from "../constants/routes";

export function HomePage() {
  const [profileSetupOpen, setProfileSetupOpen] = useState(false);

  return (
    <>
    <div className="page-stack home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <div>
          <p className="eyebrow">CALLMEBABY FAMILY SPACE</p>
          <h2 id="home-title">오늘도 <em>아이와 마음을 나눠요.</em></h2>
          <p>영상통화로 만나고, 함께 만든 순간을 그림일기로 남겨보세요.</p>
          <Button onClick={() => setProfileSetupOpen(true)} size="large" data-testid="home-video-call-button">영상통화 시작하기 <span aria-hidden="true">→</span></Button>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <span className="hero-sun">☀</span>
          <span className="hero-cloud hero-cloud-one" />
          <span className="hero-cloud hero-cloud-two" />
          <span className="hero-rainbow" />
          <span className="hero-flower hero-flower-one">✿</span>
          <span className="hero-flower hero-flower-two">✿</span>
        </div>
      </section>

      <section className="section-block" aria-labelledby="quick-start-title">
        <div className="section-heading-row">
          <div>
            <p className="section-label">QUICK START</p>
            <h2 id="quick-start-title">누구와 통화할까요?</h2>
          </div>
          <Link className="text-link" to={ROUTES.children}>아이 관리 →</Link>
        </div>
        <div className="child-quick-list">
          {mockChildren.map((child) => (
            <article key={child.id} className={`child-quick-card accent-${child.accent}`}>
              <div className="avatar avatar-medium" aria-hidden="true">{child.name.slice(0, 1)}</div>
              <div className="child-quick-copy">
                <strong>{child.name}</strong>
                <span>{child.nickname}</span>
              </div>
              <Button size="small" onClick={() => setProfileSetupOpen(true)}>통화하기</Button>
            </article>
          ))}
        </div>
      </section>

      <section className="section-block" aria-labelledby="recent-diary-title">
        <div className="section-heading-row">
          <div>
            <p className="section-label">MEMORY DIARY</p>
            <h2 id="recent-diary-title">최근 그림일기</h2>
          </div>
          <Link className="text-link" to={ROUTES.diary}>전체 보기 →</Link>
        </div>
        <div className="diary-grid diary-grid-compact">
          {mockDiaries.slice(0, 2).map((diary) => (
            <DiaryCard key={diary.id} diary={diary} child={mockChildren.find((child) => child.id === diary.childId)} />
          ))}
        </div>
      </section>
    </div>
      <ProfileSetupModal
        open={profileSetupOpen}
        onClose={() => setProfileSetupOpen(false)}
        onComplete={() => setProfileSetupOpen(false)}
      />
    </>
  );
}
