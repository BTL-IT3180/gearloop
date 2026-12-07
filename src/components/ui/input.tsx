import React, { type InputHTMLAttributes, forwardRef, useId } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  fullWidth?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className = "",
      id,
      label,
      helperText,
      error,
      fullWidth = false,
      disabled,
      required,
      type = "text",
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const errorId = error ? `${inputId}-error` : undefined;
    const helperId = helperText ? `${inputId}-helper` : undefined;

    return (
      <div className={`flex flex-col gap-1.5 ${fullWidth ? "w-full" : ""}`}>
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-semibold text-[var(--color-text-main)] select-none flex items-center gap-1"
          >
            <span id={`${inputId}-label`}>{label}</span>
            {required && (
              <span aria-hidden="true" className="text-[var(--color-status-error)] font-bold">
                *
              </span>
            )}
          </label>
        )}

        <input
          ref={ref}
          id={inputId}
          type={type}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error)}
          aria-labelledby={label ? `${inputId}-label` : undefined}
          aria-describedby={errorId ?? helperId}
          className={`h-11 min-w-0 px-3 rounded-lg border bg-[var(--color-bg-surface)] text-sm text-[var(--color-text-main)] transition-colors placeholder:text-[var(--color-text-muted)] focus:outline-hidden focus:ring-2 focus:ring-offset-1 disabled:bg-[var(--color-bg-base)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed ${
            error
              ? "border-[var(--color-status-error)] focus:ring-[var(--color-status-error)]"
              : "border-[var(--color-border-control)] focus:border-[var(--color-status-warning)] focus:ring-[var(--color-status-warning)]"
          } ${className}`}
          {...props}
        />

        {error ? (
          <p id={errorId} className="text-xs text-[var(--color-status-error)] font-medium">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-xs text-[var(--color-text-muted)]">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = "Input";
