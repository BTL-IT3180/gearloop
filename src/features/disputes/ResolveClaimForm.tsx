"use client";

import { type FormEvent, useState, useTransition } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
import type { ApiFailure } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";
import { formatVnd } from "@/features/items/format";

function parseExactVndInput(raw: string, depositVnd: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > depositVnd) {
    return null;
  }
  return parsed;
}

export function ResolveClaimForm({ claimId, depositVnd }: { claimId: number; depositVnd: number }) {
  const [amountInput, setAmountInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  const amountAwardedVnd = parseExactVndInput(amountInput, depositVnd);
  const amountReleasedVnd = amountAwardedVnd !== null ? depositVnd - amountAwardedVnd : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || saved) return;
    setError(null);

    if (amountAwardedVnd === null) {
      setError(`Số tiền trừ cọc phải là số nguyên VND từ 0 đến ${formatVnd(depositVnd)}.`);
      return;
    }

    const trimmedReason = reasonInput.trim();
    if (trimmedReason.length < 10) {
      setError(errorMessage("ERR-USR-023"));
      return;
    }

    startTransition(async () => {
      try {
        const response = await fetch(`/api/admin/claims/${claimId}/resolve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountAwardedVnd, reason: trimmedReason }),
        });
        if (!response.ok) {
          const failure: ApiFailure = await response.json();
          setError(failure.error);
          return;
        }
        setSaved(true);
        window.location.reload();
      } catch {
        setError(errorMessage("ERR-SYS-001"));
      }
    });
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader><CardTitle>Quyết định phân xử</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Input
            label="Số tiền trừ cọc (VND)"
            name="amountAwardedVnd"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            required
            placeholder="Ví dụ: 500000 (nhập 0 nếu không trừ cọc)"
            helperText={`Nhập số nguyên VND từ 0 đến ${formatVnd(depositVnd)} (không dùng số thập phân; nhập 0 để hoàn toàn bộ cọc).`}
            value={amountInput}
            onChange={(event) => {
              setAmountInput(event.target.value);
              if (error) setError(null);
            }}
          />
          {amountAwardedVnd !== null && amountReleasedVnd !== null && (
            <div className="rounded-lg border border-slate-200 bg-[var(--color-bg-base)] px-4 py-3 text-sm" aria-live="polite">
              <p className="tabular-nums">
                Cọc đang giữ: <strong>{formatVnd(depositVnd)}</strong> · Trừ cọc:{" "}
                <strong>{formatVnd(amountAwardedVnd)}</strong> · Hoàn lại:{" "}
                <strong>{formatVnd(amountReleasedVnd)}</strong>
              </p>
            </div>
          )}
          <label className="block text-sm font-medium">
            Lý do phân xử
            <textarea
              name="reason"
              required
              minLength={10}
              rows={3}
              value={reasonInput}
              onChange={(event) => {
                setReasonInput(event.target.value);
                if (error) setError(null);
              }}
              className="mt-1 block w-full rounded-lg border border-[var(--color-border-control)] px-3 py-2"
            />
            <span className="mt-1 block text-xs text-[var(--color-text-muted)]">
              Nhập ít nhất 10 ký tự (không tính khoảng trắng hai đầu).
            </span>
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" isLoading={pending} disabled={saved}>Xác nhận phân xử</Button>
        </form>
      </CardContent>
    </Card>
  );
}
