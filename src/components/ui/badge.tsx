import React, { type HTMLAttributes } from "react";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "info";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default:
    "bg-[var(--color-bg-muted)] text-[var(--color-navy-raised)] border-[var(--color-border-subtle)]",
  success:
    "bg-[var(--color-status-success-surface)] text-[var(--color-status-success)] border-[var(--color-status-success-border)]",
  warning:
    "bg-[var(--color-status-warning-surface)] text-[var(--color-status-warning)] border-[var(--color-status-warning-border)]",
  danger:
    "bg-[var(--color-status-error-surface)] text-[var(--color-status-error)] border-[var(--color-status-error-border)]",
  info:
    "bg-[var(--color-status-info-surface)] text-[var(--color-status-info)] border-[var(--color-status-info-border)]",
};

const badgeSizes: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-[11px]",
  md: "px-2.5 py-1 text-xs",
};

export function Badge({
  className = "",
  variant = "default",
  size = "md",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center font-medium rounded-full border ${badgeVariants[variant]} ${badgeSizes[size]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
