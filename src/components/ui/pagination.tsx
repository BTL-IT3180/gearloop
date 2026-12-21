import type { ReactNode } from "react";

export function Pagination({
  page, totalPages, previous, next, className = "", label = "Phân trang",
}: {
  page: number;
  totalPages: number;
  previous: ReactNode;
  next: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <nav aria-label={label} className={`flex flex-wrap items-center justify-center gap-3 ${className}`}>
      {previous}
      <span aria-live="polite" className="px-1 text-xs tabular-nums text-[var(--color-text-muted)]">
        Trang {page} / {totalPages}
      </span>
      {next}
    </nav>
  );
}
