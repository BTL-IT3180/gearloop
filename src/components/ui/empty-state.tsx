import React, { type HTMLAttributes } from "react";
import { Icon } from "./icon";

export interface EmptyStateProps extends HTMLAttributes<HTMLDivElement> {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  as?: "h2" | "h3" | "h4" | "p";
}

export function EmptyState({
  className = "",
  title,
  description,
  icon,
  action,
  as: Heading = "h3",
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--color-border-control)] bg-[var(--color-bg-surface)] p-8 text-center sm:p-12 ${className}`}
      {...props}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-bg-muted)] text-[var(--color-text-muted)] mb-4">
        {icon ?? <Icon name="box" size={24} />}
      </div>

      <Heading className="text-base font-semibold text-[var(--color-text-main)] mb-1">{title}</Heading>

      {description && (
        <p className="max-w-sm text-sm text-[var(--color-text-muted)] mb-5 leading-normal">
          {description}
        </p>
      )}

      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
