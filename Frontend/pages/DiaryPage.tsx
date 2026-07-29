import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getChildren, type Child } from "../api/children";
import { useAuth } from "../auth/AuthContext";
import { DiaryCard } from "../components/common/DiaryCard";
import { EmptyState } from "../components/common/EmptyState";
import { ErrorState } from "../components/common/ErrorState";
import { Loading } from "../components/common/Loading";
import { ROUTES } from "../constants/routes";
import { mockDiaries } from "../data/mockDiaries";

const weekDays = ["일", "월", "화", "수", "목", "금", "토"];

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
  const { status, user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [isLoadingChildren, setIsLoadingChildren] = useState(true);
  const [childrenError, setChildrenError] = useState<string | null>(null);
  const [selectedChildId, setSelectedChildId] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState("2026-07");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const loadChildren = useCallback(async () => {
    if (status !== "authenticated" || !user) return;

    setIsLoadingChildren(true);
    setChildrenError(null);

    try {
      setChildren(await getChildren());
    } catch (error) {
      setChildrenError(
        error instanceof Error
          ? error.message
          : "아이 정보를 불러오지 못했습니다.",
      );
    } finally {
      setIsLoadingChildren(false);
    }
  }, [status, user]);

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  useEffect(() => {
    if (
      status === "authenticated" &&
      !isLoadingChildren &&
      !childrenError &&
      children.length === 0
    ) {
      navigate(ROUTES.children, {
        replace: true,
        state: {
          reason: "NO_REGISTERED_CHILD",
          from: ROUTES.diary,
        },
      });
    }
  }, [
    children.length,
    childrenError,
    isLoadingChildren,
    navigate,
    status,
  ]);

  const registeredChildIds = useMemo(
    () => new Set(children.map((child) => child.id)),
    [children],
  );

  const registeredDiaries = useMemo(
    () => mockDiaries.filter((diary) => registeredChildIds.has(diary.childId)),
    [registeredChildIds],
  );

  const childDiaries = useMemo(
    () => selectedChildId === "all"
      ? registeredDiaries
      : registeredDiaries.filter(
          (diary) => String(diary.childId) === selectedChildId,
        ),
    [registeredDiaries, selectedChildId],
  );

  const availableDates = useMemo(
    () => new Set(childDiaries.map((diary) => diary.date)),
    [childDiaries],
  );

  const diaries = childDiaries
    .filter((diary) => selectedDate ? diary.date === selectedDate : diary.date.startsWith(selectedMonth))
    .sort((first, second) => `${second.date}${second.time}`.localeCompare(`${first.date}${first.time}`));

  const calendarDays = createCalendarDays(selectedMonth);

  const changeMonth = (amount: number) => {
    setSelectedMonth((current) => moveMonth(current, amount));
    setSelectedDate(null);
  };

  const selectDate = (date: string) => {
    setSelectedMonth(date.slice(0, 7));
    setSelectedDate(date);
    setIsCalendarOpen(false);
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
              onClick={() => setSelectedChildId("all")}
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
                onClick={() => setSelectedChildId(String(child.id))}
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
              onClick={() => setIsCalendarOpen((current) => !current)}
            >
              <span>{selectedDate ? formatSelectedDate(selectedDate) : formatMonth(selectedMonth)}</span>
              <span aria-hidden="true">{isCalendarOpen ? "⌃" : "⌄"}</span>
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
                  <button type="button" onClick={() => changeMonth(-1)} aria-label="이전 달">‹</button>
                  <strong>{formatMonth(selectedMonth)}</strong>
                  <button type="button" onClick={() => changeMonth(1)} aria-label="다음 달">›</button>
                </div>
                <div className="diary-calendar-grid diary-calendar-weekdays" aria-hidden="true">
                  {weekDays.map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="diary-calendar-grid">
                  {calendarDays.map((calendarDay) => (
                    <button
                      key={calendarDay.date}
                      type="button"
                      className={[
                        calendarDay.isCurrentMonth ? "" : "is-outside",
                        selectedDate === calendarDay.date ? "is-selected" : "",
                        availableDates.has(calendarDay.date) ? "has-diary" : "",
                      ].join(" ")}
                      onClick={() => selectDate(calendarDay.date)}
                      aria-label={`${formatSelectedDate(calendarDay.date)}${availableDates.has(calendarDay.date) ? ", 그림일기 있음" : ""}`}
                    >
                      {calendarDay.day}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {diaries.length > 0 ? (
          <div className="diary-collection-grid">
            {diaries.map((diary) => (
              <DiaryCard
                key={diary.id}
                diary={diary}
                child={children.find((child) => child.id === diary.childId)}
              />
            ))}
          </div>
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
    </div>
  );
}
