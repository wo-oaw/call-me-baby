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

const MANUSCRIPT_COLUMNS = 20;
const MANUSCRIPT_MIN_ROWS = 16;

function createManuscriptCells(story: string) {
  const characters = Array.from(story.replace(/\r?\n/g, " "));
  const requiredRows = Math.ceil(characters.length / MANUSCRIPT_COLUMNS);
  const rowCount = Math.max(MANUSCRIPT_MIN_ROWS, requiredRows);

  return Array.from(
    { length: rowCount * MANUSCRIPT_COLUMNS },
    (_, index) => characters[index] ?? " ",
  );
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
  const manuscriptCells = createManuscriptCells(diary.story);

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
              <img
                className="diary-memo-image"
                src="/images/parent-memo-note.png"
                alt=""
                aria-hidden="true"
              />
              <div className="diary-memo-writing">
                <p>{diary.memo}</p>
              </div>
            </div>
          ) : (
            <div className="diary-story-paper">
              <p className="diary-story-accessible">{diary.story}</p>
              <div className="diary-manuscript-grid" aria-hidden="true">
                {manuscriptCells.map((character, index) => (
                  <span key={index}>
                    {character === " " ? "\u00a0" : character}
                  </span>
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
