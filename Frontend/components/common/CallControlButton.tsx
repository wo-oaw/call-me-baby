import type { ButtonHTMLAttributes, ReactNode } from "react";

type CallControlButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  label: string;
  active?: boolean;
  hideLabel?: boolean;
  tooltip?: string;
  variant?: "primary" | "danger" | "utility";
};

export function CallControlButton({
  icon,
  label,
  active = true,
  hideLabel = false,
  tooltip,
  variant = "primary",
  className = "",
  ...props
}: CallControlButtonProps) {
  const classes = [
    "call-control-button",
    `call-control-button-${variant}`,
    active ? "is-active" : "is-off",
    className,
  ].filter(Boolean).join(" ");

  return (
    <button
      {...props}
      className={classes}
      type={props.type ?? "button"}
      aria-label={props["aria-label"] ?? label}
    >
      <span className="call-control-icon" aria-hidden="true">{icon}</span>
      {!hideLabel && <span className="call-control-label">{label}</span>}
      {tooltip && (
        <span className="call-control-tooltip" aria-hidden="true" role="tooltip">
          {tooltip}
        </span>
      )}
    </button>
  );
}
