"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge, Button } from "@/components/ui";
import type { ApiFailure } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";

export function ReviewClaimButton({ claimId, openDetail = false }: {
  claimId: number;
  openDetail?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function review() {
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/claims/${claimId}/review`, { method: "POST" });
        if (!response.ok) {
          const failure: ApiFailure = await response.json();
          setError(failure.error);
          return;
        }
        if (openDetail) {
          window.location.assign(`/disputes/${claimId}`);
        } else {
          setStarted(true);
          router.refresh();
        }
      } catch {
        setError(errorMessage("ERR-SYS-001"));
      }
    });
  }

  if (started) {
    return <Badge variant="info">Đang xem xét</Badge>;
  }

  return (
    <div>
      <Button onClick={review} isLoading={pending}>Bắt đầu xem xét</Button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
