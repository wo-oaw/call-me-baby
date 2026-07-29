type LoadingDotsProps = {
  className?: string;
};

export function LoadingDots({ className = "" }: LoadingDotsProps) {
  return (
    <span
      className={["loading-dots", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <span className="loading-dots-dot" />
      <span className="loading-dots-dot" />
      <span className="loading-dots-dot" />
    </span>
  );
}
