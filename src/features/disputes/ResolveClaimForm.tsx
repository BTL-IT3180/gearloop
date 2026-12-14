"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
import type { ApiFailure } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";
import { calculateDeductionVnd } from "@/features/deposits/rules";
import { formatVnd } from "@/features/items/format";

export function ResolveClaimForm({ claimId, depositVnd }: { claimId: number; depositVnd: number }) {
  const router = useRouter();
  const [percent, setPercent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const deductPercent = Number(percent);
  const validPercent = percent !== "" && deductPercent >= 0 && deductPercent <= 100;
  const amountAwardedVnd = validPercent ? calculateDeductionVnd(depositVnd, deductPercent) : 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validPercent || pending || saved) return;
    setError(null);
    const reason = new FormData(event.currentTarget).get("reason");
    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/claims/${claimId}/resolve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountAwardedVnd, deductPercent, reason }),
        });
        if (!response.ok) {
          const failure: ApiFailure = await response.json();
          setError(failure.error);
          return;
        }
        setSaved(true);
        router.refresh();
      } catch {
        setError(errorMessage("ERR-SYS-001"));
      }
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader><CardTitle>Quyết định phân xử</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submit}>
          <Input label="Tỷ lệ trừ cọc (%)" type="number" min={0} max={100} step="any"
            required value={percent} onChange={(event) => setPercent(event.target.value)} />
          {validPercent && (
            <p className="text-sm" aria-live="polite">
              Trừ cọc {formatVnd(amountAwardedVnd)} · Hoàn cọc {formatVnd(depositVnd - amountAwardedVnd)}
            </p>
          )}
          <label className="block text-sm font-medium">
            Lý do phân xử
            <textarea name="reason" required minLength={10} rows={3}
              className="mt-1 block w-full rounded-lg border border-[var(--color-border-control)] px-3 py-2" />
            <span className="mt-1 block text-xs text-[var(--color-text-muted)]">Nhập ít nhất 10 ký tự.</span>
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" isLoading={pending} disabled={saved}>Xác nhận phân xử</Button>
        </form>
      </CardContent>
    </Card>
  );
}
