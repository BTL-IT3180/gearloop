"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DateRangePicker,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import {
  getLocalTodayIso,
  isoToDmy,
  validateDateRangeInput,
} from "@/lib/date-range";
import { formatDayRange } from "@/lib/format";

type SaveSearchAlertCardProps = {
  readonly query?: string;
  readonly categoryId?: number;
  readonly categoryName?: string | null;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly todayUtc: string;
};

export function SaveSearchAlertCard({
  query,
  categoryId,
  categoryName,
  fromDate: initialFromDate,
  toDate: initialToDate,
  todayUtc,
}: SaveSearchAlertCardProps) {
  const [fromDate, setFromDate] = useState(initialFromDate ?? "");
  const [toDate, setToDate] = useState(initialToDate ?? "");
  const [dateError, setDateError] = useState<string | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setFromDate(initialFromDate ?? "");
    setToDate(initialToDate ?? "");
    setDateError(null);
    setError(null);
    setSavedNotice(null);
  }, [initialFromDate, initialToDate, query, categoryId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (dateError) {
      return;
    }

    const validation = validateDateRangeInput({
      fromText: isoToDmy(fromDate),
      toText: isoToDmy(toDate),
      minDateIso: getLocalTodayIso(),
      startLabel: "Ngày nhận",
      endLabel: "Ngày trả",
      requireBoth: true,
    });
    if (!validation.valid) {
      setDateError(validation.error);
      return;
    }

    setSubmitting(true);
    setDateError(null);
    setError(null);
    setSavedNotice(null);

    try {
      const response = await fetch("/api/saved-search-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query ?? null,
          categoryId: categoryId ?? null,
          fromDate,
          toDate,
          consentAccepted,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        data?: { id: number; fromDate: string; toDate: string };
        error?: string;
      } | null;

      if (!response.ok || !body?.data) {
        setError(
          body?.error ??
            "Không thể lưu cảnh báo tìm kiếm. Vui lòng kiểm tra lại thông tin.",
        );
        return;
      }

      setConsentAccepted(false);
      setSavedNotice(
        `Đã đăng ký theo dõi tìm kiếm cho ngày thuê ${formatDayRange(body.data.fromDate, body.data.toDate)}.`,
      );
    } catch {
      setError("Không thể kết nối máy chủ để lưu cảnh báo. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="mt-6 border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2 text-base">
          <Icon name="bell" size={18} />
          Nhận cảnh báo khi có thiết bị phù hợp mới
        </CardTitle>
        <CardDescription>
          Chỉ lưu đúng tiêu chí bạn chọn bên dưới sau khi bạn đồng ý. Hệ thống
          không tự lưu lịch sử tìm kiếm, không thu thập vị trí và không giữ
          ngày thuê.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <dl className="grid gap-3 rounded-lg bg-[var(--color-bg-base)] p-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-[var(--color-text-muted)]">
                Từ khóa sẽ lưu
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-text-main)] wrap-anywhere">
                {query ? `“${query}”` : "(Mọi từ khóa)"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[var(--color-text-muted)]">
                Danh mục sẽ lưu
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-text-main)]">
                {categoryName ?? "(Tất cả danh mục)"}
              </dd>
            </div>
          </dl>

          <DateRangePicker
            fromDate={fromDate}
            toDate={toDate}
            minDate={todayUtc}
            startLabel="Ngày nhận"
            endLabel="Ngày trả"
            startName="alertFromDate"
            endName="alertToDate"
            error={dateError}
            onValidationError={setDateError}
            onChange={(next) => {
              setFromDate(next.fromDate);
              setToDate(next.toDate);
            }}
          />

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-[var(--color-border-subtle)] p-3 text-sm leading-relaxed text-[var(--color-text-main)]">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(event) => setConsentAccepted(event.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-navy)]"
            />
            <span>
              Tôi đồng ý lưu bộ lọc và khung ngày trên để nhận thông báo in-app
              khi có thiết bị phù hợp rảnh (không lưu lịch sử tìm kiếm hay vị
              trí; không giữ ngày).
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <Icon name="info" size={17} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {savedNotice && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            >
              <span>{savedNotice}</span>
              <Link
                href="/notifications#saved-alerts"
                className="font-semibold underline underline-offset-4 hover:text-emerald-950"
              >
                Quản lý cảnh báo đã lưu
              </Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/notifications#saved-alerts"
              className="text-xs font-semibold text-[var(--color-text-muted)] underline underline-offset-4 hover:text-[var(--color-text-main)]"
            >
              Xem danh sách cảnh báo đã lưu
            </Link>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Đang lưu cảnh báo..." : "Save alert · Lưu cảnh báo"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
