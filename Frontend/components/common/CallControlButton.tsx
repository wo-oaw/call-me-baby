import type { ButtonHTMLAttributes, ReactNode } from "react";

type CallControlButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode;
  label: string;
  active?: boolean;
  variant?: "primary" | "danger" | "utility";
};

export function CallControlButton({
  icon,
  label,
  active = true,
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
      <span className="call-control-label">{label}</span>
    </button>
  );
}
