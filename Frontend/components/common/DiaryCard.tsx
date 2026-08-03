import { Link } from "react-router-dom";
import type { Child } from "../../api/children";
import type { DiarySummary } from "../../api/diaries";
import { ROUTES } from "../../constants/routes";
import { formatDiaryDate } from "../../utils/diaryFormat";
import { DiaryImage } from "../diary/DiaryImage";

type DiaryCardProps = {
  diary: DiarySummary;
  child?: Child;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onSelect?: (diaryId: number) => void;
};

export function DiaryCard({
  diary,
  child,
  isSelectionMode = false,
  isSelected = false,
  onSelect,
}: DiaryCardProps) {
  const childName = child?.name ?? diary.childName;
  const className = [
    "diary-polaroid",
    `diary-polaroid-${diary.id % 3}`,
    isSelectionMode ? "is-selection-mode" : "",
    isSelected ? "is-selected" : "",
  ].filter(Boolean).join(" ");
  const content = (
    <>
      {isSelectionMode && (
        <span className="diary-selection-check" aria-hidden="true">
          {isSelected ? "✓" : ""}
        </span>
      )}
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
    </>
  );

  if (isSelectionMode) {
    return (
      <button
        type="button"
        className={className}
        aria-label={`${childName}의 ${formatDiaryDate(diary.diaryDate, diary.callStartedAt)} 그림일기 ${isSelected ? "선택 해제" : "선택"}`}
        aria-pressed={isSelected}
        onClick={() => onSelect?.(diary.id)}
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      className={className}
      to={ROUTES.diaryDetail(diary.id)}
      aria-label={`${childName}의 ${formatDiaryDate(diary.diaryDate, diary.callStartedAt)} 그림일기 상세보기`}
    >
      {content}
    </Link>
  );
}
