import type { ReactNode } from "react";

type EmptyStateProps = { title: string; description?: string; action?: ReactNode };

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="state-card state-empty">
      <span className="state-emoji" aria-hidden="true">✦</span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action && <div className="state-action">{action}</div>}
    </div>
  );
}
