"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui";

export function ConfirmLeaveDialog({
  open,
  title = "Nháp chưa được lưu. Rời khỏi trang?",
  description = "Nội dung bạn đang điền sẽ được giữ tạm trong bản nháp trên trình duyệt này nhưng chưa được gửi lên hệ thống.",
  stayLabel = "Ở lại",
  leaveLabel = "Rời khỏi trang",
  onStay,
  onLeave,
}: {
  readonly open: boolean;
  readonly title?: string;
  readonly description?: string;
  readonly stayLabel?: string;
  readonly leaveLabel?: string;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const stayButtonRef = useRef<HTMLButtonElement | null>(null);
  const onStayRef = useRef(onStay);
  onStayRef.current = onStay;

  useEffect(() => {
    if (!open) return;
    stayButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onStayRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onStay();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md space-y-4 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)] p-5 shadow-lg"
      >
        <div className="space-y-2">
          <h2
            id={titleId}
            className="text-base font-semibold text-[var(--color-text-main)]"
          >
            {title}
          </h2>
          <p
            id={descriptionId}
            className="text-sm leading-relaxed text-[var(--color-text-muted)]"
          >
            {description}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={onLeave}
          >
            {leaveLabel}
          </Button>
          <Button
            ref={stayButtonRef}
            type="button"
            variant="primary"
            className="w-full sm:w-auto"
            onClick={onStay}
          >
            {stayLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
