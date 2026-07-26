type ErrorStateProps = { title?: string; description?: string; onRetry?: () => void };

export function ErrorState({
  title = "잠시 문제가 생겼어요.",
  description = "잠깐 후 다시 시도해 주세요.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="state-card state-error" role="alert">
      <span className="state-emoji" aria-hidden="true">!</span>
      <strong>{title}</strong>
      <p>{description}</p>
      {onRetry && <button className="text-button" type="button" onClick={onRetry}>다시 시도</button>}
    </div>
  );
}
