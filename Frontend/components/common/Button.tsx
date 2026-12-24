import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  to?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "soft";
  size?: "small" | "medium" | "large";
};

export function Button({
  children,
  to,
  variant = "primary",
  size = "medium",
  className = "",
  ...props
}: ButtonProps) {
  const classes = `button button-${variant} button-${size} ${className}`.trim();

  if (to) {
    return <Link className={classes} to={to}>{children}</Link>;
  }

  return <button className={classes} type={props.type ?? "button"} {...props}>{children}</button>;
}
