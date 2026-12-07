"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import type { ApiResponse } from "@/lib/api-response";
import type { UpdateItemInput } from "@/lib/validation/item";

type EditableStatus = NonNullable<UpdateItemInput["status"]>;

export function OwnerItemVisibilityControls({
  itemId,
  status,
}: {
  readonly itemId: number;
  readonly status: EditableStatus;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isPublic = status === "ACTIVE";

  function changeVisibility() {
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/items/${itemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: isPublic ? "ARCHIVED" : "ACTIVE" }),
        });
        const payload = (await response.json()) as ApiResponse<unknown>;
        if ("error" in payload) {
          setError(payload.error);
          return;
        }
        if (!response.ok) {
          setError("Không thể cập nhật trạng thái tin đăng. Vui lòng thử lại.");
          return;
        }

        startTransition(() => router.refresh());
      } catch {
        setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      }
    });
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
        onClick={changeVisibility}
      >
        {isPublic ? "Ẩn tin" : "Hiện lại"}
      </Button>
    </div>
  );
}
