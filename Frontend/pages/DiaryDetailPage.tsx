import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { DiaryArtwork } from "../components/diary/DiaryArtwork";
import { ROUTES } from "../constants/routes";
import { mockChildren } from "../data/mockChildren";
import { mockDiaries } from "../data/mockDiaries";

function formatDiaryDate(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일 ${time}`;
}

export function DiaryDetailPage() {
  const { diaryId } = useParams();
  const [activePage, setActivePage] = useState<"diary" | "memo">("diary");
  const diary = mockDiaries.find((item) => String(item.id) === diaryId);

  if (!diary) {
    return (
      <EmptyState
        title="그림일기를 찾을 수 없어요."
        action={<Button to={ROUTES.diary}>목록으로 돌아가기</Button>}
      />
    );
  }

  const child = mockChildren.find((item) => item.id === diary.childId);

  return (
    <div className="diary-detail-page">
      <header className="diary-detail-heading">
        <Link to={ROUTES.diary} aria-label="그림일기 목록으로 돌아가기">‹</Link>
        <h1>{child?.name ?? "아이"}의 그림일기</h1>
      </header>

      <article className="diary-detail-book-new">
        {diary.memo && (
          <button
            type="button"
            className={`diary-memo-index ${activePage === "memo" ? "is-active" : ""}`}
            aria-pressed={activePage === "memo"}
            onClick={() => setActivePage((current) => current === "memo" ? "diary" : "memo")}
          >
            메모
          </button>
        )}

        <section className="diary-detail-art-side">
          <div className="diary-detail-polaroid">
            <span className="diary-tape" aria-hidden="true" />
            <DiaryArtwork variant={diary.artwork} />
            <strong>{formatDiaryDate(diary.date, diary.time)}</strong>
          </div>
          <span className="diary-pencil" aria-hidden="true">✎</span>
        </section>

        <section className="diary-detail-writing" aria-live="polite">
          {activePage === "memo" && diary.memo ? (
            <div className="diary-memo-paper">
              <span className="diary-paper-clip" aria-hidden="true">⌇</span>
              <p className="diary-page-label">보호자 메모</p>
              <h2>오늘의 마음을 남겨요</h2>
              <p>{diary.memo}</p>
              <span className="memo-decoration" aria-hidden="true">♡ ✦　　✿</span>
            </div>
          ) : (
            <div className="diary-story-paper">
              <p className="diary-page-label">오늘의 그림일기</p>
              <h2>{diary.title}</h2>
              <p>{diary.story}</p>
              <div className="diary-conversation-summary">
                {diary.conversation.map((line, index) => (
                  <p key={`${line.speaker}-${index}`}>
                    <strong>{line.speaker}</strong>
                    <span>{line.text}</span>
                  </p>
                ))}
              </div>
            </div>
          )}
        </section>

        <div className="diary-book-rings" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
      </article>
    </div>
  );
}
