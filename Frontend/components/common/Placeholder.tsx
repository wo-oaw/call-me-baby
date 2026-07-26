type PlaceholderProps = {
  label: string;
  description?: string;
  icon?: string;
  className?: string;
};

export function Placeholder({ label, description, icon = "✦", className = "" }: PlaceholderProps) {
  return (
    <div className={`placeholder ${className}`.trim()} role="img" aria-label={label}>
      <span className="placeholder-icon" aria-hidden="true">{icon}</span>
      <strong>{label}</strong>
      {description && <p>{description}</p>}
    </div>
  );
}
