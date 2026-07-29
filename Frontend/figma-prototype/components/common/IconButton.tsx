import type { ButtonHTMLAttributes } from "react";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  iconSrc: string;
  label: string;
}

export function IconButton({ iconSrc, label, className = "", ...buttonProps }: IconButtonProps) {
  return (
    <button
      className={`icon-button ${className}`.trim()}
      type="button"
      aria-label={label}
      {...buttonProps}
    >
      <img src={iconSrc} alt="" aria-hidden="true" />
    </button>
  );
}
