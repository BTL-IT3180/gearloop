import React, { type HTMLAttributes } from "react";
import { tokens } from "./theme";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "info";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
}

const badgeVariants: Record<BadgeVariant, string> = {
  default:
    "bg-[var(--color-bg-muted)] text-[var(--color-navy-raised)] border-[var(--color-border-subtle)]",
  success: `${tokens.colors.status.success.bg} ${tokens.colors.status.success.text} ${tokens.colors.status.success.border}`,
  warning: `${tokens.colors.status.warning.bg} ${tokens.colors.status.warning.text} ${tokens.colors.status.warning.border}`,
  danger: `${tokens.colors.status.danger.bg} ${tokens.colors.status.danger.text} ${tokens.colors.status.danger.border}`,
  info: `${tokens.colors.status.info.bg} ${tokens.colors.status.info.text} ${tokens.colors.status.info.border}`,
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
