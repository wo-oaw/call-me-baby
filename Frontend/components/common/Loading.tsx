type LoadingProps = { label?: string };

export function Loading({ label = "내용을 불러오는 중이에요." }: LoadingProps) {
  return (
    <div className="state-card state-loading" role="status" aria-live="polite">
      <span className="loading-dot" aria-hidden="true" />
      <strong>{label}</strong>
    </div>
  );
}
