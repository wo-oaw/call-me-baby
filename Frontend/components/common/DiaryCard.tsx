import { Link } from "react-router-dom";
import type { Child } from "../../api/children";
import type { MockDiary } from "../../data/mockDiaries";
import { ROUTES } from "../../constants/routes";
import { DiaryArtwork } from "../diary/DiaryArtwork";

type DiaryCardProps = {
  diary: MockDiary;
  child?: Child;
};

function formatDiaryDate(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일 ${time}`;
}

export function DiaryCard({ diary, child }: DiaryCardProps) {
  return (
    <Link
      className={`diary-polaroid diary-polaroid-${diary.id % 3}`}
      to={ROUTES.diaryDetail(diary.id)}
      aria-label={`${diary.title} 상세보기`}
    >
      <span className="diary-tape" aria-hidden="true" />
      <DiaryArtwork variant={diary.artwork} />
      <span className="diary-polaroid-footer">
        <span className="diary-child-avatar" aria-hidden="true">
          {child?.profileImage ? (
            <img src={child.profileImage} alt="" />
          ) : (
            child?.name.slice(0, 1) ?? "🙂"
          )}
        </span>
        <strong>{formatDiaryDate(diary.date, diary.time)}</strong>
      </span>
    </Link>
  );
}
