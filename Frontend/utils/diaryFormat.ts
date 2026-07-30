export const DIARY_TITLE_FALLBACK =
  "AI가 그림일기 제목을 만들고 있어요";
export const DIARY_BODY_FALLBACK =
  "그림일기 내용이 아직 생성되지 않았어요.";

export function diaryTitle(title: string | null) {
  return title?.trim() || DIARY_TITLE_FALLBACK;
}

export function diaryBody(body: string | null) {
  return body?.trim() || DIARY_BODY_FALLBACK;
}

export function formatDiaryDate(
  diaryDate: string,
  callStartedAt?: string | null,
) {
  const [year, month, day] = diaryDate.split("-").map(Number);
  const dateLabel =
    Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)
      ? `${year}년 ${month}월 ${day}일`
      : diaryDate;

  if (!callStartedAt) return dateLabel;
  const startedAt = new Date(callStartedAt);
  if (Number.isNaN(startedAt.getTime())) return dateLabel;

  const timeLabel = new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(startedAt);
  return `${dateLabel} ${timeLabel}`;
}

export function formatCallDuration(durationSeconds: number | null) {
  if (durationSeconds === null || durationSeconds < 0) {
    return "통화 시간 기록 없음";
  }

  const hours = Math.floor(durationSeconds / 3600);
  const minutes = Math.floor((durationSeconds % 3600) / 60);
  const seconds = Math.floor(durationSeconds % 60);
  const parts = [
    hours > 0 ? `${hours}시간` : "",
    minutes > 0 ? `${minutes}분` : "",
    seconds > 0 || (hours === 0 && minutes === 0) ? `${seconds}초` : "",
  ].filter(Boolean);
  return parts.join(" ");
}
