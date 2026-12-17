"use client";

import { type FormEvent, useState, useTransition } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui";
import { formatVnd } from "@/features/items/format";
import type { ApiFailure } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";

type EvidenceEntry = { id: number; labelSnapshot: string };

export function OpenClaimForm({ bookingId, depositVnd, entries }: {
  bookingId: number;
  depositVnd: number;
  entries: readonly EvidenceEntry[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || saved) return;
    setError(null);
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const response = await fetch("/api/claims", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bookingId,
            conditionReportEntryId: Number(form.get("entry")),
            amountRequestedVnd: Number(form.get("amount")),
            reason: form.get("reason"),
          }),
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
    <Card>
      <CardHeader><CardTitle>Mở khiếu nại hư hỏng</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={submit}>
          <Select label="Hạng mục hư hỏng" name="entry" defaultValue="" required>
            <option value="" disabled>Chọn hạng mục từ biên bản trả đồ</option>
            {entries.map(({ id, labelSnapshot }) => <option key={id} value={id}>{labelSnapshot}</option>)}
          </Select>
          <Input
            label="Số tiền yêu cầu (VND)"
            name="amount"
            type="number"
            min={1}
            max={depositVnd}
            step={1}
            helperText={`Nhập số nguyên từ 1 đến ${formatVnd(depositVnd)}.`}
            required
          />
          <label className="block text-sm font-medium">
            Lý do mở khiếu nại
            <textarea name="reason" required rows={3}
              className="mt-1 block w-full rounded-lg border border-[var(--color-border-control)] px-3 py-2" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" isLoading={pending} disabled={saved}>Gửi khiếu nại</Button>
        </form>
      </CardContent>
    </Card>
  );
}
