"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import type { ApiResponse } from "@/lib/api-response";
import type { UpdateItemInput } from "@/lib/validation/item";

type EditableStatus = NonNullable<UpdateItemInput["status"]>;

type UpdatedItemStatusPayload = {
  readonly status?: EditableStatus;
};

export function OwnerItemVisibilityControls({
  itemId,
  status,
  onStatusChange,
}: {
  readonly itemId: number;
  readonly status: EditableStatus;
  readonly onStatusChange?: (nextStatus: EditableStatus) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isPublic = status === "ACTIVE";

  async function changeVisibility() {
    if (busy) return;
    setError(null);
    setBusy(true);

    const targetStatus: EditableStatus = isPublic ? "ARCHIVED" : "ACTIVE";
    try {
      const response = await fetch(`/api/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetStatus }),
      });
      const payload = (await response.json()) as ApiResponse<UpdatedItemStatusPayload>;
      if ("error" in payload) {
        setError(payload.error);
        return;
      }
      if (!response.ok) {
        setError("Không thể cập nhật trạng thái tin đăng. Vui lòng thử lại.");
        return;
      }

      const confirmedStatus: EditableStatus =
        payload.data?.status === "ACTIVE" || payload.data?.status === "ARCHIVED"
          ? payload.data.status
          : targetStatus;
      onStatusChange?.(confirmedStatus);
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-4">
      {error && (
        <p
          role="alert"
          className="text-sm font-medium text-[var(--color-status-error)]"
        >
          {error}
        </p>
      )}
      <Button
        variant="outline"
        size="sm"
        className="min-h-11 w-full sm:w-auto"
        isLoading={busy}
        onClick={() => {
          void changeVisibility();
        }}
      >
        {isPublic ? "Ẩn tin" : "Hiện lại"}
      </Button>
    </div>
  );
}
