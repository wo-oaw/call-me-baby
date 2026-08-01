import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  DiaryApiError,
  getDiaryDetail,
  type DiaryDetail,
} from "../api/diaries";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { ErrorState } from "../components/common/ErrorState";
import { Loading } from "../components/common/Loading";
import { DiaryImage } from "../components/diary/DiaryImage";
import { ROUTES } from "../constants/routes";
import diaryPencilCharacters from "../assets/video-call/post-call/character-v2.png";
import {
  diaryBody,
  formatCallDuration,
  formatDiaryDate,
} from "../utils/diaryFormat";

const MANUSCRIPT_COLUMNS = 14;
const MANUSCRIPT_MIN_ROWS = 9;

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
  const { reloadUser } = useAuth();
  const numericDiaryId = Number(diaryId);
  const isValidDiaryId =
    Number.isInteger(numericDiaryId) && numericDiaryId > 0;
  const [activePage, setActivePage] = useState<"diary" | "memo">("diary");
  const [diary, setDiary] = useState<DiaryDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isValidDiaryId) {
      setDiary(null);
      setError(null);
      setIsNotFound(true);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setIsNotFound(false);

    void getDiaryDetail(numericDiaryId, controller.signal)
      .then((result) => {
        setDiary(result);
        setActivePage(
          result.memoContent?.trim() &&
              !result.drawingUrl?.trim() &&
              !result.body?.trim()
            ? "memo"
            : "diary",
        );
      })
      .catch((requestError: unknown) => {
        if (
          requestError instanceof DOMException &&
          requestError.name === "AbortError"
        ) {
          return;
        }
        if (
          requestError instanceof DiaryApiError &&
          requestError.status === 401
        ) {
          void reloadUser();
          return;
        }
        if (
          requestError instanceof DiaryApiError &&
          requestError.status === 404
        ) {
          setIsNotFound(true);
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "그림일기를 불러오지 못했습니다.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [isValidDiaryId, numericDiaryId, reloadKey, reloadUser]);

  if (isLoading) {
    return <Loading label="그림일기를 펼치는 중이에요." />;
  }

  if (isNotFound) {
    return (
      <EmptyState
        title="해당 그림일기를 찾을 수 없어요."
        description="삭제되었거나 접근할 수 없는 그림일기예요."
        action={<Button to={ROUTES.diary}>목록으로 돌아가기</Button>}
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        title="그림일기를 불러오지 못했어요."
        description={error}
        onRetry={() => setReloadKey((current) => current + 1)}
      />
    );
  }

  if (!diary) {
    return (
      <EmptyState
        title="해당 그림일기를 찾을 수 없어요."
        action={<Button to={ROUTES.diary}>목록으로 돌아가기</Button>}
      />
    );
  }

  const storyContent = diary.body?.trim() ?? "";
  const story = diaryBody(diary.body);
  const memo = diary.memoContent?.trim() ?? "";
  const hasDrawing = Boolean(diary.drawingUrl?.trim());
  const isDrawingOnly = hasDrawing && !storyContent && !memo;
  const isMemoOnly = !hasDrawing && Boolean(memo) && !storyContent;
  const isMemoFirst = isMemoOnly;
  const manuscriptCells = createManuscriptCells(story);
  const bookClassName = [
    "diary-detail-book-new",
    isDrawingOnly ? "is-drawing-only" : "",
    isMemoOnly ? "is-memo-only" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="diary-detail-page">
      <header className="diary-detail-heading">
        <Link
          to={ROUTES.diary}
          aria-label="그림일기 목록으로 돌아가기"
        >
          ‹
        </Link>
        <div className="diary-detail-heading-copy">
          <h1>{diary.childName}의 그림일기</h1>
          <p className="diary-detail-call-meta">
            <span>
              {formatDiaryDate(diary.diaryDate, diary.callStartedAt)}
            </span>
            <span>통화 {formatCallDuration(diary.callDurationSeconds)}</span>
          </p>
        </div>
      </header>

      <article className={bookClassName}>
        {!isDrawingOnly && !isMemoFirst && (
          <button
            type="button"
            className={`diary-memo-index ${activePage === "memo" ? "is-active" : ""}`}
            aria-controls="diary-writing-page"
            aria-expanded={activePage === "memo"}
            onClick={() =>
              setActivePage((current) =>
                current === "memo" ? "diary" : "memo")}
          >
            <span aria-hidden="true">♥</span>
            메모
          </button>
        )}

        <section className="diary-detail-art-side">
          <div className="diary-detail-polaroid">
            <span className="diary-tape" aria-hidden="true" />
            <DiaryImage
              alt={`${diary.childName}와 함께 만든 그림일기 그림`}
              src={diary.drawingUrl}
            />
            <strong>
              {formatDiaryDate(diary.diaryDate, diary.callStartedAt)}
            </strong>
          </div>
        </section>

        {!isDrawingOnly && (
          <section
            id="diary-writing-page"
            className="diary-detail-writing"
            aria-live="polite"
          >
            {isMemoFirst || activePage === "memo" ? (
              <div className="diary-memo-paper">
                <img
                  className="diary-memo-image"
                  src="/images/parent-memo-note.png"
                  alt=""
                  aria-hidden="true"
                />
                <div className="diary-memo-writing">
                  <span className="diary-page-label">부모님이 남긴 메모</span>
                  <p className={memo ? "" : "is-empty"}>
                    {memo || "아직 남겨진 메모가 없어요."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="diary-story-paper">
                <p className="diary-story-accessible">{story}</p>
                <div className="diary-manuscript-grid" aria-hidden="true">
                  {manuscriptCells.map((character, index) => (
                    <span key={index}>
                      {character === " " ? "\u00a0" : character}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {!isMemoFirst && activePage === "diary" && (
              <span className="diary-pencil-decoration" aria-hidden="true">
                <span className="diary-pencil-cluster">
                  <i className="diary-color-pencil diary-color-pencil-yellow" />
                  <i className="diary-color-pencil diary-color-pencil-pink" />
                  <i className="diary-color-pencil diary-color-pencil-blue" />
                </span>
                <img
                  className="diary-pencil-character"
                  src={diaryPencilCharacters}
                  alt=""
                />
              </span>
            )}
          </section>
        )}

        <div className="diary-book-rings" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
      </article>
    </div>
  );
}
