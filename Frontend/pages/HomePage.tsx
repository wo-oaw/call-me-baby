import { Link } from "react-router-dom";
import { Button } from "../components/common/Button";
import { DiaryCard } from "../components/common/DiaryCard";
import { mockChildren } from "../data/mockChildren";
import { mockDiaries } from "../data/mockDiaries";
import { ROUTES } from "../constants/routes";

export function HomePage() {
  return (
    <div className="page-stack">
      <section className="home-hero">
        <div>
          <p className="eyebrow">CALLMEBABY FAMILY SPACE</p>
          <h2>오늘의 이야기를<br /><em>따뜻하게</em> 시작해볼까요?</h2>
          <p>아이와 나눈 통화와 그림을 소중한 기록으로 남겨보세요.</p>
          <Button to={ROUTES.callPrepare}>영상통화 준비하기 <span aria-hidden="true">→</span></Button>
        </div>
        <div className="home-hero-art" aria-hidden="true"><span className="hero-sun">☼</span><span className="hero-cloud hero-cloud-one" /><span className="hero-cloud hero-cloud-two" /><span className="hero-rainbow" /><span className="hero-flower hero-flower-one">✿</span><span className="hero-flower hero-flower-two">✿</span></div>
      </section>
      <section className="section-block">
        <div className="section-heading-row"><div><p className="section-label">MY CHILDREN</p><h2>아이와 바로 통화하기</h2></div><Link className="text-link" to={ROUTES.children}>아이 관리 →</Link></div>
        <div className="child-quick-list">{mockChildren.map((child) => <div className="child-quick-card" key={child.id}><div className={`avatar avatar-medium accent-${child.accent}`}>{child.name.slice(0, 1)}</div><div className="child-quick-copy"><strong>{child.name}</strong><span>{child.nickname}</span></div><Button size="small" to={ROUTES.callPrepare}>통화 준비</Button></div>)}</div>
      </section>
      <section className="section-block"><div className="section-heading-row"><div><p className="section-label">RECENT DIARIES</p><h2>최근 그림일기</h2></div><Link className="text-link" to={ROUTES.diary}>전체 보기 →</Link></div><div className="diary-grid diary-grid-compact">{mockDiaries.slice(0, 2).map((diary) => <DiaryCard key={diary.id} diary={diary} child={mockChildren.find((child) => child.id === diary.childId)} />)}</div></section>
    </div>
  );
}
