import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { getChildren, type Child } from "../api/children";
import {
  deleteDiary,
  DiaryApiError,
  getAllDiaries,
  type DiarySummary,
} from "../api/diaries";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/common/Button";
import { ConfirmModal } from "../components/common/ConfirmModal";
import { DiaryCard } from "../components/common/DiaryCard";
import { EmptyState } from "../components/common/EmptyState";
import { ErrorState } from "../components/common/ErrorState";
import { Loading } from "../components/common/Loading";
import { FIGMA_ASSETS } from "../constants/figmaAssets";
import { ROUTES } from "../constants/routes";

const weekDays = ["일", "월", "화", "수", "목", "금", "토"];
const monthOptions = Array.from({ length: 12 }, (_, index) => index + 1);
const DIARY_FILTER_LOOKBACK_YEARS = 10;

function toDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatMonth(monthValue: string) {
  const [year, month] = monthValue.split("-").map(Number);
  return `${year}년 ${month}월`;
}

function formatSelectedDate(dateValue: string) {
  const [year, month, day] = dateValue.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

function moveMonth(monthValue: string, amount: number) {
  const [year, month] = monthValue.split("-").map(Number);
  const target = new Date(year, month - 1 + amount, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}`;
}

function createCalendarDays(monthValue: string) {
  const [year, month] = monthValue.split("-").map(Number);
  const firstDay = new Date(year, month - 1, 1).getDay();
  const lastDate = new Date(year, month, 0).getDate();

  return Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1;
    const date = new Date(year, month - 1, day);
    return {
      date: toDateValue(date),
      day: date.getDate(),
      isCurrentMonth: day >= 1 && day <= lastDate,
    };
  });
}

export function DiaryPage() {
  const navigate = useNavigate();
  const { reloadUser, status, user } = useAuth();
  const currentDate = new Date();
  const today = toDateValue(currentDate);
  const earliestSelectableDate = new Date(
    currentDate.getFullYear() - DIARY_FILTER_LOOKBACK_YEARS,
    currentDate.getMonth(),
    currentDate.getDate(),
  );
  const firstSelectableDate = toDateValue(earliestSelectableDate);
  const firstSelectableMonth = firstSelectableDate.slice(0, 7);
  const lastSelectableMonth = today.slice(0, 7);
  const currentYear = currentDate.getFullYear();
  const firstSelectableYear = earliestSelectableDate.getFullYear();
  const [children, setChildren] = useState<Child[]>([]);
  const [isLoadingChildren, setIsLoadingChildren] = useState(true);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [diaryItems, setDiaryItems] = useState<DiarySummary[]>([]);
  const [isLoadingDiaries, setIsLoadingDiaries] = useState(true);
  const [diariesError, setDiariesError] = useState<string | null>(null);
  const [diaryReloadKey, setDiaryReloadKey] = useState(0);
  const [selectedChildId, setSelectedChildId] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState(
    () => toDateValue(new Date()).slice(0, 7),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isYearMonthPickerOpen, setIsYearMonthPickerOpen] =
    useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedDiaryIds, setSelectedDiaryIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const hasInitializedMonthRef = useRef(false);

  const loadChildren = useCallback(async () => {
    if (status !== "authenticated" || !user) return;

    setIsLoadingChildren(true);
    setChildrenError(null);

    try {
      const result = await getChildren();

      if (result.length === 0) {
        navigate(ROUTES.children, {
          replace: true,
          state: {
            reason: "NO_REGISTERED_CHILD",
            from: ROUTES.diary,
          },
        });
        return;
      }

      setChildren(result);
    } catch (error) {
      setChildrenError(
        error instanceof Error
          ? error.message
          : "아이 정보를 불러오지 못했습니다.",
      );
    } finally {
      setIsLoadingChildren(false);
    }
  }, [navigate, status, user]);

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  useEffect(() => {
    if (status !== "authenticated" || !user) return;

    const controller = new AbortController();
    const childId =
      selectedChildId === "all" ? undefined : Number(selectedChildId);

    setIsLoadingDiaries(true);
    setDiariesError(null);

    void getAllDiaries({ childId }, controller.signal)
      .then((result) => {
        setDiaryItems(result);
        if (!hasInitializedMonthRef.current && result.length > 0) {
          const newestDiary = [...result].sort((first, second) =>
            second.diaryDate.localeCompare(first.diaryDate))[0];
          const newestDiaryMonth = newestDiary.diaryDate.slice(0, 7);
          setSelectedMonth(
            newestDiaryMonth < firstSelectableMonth
              ? firstSelectableMonth
              : newestDiaryMonth > lastSelectableMonth
                ? lastSelectableMonth
                : newestDiaryMonth,
          );
          hasInitializedMonthRef.current = true;
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (error instanceof DiaryApiError && error.status === 401) {
          void reloadUser();
          return;
        }
        setDiariesError(
          error instanceof Error
            ? error.message
            : "그림일기를 불러오지 못했습니다.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingDiaries(false);
      });

    return () => controller.abort();
  }, [
    diaryReloadKey,
    firstSelectableMonth,
    lastSelectableMonth,
    reloadUser,
    selectedChildId,
    status,
    user,
  ]);

  const availableDates = useMemo(
    () => new Set(diaryItems.map((diary) => diary.diaryDate)),
    [diaryItems],
  );
  const yearOptions = useMemo(() => {
    return Array.from(
      { length: currentYear - firstSelectableYear + 1 },
      (_, index) => firstSelectableYear + index,
    );
  }, [currentYear, firstSelectableYear]);

  const diaries = useMemo(
    () => diaryItems
      .filter((diary) =>
        selectedDate
          ? diary.diaryDate === selectedDate
          : diary.diaryDate.startsWith(selectedMonth))
      .sort((first, second) => {
        const dateOrder = second.diaryDate.localeCompare(first.diaryDate);
        if (dateOrder !== 0) return dateOrder;
        return second.id - first.id;
      }),
    [diaryItems, selectedDate, selectedMonth],
  );

  useEffect(() => {
    const visibleDiaryIds = new Set(diaries.map((diary) => diary.id));
    setSelectedDiaryIds((current) => {
      const next = new Set(
        [...current].filter((diaryId) => visibleDiaryIds.has(diaryId)),
      );
      return next.size === current.size ? current : next;
    });
  }, [diaries]);

  const calendarDays = createCalendarDays(selectedMonth);
  const canMoveToPreviousMonth = selectedMonth > firstSelectableMonth;
  const canMoveToNextMonth = selectedMonth < lastSelectableMonth;

  const changeMonth = (amount: number) => {
    setSelectedMonth((current) => {
      const target = moveMonth(current, amount);
      if (target < firstSelectableMonth) return firstSelectableMonth;
      if (target > lastSelectableMonth) return lastSelectableMonth;
      return target;
    });
    setSelectedDate(null);
    setIsYearMonthPickerOpen(false);
  };

  const selectYearMonth = (year: number, month: number) => {
    const target = `${year}-${String(month).padStart(2, "0")}`;
    setSelectedMonth(
      target < firstSelectableMonth
        ? firstSelectableMonth
        : target > lastSelectableMonth
          ? lastSelectableMonth
          : target,
    );
    setSelectedDate(null);
  };

  const moveToToday = () => {
    setSelectedMonth(today.slice(0, 7));
    setSelectedDate(null);
    setIsYearMonthPickerOpen(false);
  };

  const selectDate = (date: string) => {
    if (date < firstSelectableDate || date > today) return;
    setSelectedMonth(date.slice(0, 7));
    setSelectedDate(date);
    setIsCalendarOpen(false);
  };

  const startSelection = () => {
    setIsSelectionMode(true);
    setSelectedDiaryIds(new Set());
    setSelectionError(null);
    setIsCalendarOpen(false);
    setIsYearMonthPickerOpen(false);
  };

  const cancelSelection = () => {
    if (isDeleting) return;
    setIsSelectionMode(false);
    setSelectedDiaryIds(new Set());
    setSelectionError(null);
    setIsDeleteConfirmOpen(false);
  };

  const toggleDiarySelection = (diaryId: number) => {
    setSelectedDiaryIds((current) => {
      const next = new Set(current);
      if (next.has(diaryId)) next.delete(diaryId);
      else next.add(diaryId);
      return next;
    });
    setSelectionError(null);
  };

  const removeSelectedDiaries = async () => {
    if (selectedDiaryIds.size === 0 || isDeleting) return;

    const diaryIds = [...selectedDiaryIds];
    setIsDeleting(true);
    setSelectionError(null);

    const results = await Promise.allSettled(
      diaryIds.map((selectedDiaryId) => deleteDiary(selectedDiaryId)),
    );
    const deletedDiaryIds = new Set(
      diaryIds.filter((_, index) => results[index].status === "fulfilled"),
    );
    const failures = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    if (deletedDiaryIds.size > 0) {
      setDiaryItems((current) =>
        current.filter((diary) => !deletedDiaryIds.has(diary.id)));
    }

    setIsDeleteConfirmOpen(false);
    setIsDeleting(false);

    if (failures.length === 0) {
      setIsSelectionMode(false);
      setSelectedDiaryIds(new Set());
      return;
    }

    setSelectedDiaryIds(new Set(
      diaryIds.filter((diaryId) => !deletedDiaryIds.has(diaryId)),
    ));
    setSelectionError(
      deletedDiaryIds.size > 0
        ? `${failures.length}개의 그림일기를 삭제하지 못했어요. 다시 시도해 주세요.`
        : "선택한 그림일기를 삭제하지 못했어요. 다시 시도해 주세요.",
    );

    if (failures.some(({ reason }) =>
      reason instanceof DiaryApiError && reason.status === 401)) {
      void reloadUser();
    }
  };

  if (isLoadingChildren) {
    return <Loading label="등록된 아이 정보를 불러오는 중이에요." />;
  }

  if (childrenError) {
    return (
      <ErrorState
        title="아이 정보를 불러오지 못했어요."
        description={childrenError}
        onRetry={() => void loadChildren()}
      />
    );
  }

  if (children.length === 0) {
    return <Loading label="아이관리 페이지로 이동하는 중이에요." />;
  }

  return (
    <div className="diary-flow-page">
      <section className="diary-collection" aria-labelledby="diary-collection-title">
        <header className="diary-collection-heading">
          <h1 id="diary-collection-title">우리 아이의 그림일기</h1>
          <p>아이와 함께 만든 그림과 이야기를 날짜별로 모아보세요.</p>
        </header>

        <div className="diary-filter-row">
          <div className="diary-child-filter" aria-label="아이별 필터">
            <button
              type="button"
              className={selectedChildId === "all" ? "is-selected" : ""}
              aria-pressed={selectedChildId === "all"}
              onClick={() => {
                setSelectedChildId("all");
                setSelectedDate(null);
              }}
            >
              <span aria-hidden="true">모두</span>
              <small>전체</small>
            </button>
            {children.map((child) => (
              <button
                key={child.id}
                type="button"
                className={selectedChildId === String(child.id) ? "is-selected" : ""}
                aria-pressed={selectedChildId === String(child.id)}
                onClick={() => {
                  setSelectedChildId(String(child.id));
                  setSelectedDate(null);
                }}
              >
                <span aria-hidden="true">
                  {child.profileImage ? (
                    <img src={child.profileImage} alt="" />
                  ) : (
                    child.name.slice(0, 1)
                  )}
                </span>
                <small>{child.name}</small>
              </button>
            ))}
          </div>

          <div className="diary-date-filter">
            <button
              type="button"
              className="diary-month-button"
              aria-expanded={isCalendarOpen}
              onClick={() => {
                setIsCalendarOpen((current) => !current);
                setIsYearMonthPickerOpen(false);
              }}
            >
              <span>{selectedDate ? formatSelectedDate(selectedDate) : formatMonth(selectedMonth)}</span>
              <span
                className={`diary-month-chevron ${isCalendarOpen ? "is-open" : ""}`}
                aria-hidden="true"
              />
            </button>

            {selectedDate && (
              <button
                type="button"
                className="diary-filter-reset"
                onClick={() => setSelectedDate(null)}
              >
                날짜 선택 해제
              </button>
            )}

            {isCalendarOpen && (
              <div className="diary-calendar" role="dialog" aria-label="그림일기 날짜 선택">
                <div className="diary-calendar-heading">
                  <button
                    type="button"
                    disabled={!canMoveToPreviousMonth}
                    onClick={() => changeMonth(-1)}
                    aria-label="이전 달"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="diary-calendar-month-picker-button"
                    aria-expanded={isYearMonthPickerOpen}
                    onClick={() =>
                      setIsYearMonthPickerOpen((current) => !current)}
                  >
                    <strong>{formatMonth(selectedMonth)}</strong>
                    <span aria-hidden="true">▾</span>
                  </button>
                  <button
                    type="button"
                    disabled={!canMoveToNextMonth}
                    onClick={() => changeMonth(1)}
                    aria-label="다음 달"
                  >
                    ›
                  </button>
                  <button
                    type="button"
                    className="diary-calendar-today-button"
                    onClick={moveToToday}
                  >
                    오늘
                  </button>
                </div>
                {isYearMonthPickerOpen && (
                  <div className="diary-year-month-picker">
                    <label>
                      <span>년도</span>
                      <select
                        aria-label="년도 선택"
                        value={selectedMonth.slice(0, 4)}
                        onChange={(event) =>
                          selectYearMonth(
                            Number(event.target.value),
                            Number(selectedMonth.slice(5, 7)),
                          )}
                      >
                        {yearOptions.map((year) => (
                          <option key={year} value={year}>
                            {year}년
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>월</span>
                      <select
                        aria-label="월 선택"
                        value={Number(selectedMonth.slice(5, 7))}
                        onChange={(event) =>
                          selectYearMonth(
                            Number(selectedMonth.slice(0, 4)),
                            Number(event.target.value),
                          )}
                      >
                        {monthOptions.map((month) => (
                          <option
                            key={month}
                            value={month}
                            disabled={(() => {
                              const monthValue = `${selectedMonth.slice(0, 4)}-${String(month).padStart(2, "0")}`;
                              return monthValue < firstSelectableMonth || monthValue > lastSelectableMonth;
                            })()}
                          >
                            {month}월
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsYearMonthPickerOpen(false)}
                    >
                      선택 완료
                    </button>
                  </div>
                )}
                <div className="diary-calendar-grid diary-calendar-weekdays" aria-hidden="true">
                  {weekDays.map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="diary-calendar-grid">
                  {calendarDays.map((calendarDay) => {
                    const isSelectable =
                      calendarDay.date >= firstSelectableDate &&
                      calendarDay.date <= today;
                    return (
                      <button
                        key={calendarDay.date}
                        type="button"
                        className={[
                          calendarDay.isCurrentMonth ? "" : "is-outside",
                          selectedDate === calendarDay.date ? "is-selected" : "",
                          calendarDay.date === today ? "is-today" : "",
                          availableDates.has(calendarDay.date) ? "has-diary" : "",
                          isSelectable ? "" : "is-disabled",
                        ].join(" ")}
                        disabled={!isSelectable}
                        onClick={() => selectDate(calendarDay.date)}
                        aria-label={`${formatSelectedDate(calendarDay.date)}${availableDates.has(calendarDay.date) ? ", 그림일기 있음" : ""}`}
                      >
                        {calendarDay.day}
                      </button>
                    );
                  })}
                </div>
                <p className="diary-calendar-range-hint">
                  오늘부터 최근 10년 내 날짜만 선택할 수 있어요.
                </p>
              </div>
            )}
          </div>

          <div className="diary-selection-actions">
            {isSelectionMode ? (
              <>
                <button
                  type="button"
                  className="diary-selection-cancel"
                  disabled={isDeleting}
                  onClick={cancelSelection}
                >
                  선택취소
                </button>
                <button
                  type="button"
                  className="diary-selection-delete"
                  disabled={selectedDiaryIds.size === 0 || isDeleting}
                  onClick={() => setIsDeleteConfirmOpen(true)}
                >
                  {isDeleting
                    ? "삭제 중..."
                    : `삭제하기${selectedDiaryIds.size > 0 ? ` (${selectedDiaryIds.size})` : ""}`}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="diary-selection-start"
                disabled={diaries.length === 0 || isLoadingDiaries}
                onClick={startSelection}
              >
                선택하기
              </button>
            )}
            {selectionError && (
              <p className="diary-selection-error" role="alert">
                {selectionError}
              </p>
            )}
          </div>
        </div>

        {isLoadingDiaries ? (
          <Loading label="그림일기를 불러오는 중이에요." />
        ) : diariesError ? (
          <ErrorState
            title="그림일기를 불러오지 못했어요."
            description={diariesError}
            onRetry={() => setDiaryReloadKey((current) => current + 1)}
          />
        ) : diaries.length > 0 ? (
          <div className="diary-collection-grid">
            {diaries.map((diary) => (
              <DiaryCard
                key={diary.id}
                diary={diary}
                child={children.find((child) => child.id === diary.childId)}
                isSelectionMode={isSelectionMode}
                isSelected={selectedDiaryIds.has(diary.id)}
                onSelect={toggleDiarySelection}
              />
            ))}
          </div>
        ) : diaryItems.length === 0 ? (
          <section
            className="diary-empty-card"
            aria-labelledby="diary-empty-title"
          >
            <img
              className="diary-empty-illustration"
              src={FIGMA_ASSETS.childrenEmptyIllustration}
              alt="영상통화 화면에서 함께 그림을 그리고 있는 여우와 토끼"
            />
            <h2 id="diary-empty-title">아직 저장된 그림일기가 없어요</h2>
            <p>영상통화를 하고 첫 그림일기를 만들어보세요!</p>
            <Button
              className="diary-empty-action"
              to={ROUTES.call}
              size="large"
            >
              영상통화 하기
            </Button>
          </section>
        ) : (
          <EmptyState
            title="선택한 날짜에는 그림일기가 없어요."
            description="다른 아이나 날짜를 선택해보세요."
          />
        )}
      </section>

      <button
        type="button"
        className="diary-scroll-top"
        aria-label="페이지 위로 이동"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      >
        ↑
      </button>

      <ConfirmModal
        open={isDeleteConfirmOpen}
        title={`선택한 그림일기 ${selectedDiaryIds.size}개를 삭제할까요?`}
        description="삭제한 그림일기는 다시 복구할 수 없어요."
        confirmLabel={isDeleting ? "삭제 중..." : "삭제"}
        pending={isDeleting}
        onCancel={() => {
          if (!isDeleting) setIsDeleteConfirmOpen(false);
        }}
        onConfirm={() => void removeSelectedDiaries()}
      />
    </div>
  );
}
