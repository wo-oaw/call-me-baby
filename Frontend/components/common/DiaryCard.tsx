import { Link } from "react-router-dom";
import type { MockChild } from "../../data/mockChildren";
import type { MockDiary } from "../../data/mockDiaries";
import { ROUTES } from "../../constants/routes";

type DiaryCardProps = { diary: MockDiary; child?: MockChild };

export function DiaryCard({ diary, child }: DiaryCardProps) {
  return (
    <Link className="diary-card" to={ROUTES.diaryDetail(diary.id)}>
      <div className="diary-thumbnail" role="img" aria-label={`${diary.title} 그림 placeholder`}>
        <span aria-hidden="true">✦</span>
        <small>그림 placeholder</small>
      </div>
      <div className="diary-card-content">
        <div className="diary-card-meta"><span>{diary.date}</span><span>{diary.duration}</span></div>
        <h2>{diary.title}</h2>
        <p>{child ? `${child.name}와 함께한 통화` : "아이와 함께한 통화"}</p>
      </div>
      <span className="card-arrow" aria-hidden="true">→</span>
    </Link>
  );
}
