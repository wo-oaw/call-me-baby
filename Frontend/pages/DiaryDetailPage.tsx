import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  deleteDiary,
  deleteDiaryMemo,
  DiaryApiError,
  getDiaryDetail,
  regenerateDiaryBody,
  saveDiaryMemo,
  updateDiaryBody,
  type DiaryDetail,
} from "../api/diaries";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/common/Button";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { EmptyState } from "../components/common/EmptyState";
import { ErrorState } from "../components/common/ErrorState";
import { Loading } from "../components/common/Loading";
import { DiaryImage } from "../components/diary/DiaryImage";
import { ROUTES } from "../constants/routes";
import {
  MAX_DIARY_BODY_LENGTH,
  MAX_MEMO_LENGTH,
} from "../constants/textLimits";
import {
  diaryBody,
  diaryBodyDraft,
  formatCallDuration,
  formatDiaryDate,
} from "../utils/diaryFormat";
import { downloadDiaryDrawingAsPng } from "../utils/diaryDownload";

const MANUSCRIPT_COLUMNS = 14;
const MANUSCRIPT_ROWS_PER_PAGE = 12;
const MANUSCRIPT_PAGE_SIZE = MANUSCRIPT_COLUMNS * MANUSCRIPT_ROWS_PER_PAGE;
const DIARY_REGENERATION_WINDOW_MS = 10 * 60 * 1000;

function createManuscriptPages(story: string) {
  const characters = Array.from(story.replace(/\r?\n/g, " "));
  const pageCount = Math.max(
    1,
    Math.ceil(characters.length / MANUSCRIPT_PAGE_SIZE),
  );

  return Array.from({ length: pageCount }, (_, pageIndex) =>
    Array.from(
      { length: MANUSCRIPT_PAGE_SIZE },
      (_, cellIndex) =>
        characters[pageIndex * MANUSCRIPT_PAGE_SIZE + cellIndex] ?? " ",
    ),
  );
}

export function DiaryDetailPage() {
  const { diaryId } = useParams();
  const navigate = useNavigate();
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
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isRegenerateConfirmOpen, setIsRegenerateConfirmOpen] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenerateError, setRegenerateError] = useState<string | null>(null);
  const [remainingRegenerationAttempts, setRemainingRegenerationAttempts] =
    useState(3);
  const [isRegenerationExpired, setIsRegenerationExpired] = useState(false);
  const [isEditingStory, setIsEditingStory] = useState(false);
  const [storyDraft, setStoryDraft] = useState("");
  const [isSavingStory, setIsSavingStory] = useState(false);
  const [storySaveError, setStorySaveError] = useState<string | null>(null);
  const [storySaveMessage, setStorySaveMessage] = useState<string | null>(null);
  const [storyPageIndex, setStoryPageIndex] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState("");
  const [isEditingMemo, setIsEditingMemo] = useState(false);
  const [isSavingMemo, setIsSavingMemo] = useState(false);
  const [memoSaveError, setMemoSaveError] = useState<string | null>(null);
  const [memoSaveMessage, setMemoSaveMessage] = useState<string | null>(null);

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
        setStoryDraft(
          diaryBodyDraft(result.body).slice(0, MAX_DIARY_BODY_LENGTH),
        );
        setIsEditingStory(false);
        setStorySaveError(null);
        setStorySaveMessage(null);
        setMemoDraft((result.memoContent ?? "").slice(0, MAX_MEMO_LENGTH));
        setIsEditingMemo(false);
        setMemoSaveError(null);
        setMemoSaveMessage(null);
        setRemainingRegenerationAttempts(
          result.remainingRegenerationAttempts,
        );
        setActivePage("diary");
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

  useEffect(() => {
    setStoryPageIndex(0);
  }, [diary?.body]);

  useEffect(() => {
    if (!diary?.callEndedAt) {
      setIsRegenerationExpired(false);
      return;
    }

    const callEndedAt = Date.parse(diary.callEndedAt);
    if (Number.isNaN(callEndedAt)) {
      setIsRegenerationExpired(false);
      return;
    }

    const expiresAt = callEndedAt + DIARY_REGENERATION_WINDOW_MS;
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      setIsRegenerationExpired(true);
      return;
    }

    setIsRegenerationExpired(false);
    const timeoutId = window.setTimeout(
      () => setIsRegenerationExpired(true),
      remainingMs,
    );
    return () => window.clearTimeout(timeoutId);
  }, [diary?.callEndedAt]);

  useEffect(() => {
    if (
      !isValidDiaryId ||
      (diary?.diaryStatus !== "PENDING" &&
        diary?.diaryStatus !== "PROCESSING")
    ) {
      return;
    }

    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout>;
    let pollCount = 0;
    const maxPollCount = 40;

    const pollDiary = () => {
      timeoutId = setTimeout(() => {
        void getDiaryDetail(numericDiaryId, controller.signal)
          .then((result) => {
            if (controller.signal.aborted) return;

            setDiary(result);
            setRemainingRegenerationAttempts(
              result.remainingRegenerationAttempts,
            );
            pollCount += 1;
            if (
              pollCount < maxPollCount &&
              (result.diaryStatus === "PENDING" ||
                result.diaryStatus === "PROCESSING")
            ) {
              pollDiary();
            }
          })
          .catch((requestError: unknown) => {
            if (
              controller.signal.aborted ||
              (requestError instanceof DOMException &&
                requestError.name === "AbortError")
            ) {
              return;
            }

            pollCount += 1;
            if (pollCount < maxPollCount) pollDiary();
          });
      }, 1500);
    };

    pollDiary();

    return () => {
      controller.abort();
      clearTimeout(timeoutId);
    };
  }, [diary?.diaryStatus, isValidDiaryId, numericDiaryId]);

  const removeDiary = async () => {
    if (!isValidDiaryId || isDeleting) return;

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await deleteDiary(numericDiaryId);
      navigate(ROUTES.diary, { replace: true });
    } catch (requestError) {
      setIsDeleteConfirmOpen(false);
      setDeleteError(
        requestError instanceof Error
          ? requestError.message
          : "그림일기를 삭제하지 못했어요.",
      );
      if (
        requestError instanceof DiaryApiError &&
        requestError.status === 401
      ) {
        void reloadUser();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const remakeStory = async () => {
    if (!isValidDiaryId || isRegenerating) return;

    setIsRegenerating(true);
    setRegenerateError(null);

    try {
      const generation = await regenerateDiaryBody(numericDiaryId);
      if (generation.diaryStatus === "FAILED") {
        throw new Error("이야기를 다시 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
      }

      const refreshedDiary = await getDiaryDetail(numericDiaryId);
      setDiary(refreshedDiary);
      setRemainingRegenerationAttempts(
        refreshedDiary.remainingRegenerationAttempts,
      );
      setStoryDraft(
        diaryBodyDraft(refreshedDiary.body).slice(0, MAX_DIARY_BODY_LENGTH),
      );
      setIsEditingStory(false);
      setStorySaveError(null);
      setStorySaveMessage(null);
      setMemoDraft(
        (refreshedDiary.memoContent ?? "").slice(0, MAX_MEMO_LENGTH),
      );
      setIsEditingMemo(false);
      setMemoSaveError(null);
      setMemoSaveMessage(null);
      setActivePage("diary");
      setIsRegenerateConfirmOpen(false);
    } catch (requestError) {
      setIsRegenerateConfirmOpen(false);
      if (
        requestError instanceof DiaryApiError &&
        requestError.code === "DIARY_REGENERATION_LIMIT_EXCEEDED"
      ) {
        setRemainingRegenerationAttempts(0);
      }
      if (
        requestError instanceof DiaryApiError &&
        requestError.code === "DIARY_REGENERATION_EXPIRED"
      ) {
        setIsRegenerationExpired(true);
      }
      setRegenerateError(
        requestError instanceof Error
          ? requestError.message
          : "이야기를 다시 만들지 못했어요.",
      );
      if (
        requestError instanceof DiaryApiError &&
        requestError.status === 401
      ) {
        void reloadUser();
      }
    } finally {
      setIsRegenerating(false);
    }
  };

  const startEditingStory = () => {
    if (!diary || isSavingStory) return;

    setActivePage("diary");
    setStoryDraft(diaryBodyDraft(diary.body).slice(0, MAX_DIARY_BODY_LENGTH));
    setStorySaveError(null);
    setStorySaveMessage(null);
    setIsEditingStory(true);
  };

  const cancelEditingStory = () => {
    if (!diary || isSavingStory) return;

    setStoryDraft(diaryBodyDraft(diary.body).slice(0, MAX_DIARY_BODY_LENGTH));
    setStorySaveError(null);
    setIsEditingStory(false);
  };

  const saveStory = async () => {
    if (!isValidDiaryId || !diary || isSavingStory) return;

    // 서버는 COMPLETED/CONFIRMED/FAILED 상태에서만 수정을 허용한다(INVALID_STATUS_TRANSITION).
    // 재생성 등으로 상태가 바뀐 뒤 저장하면 "허용되지 않는 상태 변경입니다."가 뜨므로 먼저 차단.
    if (
      diary.diaryStatus !== "COMPLETED" &&
      diary.diaryStatus !== "CONFIRMED" &&
      diary.diaryStatus !== "FAILED"
    ) {
      setStorySaveError(
        "일기가 아직 만들어지는 중이라 지금은 수정할 수 없어요. 잠시 후 다시 시도해 주세요.",
      );
      return;
    }

    const nextBody = storyDraft.trim();
    if (!nextBody || nextBody === diaryBodyDraft(diary.body)) return;

    setIsSavingStory(true);
    setStorySaveError(null);
    setStorySaveMessage(null);

    try {
      const updatedDiary = await updateDiaryBody(numericDiaryId, nextBody);
      setDiary(updatedDiary);
      setStoryDraft(
        diaryBodyDraft(updatedDiary.body).slice(0, MAX_DIARY_BODY_LENGTH),
      );
      setIsEditingStory(false);
      setStorySaveMessage("그림일기 내용을 수정했어요.");
    } catch (requestError) {
      if (
        requestError instanceof DiaryApiError &&
        requestError.code === "INVALID_STATUS_TRANSITION"
      ) {
        // 화면의 일기 상태가 서버와 어긋난 경우: 최신 상태로 다시 동기화한다
        setStorySaveError(
          "일기 상태가 바뀌어 지금은 수정할 수 없어요. 최신 내용을 다시 불러올게요.",
        );
        void getDiaryDetail(numericDiaryId)
          .then((refreshedDiary) => {
            setDiary(refreshedDiary);
            setRemainingRegenerationAttempts(
              refreshedDiary.remainingRegenerationAttempts,
            );
          })
          .catch(() => undefined);
      } else {
        setStorySaveError(
          requestError instanceof Error
            ? requestError.message
            : "그림일기 내용을 수정하지 못했어요. 다시 시도해 주세요.",
        );
      }
      if (
        requestError instanceof DiaryApiError &&
        requestError.status === 401
      ) {
        void reloadUser();
      }
    } finally {
      setIsSavingStory(false);
    }
  };

  const startEditingMemo = () => {
    if (!diary || isSavingMemo) return;

    setMemoDraft(diary.memoContent ?? "");
    setMemoSaveError(null);
    setMemoSaveMessage(null);
    setIsEditingMemo(true);
  };

  const updateMemo = async () => {
    if (!isValidDiaryId || !diary || isSavingMemo) return;

    if (memoDraft.length > MAX_MEMO_LENGTH) {
      setMemoSaveError(
        `작성 가능한 글자 수를 초과했어요. (공백 포함 최대 ${MAX_MEMO_LENGTH}자)`,
      );
      return;
    }

    const savedMemo = diary.memoContent ?? "";
    if (memoDraft === savedMemo) {
      setIsEditingMemo(false);
      return;
    }

    setIsSavingMemo(true);
    setMemoSaveError(null);
    setMemoSaveMessage(null);

    try {
      let updatedMemo: string | null;

      if (memoDraft.trim().length === 0) {
        await deleteDiaryMemo(numericDiaryId);
        updatedMemo = null;
      } else {
        const result = await saveDiaryMemo(numericDiaryId, memoDraft);
        updatedMemo = result.memoContent;
      }

      setDiary((current) =>
        current
          ? {
              ...current,
              memoContent: updatedMemo,
              hasMemo: Boolean(updatedMemo?.trim()),
            }
          : current,
      );
      setMemoDraft((updatedMemo ?? "").slice(0, MAX_MEMO_LENGTH));
      setIsEditingMemo(false);
      setMemoSaveMessage("메모를 수정했어요.");
    } catch (requestError) {
      setMemoSaveError(
        requestError instanceof Error
          ? requestError.message
          : "메모를 수정하지 못했어요. 다시 시도해 주세요.",
      );
      if (
        requestError instanceof DiaryApiError &&
        requestError.status === 401
      ) {
        void reloadUser();
      }
    } finally {
      setIsSavingMemo(false);
    }
  };

  const downloadDiary = async () => {
    if (!diary?.drawingUrl || isDownloading) return;

    setIsDownloading(true);
    setDownloadError(null);
    setDownloadMessage(null);

    try {
      const refreshedDiary = await getDiaryDetail(numericDiaryId);
      if (!refreshedDiary.drawingUrl) {
        throw new Error("저장할 그림을 찾지 못했어요.");
      }

      setDiary((current) =>
        current
          ? { ...current, drawingUrl: refreshedDiary.drawingUrl }
          : current,
      );
      await downloadDiaryDrawingAsPng({
        childName: refreshedDiary.childName,
        diaryDate: refreshedDiary.diaryDate,
        drawingUrl: refreshedDiary.drawingUrl,
      });
      setDownloadMessage("함께 그린 그림을 PNG로 저장했어요.");
    } catch (downloadRequestError) {
      setDownloadError(
        downloadRequestError instanceof Error
          ? downloadRequestError.message
          : "그림을 저장하지 못했어요. 다시 시도해 주세요.",
      );
      if (
        downloadRequestError instanceof DiaryApiError &&
        downloadRequestError.status === 401
      ) {
        void reloadUser();
      }
    } finally {
      setIsDownloading(false);
    }
  };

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

  const story = diaryBody(diary.body, diary.diaryStatus === "FAILED");
  const savedMemo = diary.memoContent ?? "";
  const isMemoOverLimit = memoDraft.length > MAX_MEMO_LENGTH;
  const canRegenerateStory =
    diary.diaryStatus === "COMPLETED" &&
    remainingRegenerationAttempts > 0 &&
    !isRegenerationExpired;
  const canEditStory =
    diary.diaryStatus === "COMPLETED" ||
    diary.diaryStatus === "CONFIRMED" ||
    diary.diaryStatus === "FAILED";
  const isStoryDirty = storyDraft.trim() !== diaryBodyDraft(diary.body);
  const manuscriptPages = createManuscriptPages(story);
  const manuscriptCells = manuscriptPages[storyPageIndex] ?? manuscriptPages[0];
  const regenerationHint = isRegenerationExpired
    ? "통화 종료 후 시간이 지나 이야기를 다시 만들 수 없어요."
    : remainingRegenerationAttempts === 3
      ? "이야기는 최대 3회까지 다시 만들 수 있어요."
      : remainingRegenerationAttempts > 0
        ? `이야기는 ${remainingRegenerationAttempts}회 더 다시 만들 수 있어요.`
        : "이야기를 다시 만들 수 있는 횟수를 모두 사용했어요.";

  return (
    <div className="diary-detail-page">
      <header className="diary-detail-heading">
        <Link
          className="diary-detail-back"
          to={ROUTES.diary}
          aria-label="그림일기 목록으로 돌아가기"
        >
          <span aria-hidden="true" />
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
        <div className="diary-detail-actions">
          <div className="diary-detail-action-buttons">
            <button
              type="button"
              className="diary-detail-regenerate"
              disabled={
                !canRegenerateStory ||
                isEditingStory ||
                isSavingStory ||
                isRegenerating ||
                isDeleting ||
                isDownloading
              }
              onClick={() => {
                setRegenerateError(null);
                setStorySaveMessage(null);
                setIsRegenerateConfirmOpen(true);
              }}
            >
              {isRegenerating ? "이야기 만드는 중..." : "이야기 다시 만들기"}
            </button>
            <button
              type="button"
              className="diary-detail-edit"
              disabled={
                !canEditStory ||
                isSavingStory ||
                isRegenerating ||
                isDeleting ||
                isDownloading
              }
              onClick={isEditingStory ? cancelEditingStory : startEditingStory}
            >
              {isEditingStory ? "수정 취소" : "내용 수정"}
            </button>
            <button
              type="button"
              className="diary-detail-delete"
              disabled={
                isDeleting ||
                isRegenerating ||
                isSavingStory ||
                isDownloading
              }
              onClick={() => {
                setDeleteError(null);
                setIsDeleteConfirmOpen(true);
              }}
            >
              삭제하기
            </button>
          </div>
          {diary.diaryStatus !== "FAILED" && (
            <p className="diary-detail-regenerate-hint" aria-live="polite">
              {regenerationHint}
            </p>
          )}
          {(deleteError || regenerateError || storySaveMessage) && (
            <p
              className={`diary-detail-action-feedback ${
                deleteError || regenerateError ? "is-error" : ""
              }`}
              role={deleteError || regenerateError ? "alert" : "status"}
              aria-live="polite"
            >
              {deleteError ?? regenerateError ?? storySaveMessage}
            </p>
          )}
        </div>
      </header>

      <article className="diary-detail-book-new">
        <button
          type="button"
          className={`diary-memo-index ${activePage === "memo" ? "is-active" : ""}`}
          aria-controls="diary-writing-page"
          aria-expanded={activePage === "memo"}
          onClick={() => {
            if (activePage === "memo") {
              setMemoDraft(savedMemo);
              setIsEditingMemo(false);
              setMemoSaveError(null);
              setMemoSaveMessage(null);
            }
            setActivePage((current) =>
              current === "memo" ? "diary" : "memo");
          }}
        >
          <span aria-hidden="true">♥</span>
          메모
        </button>

        <section className="diary-detail-art-side">
          <div className="diary-detail-polaroid">
            <span className="diary-tape" aria-hidden="true" />
            <DiaryImage
              alt={`${diary.childName}와 함께 만든 그림일기 그림`}
              src={diary.drawingUrl}
            />
            <div className="diary-detail-polaroid-footer">
              <strong>
                {formatDiaryDate(diary.diaryDate, diary.callStartedAt)}
              </strong>
              <button
                type="button"
                className="diary-drawing-download"
                disabled={!diary.drawingUrl || isDownloading}
                aria-label={
                  isDownloading
                    ? "함께 그린 그림 저장 중"
                    : "함께 그린 그림을 PNG로 저장"
                }
                title="그림 PNG 저장"
                onClick={() => void downloadDiary()}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 18v2h14v-2" />
                </svg>
              </button>
            </div>
            {(downloadError || downloadMessage) && (
              <p
                className={`diary-drawing-download-feedback ${
                  downloadError ? "is-error" : ""
                }`}
                role={downloadError ? "alert" : "status"}
                aria-live="polite"
              >
                {downloadError ?? downloadMessage}
              </p>
            )}
          </div>
        </section>

        <section
          id="diary-writing-page"
          className="diary-detail-writing"
          aria-live="polite"
        >
            {activePage === "memo" ? (
              <div className="diary-memo-paper">
                <img
                  className="diary-memo-image"
                  src="/images/parent-memo-note.png"
                  alt=""
                  aria-hidden="true"
                  width={541}
                  height={461}
                />
                <div
                  className={`diary-memo-writing ${isEditingMemo ? "is-editing" : ""}`}
                >
                  <p className="diary-page-label">
                    부모님이 남긴 메모
                  </p>
                  {isEditingMemo ? (
                    <textarea
                      aria-describedby={
                        isMemoOverLimit
                          ? "diary-memo-count diary-memo-limit-error"
                          : "diary-memo-count"
                      }
                      aria-invalid={isMemoOverLimit}
                      aria-label="부모님이 남긴 메모 수정"
                      id="diary-memo-content"
                      name="memoContent"
                      value={memoDraft}
                      placeholder="오늘의 기억을 남겨 주세요…"
                      autoComplete="off"
                      autoFocus
                      onChange={(event) => {
                        setMemoDraft(event.target.value);
                        setMemoSaveError(null);
                        setMemoSaveMessage(null);
                      }}
                    />
                  ) : (
                    <div
                      className={`diary-memo-content ${savedMemo ? "" : "is-empty"}`}
                      role="textbox"
                      aria-label="부모님이 남긴 메모"
                      aria-readonly="true"
                      tabIndex={0}
                    >
                      {savedMemo || "오늘의 기억을 남겨 주세요…"}
                    </div>
                  )}
                  <div className="diary-memo-controls">
                    <div className="diary-memo-controls-row">
                      {isEditingMemo && (
                        <span
                          id="diary-memo-count"
                          className={`diary-memo-count ${isMemoOverLimit ? "is-error" : ""}`}
                          aria-live="polite"
                        >
                          {memoDraft.length} / {MAX_MEMO_LENGTH}자
                        </span>
                      )}
                      <button
                        type="button"
                        className={`diary-memo-save ${isEditingMemo ? "is-editing" : ""}`}
                        disabled={isSavingMemo || (isEditingMemo && isMemoOverLimit)}
                        onClick={() => {
                          if (isEditingMemo) {
                            void updateMemo();
                            return;
                          }
                          startEditingMemo();
                        }}
                      >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          {isEditingMemo ? (
                            <path d="M4 10.5 8 14.5 16 5.5" />
                          ) : (
                            <path d="m4 14.5.8-3.4 7.8-7.8a1.7 1.7 0 0 1 2.4 0l1.7 1.7a1.7 1.7 0 0 1 0 2.4l-7.8 7.8-3.4.8.5-1.5Z" />
                          )}
                        </svg>
                        {isSavingMemo
                          ? "저장 중…"
                          : isEditingMemo
                            ? "저장하기"
                            : "수정하기"}
                      </button>
                    </div>
                    {(memoSaveError || memoSaveMessage || isMemoOverLimit) && (
                      <p
                        id={isMemoOverLimit ? "diary-memo-limit-error" : undefined}
                        className={memoSaveError || isMemoOverLimit ? "is-error" : ""}
                        role={memoSaveError || isMemoOverLimit ? "alert" : "status"}
                        aria-live="polite"
                      >
                        {isMemoOverLimit
                          ? `작성 가능한 글자 수를 초과했어요. (공백 포함 최대 ${MAX_MEMO_LENGTH}자)`
                          : memoSaveError ?? memoSaveMessage}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="diary-story-content">
                {isEditingStory ? (
                  <form
                    className="diary-story-editor"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveStory();
                    }}
                  >
                    <label htmlFor="diary-story-body">그림일기 내용 수정</label>
                    {/* maxLength 속성은 스펙상 줄바꿈을 CRLF 2글자로 세서 엔터가 많으면
                        카운터(LF 기준)보다 먼저 입력이 막힌다. 길이 제한은 onChange의
                        slice가 담당하므로 속성은 사용하지 않는다. */}
                    <textarea
                      aria-describedby="diary-story-count"
                      id="diary-story-body"
                      name="body"
                      value={storyDraft}
                      autoFocus
                      onChange={(event) => {
                        setStoryDraft(
                          event.target.value.slice(0, MAX_DIARY_BODY_LENGTH),
                        );
                        setStorySaveError(null);
                      }}
                    />
                    <div className="diary-story-editor-footer">
                      <span id="diary-story-count">
                        {storyDraft.length} / {MAX_DIARY_BODY_LENGTH}자
                      </span>
                      <div>
                        <button
                          type="button"
                          className="diary-story-cancel"
                          disabled={isSavingStory}
                          onClick={cancelEditingStory}
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          className="diary-story-save"
                          disabled={!canEditStory || !storyDraft.trim() || !isStoryDirty || isSavingStory}
                        >
                          {isSavingStory ? "저장 중..." : "저장하기"}
                        </button>
                      </div>
                    </div>
                    {storySaveError && (
                      <p className="diary-story-save-error" role="alert">
                        {storySaveError}
                      </p>
                    )}
                  </form>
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
                    {manuscriptPages.length > 1 && (
                      <nav
                        className="diary-story-pagination"
                        aria-label="그림일기 이야기 페이지"
                      >
                        <button
                          type="button"
                          disabled={storyPageIndex === 0}
                          aria-label="이전 이야기 페이지"
                          onClick={() =>
                            setStoryPageIndex((current) => Math.max(0, current - 1))}
                        >
                          ‹
                        </button>
                        <span aria-live="polite">
                          {storyPageIndex + 1} / {manuscriptPages.length}
                        </span>
                        <button
                          type="button"
                          disabled={storyPageIndex === manuscriptPages.length - 1}
                          aria-label="다음 이야기 페이지"
                          onClick={() =>
                            setStoryPageIndex((current) =>
                              Math.min(manuscriptPages.length - 1, current + 1))}
                        >
                          ›
                        </button>
                      </nav>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

        <div className="diary-book-rings" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
      </article>

      <ConfirmModal
        open={isRegenerateConfirmOpen}
        title="이야기를 다시 만들까요?"
        description={`${regenerationHint} 현재 이야기는 새로 만든 이야기로 바뀌며 되돌릴 수 없어요.`}
        confirmLabel={isRegenerating ? "만드는 중..." : "다시 만들기"}
        pending={isRegenerating}
        onCancel={() => {
          if (!isRegenerating) setIsRegenerateConfirmOpen(false);
        }}
        onConfirm={() => void remakeStory()}
      />

      <ConfirmModal
        open={isDeleteConfirmOpen}
        title="이 그림일기를 삭제할까요?"
        description="삭제한 그림일기는 다시 복구할 수 없어요."
        confirmLabel={isDeleting ? "삭제 중..." : "삭제"}
        pending={isDeleting}
        onCancel={() => {
          if (!isDeleting) setIsDeleteConfirmOpen(false);
        }}
        onConfirm={() => void removeDiary()}
      />
    </div>
  );
}
