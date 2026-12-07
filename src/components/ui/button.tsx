import React, { type ButtonHTMLAttributes, forwardRef } from "react";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--color-brand-primary)] text-[var(--color-navy)] hover:bg-[var(--color-brand-hover)] active:bg-[var(--color-brand-active)] focus-visible:ring-[var(--color-status-warning)]",
  secondary:
    "bg-[var(--color-bg-muted)] text-[var(--color-navy-raised)] hover:bg-[var(--color-border-subtle)] active:bg-[var(--color-border-control)] focus-visible:ring-[var(--color-text-muted)]",
  outline:
    "border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-base)] active:bg-[var(--color-bg-muted)] focus-visible:ring-[var(--color-status-warning)]",
  ghost:
    "text-[var(--color-text-main)] hover:bg-[var(--color-bg-base)] active:bg-[var(--color-bg-muted)] focus-visible:ring-[var(--color-text-muted)]",
  danger:
    "bg-[var(--color-status-error)] text-white hover:bg-[var(--color-danger-hover)] active:bg-[var(--color-danger-active)] focus-visible:ring-[var(--color-focus-danger)]",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-9.5 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-base gap-2.5",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className = "",
      variant = "primary",
      size = "md",
      isLoading = false,
      fullWidth = false,
      disabled = false,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading ? "true" : undefined}
        className={`inline-flex items-center justify-center ui-button font-semibold rounded-lg transition-colors cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none ${
          variantStyles[variant]
        } ${sizeStyles[size]} ${fullWidth ? "w-full" : ""} ${className}`}
        {...props}
      >
        {isLoading && (
          <svg
            className="animate-spin -ml-0.5 h-4 w-4 text-current"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
