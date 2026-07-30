import { Link } from "react-router-dom";
import type { Child } from "../../api/children";
import type { DiarySummary } from "../../api/diaries";
import { ROUTES } from "../../constants/routes";
import { formatDiaryDate } from "../../utils/diaryFormat";
import { DiaryImage } from "../diary/DiaryImage";

type DiaryCardProps = {
  diary: DiarySummary;
  child?: Child;
};

export function DiaryCard({ diary, child }: DiaryCardProps) {
  const childName = child?.name ?? diary.childName;

  return (
    <Link
      className={`diary-polaroid diary-polaroid-${diary.id % 3}`}
      to={ROUTES.diaryDetail(diary.id)}
      aria-label={`${childName}의 ${formatDiaryDate(diary.diaryDate, diary.callStartedAt)} 그림일기 상세보기`}
    >
      <span className="diary-tape" aria-hidden="true" />
      <DiaryImage
        alt={`${diary.childName}와 함께 만든 그림`}
        src={diary.drawingUrl}
      />
      <span className="diary-polaroid-footer">
        <span className="diary-child-avatar" aria-hidden="true">
          {child?.profileImage ? (
            <img src={child.profileImage} alt="" />
          ) : (
            childName.slice(0, 1)
          )}
        </span>
        <span className="diary-polaroid-copy">
          <strong>{childName}</strong>
          <time dateTime={diary.diaryDate}>
            {formatDiaryDate(diary.diaryDate, diary.callStartedAt)}
          </time>
        </span>
      </span>
    </Link>
  );
}
