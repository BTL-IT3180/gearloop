import React, { type SelectHTMLAttributes, forwardRef, useId } from "react";

export interface SelectOption {
  label: string;
  value: string | number;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  fullWidth?: boolean;
  options?: readonly SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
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
      options,
      children,
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const errorId = error ? `${selectId}-error` : undefined;
    const helperId = helperText ? `${selectId}-helper` : undefined;

    return (
      <div className={`flex flex-col gap-1.5 ${fullWidth ? "w-full" : ""}`}>
        {label && (
          <label
            htmlFor={selectId}
            className="text-xs font-semibold text-[var(--color-text-main)] select-none flex items-center gap-1"
          >
            <span id={`${selectId}-label`}>{label}</span>
            {required && (
              <span aria-hidden="true" className="text-[var(--color-status-error)] font-bold">
                *
              </span>
            )}
          </label>
        )}

        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            disabled={disabled}
            required={required}
            aria-invalid={Boolean(error)}
            aria-labelledby={label ? `${selectId}-label` : undefined}
            aria-describedby={errorId ?? helperId}
            className={`h-11 w-full appearance-none rounded-lg border bg-[var(--color-bg-surface)] px-3 pr-8 text-sm text-[var(--color-text-main)] transition-colors focus:outline-hidden focus:ring-2 focus:ring-offset-1 disabled:bg-[var(--color-bg-base)] disabled:text-[var(--color-text-muted)] disabled:cursor-not-allowed ${
              error
                ? "border-[var(--color-status-error)] focus:ring-[var(--color-status-error)]"
                : "border-[var(--color-border-control)] focus:border-[var(--color-status-warning)] focus:ring-[var(--color-status-warning)]"
            } ${className}`}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-[var(--color-text-muted)]">
            <svg
              className="h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </div>
        </div>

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

Select.displayName = "Select";
