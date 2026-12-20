"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_SAVED_SEARCH_ALERTS_PER_RENTER } from "@/lib/validation/saved-search-alert";
import type { SavedSearchAlertView } from "@/server/services/saved-search-alert.service";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";

function formatDate(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : yyyyMmDd;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export function SavedSearchAlertsSection({
  initialAlerts,
}: {
  readonly initialAlerts: SavedSearchAlertView[];
}) {
  const [alerts, setAlerts] = useState<SavedSearchAlertView[]>(initialAlerts);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleUnsubscribe(alertId: number) {
    if (busyId !== null) return;
    setBusyId(alertId);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(`/api/saved-search-alerts/${alertId}`, {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => null)) as {
        data?: { id: number; unsubscribed: boolean };
        error?: string;
      } | null;

      if (!response.ok || !body?.data?.unsubscribed) {
        setError(
          body?.error ??
            "Không thể hủy đăng ký cảnh báo tìm kiếm. Vui lòng thử lại.",
        );
        return;
      }

      setAlerts((prev) => prev.filter((item) => item.id !== alertId));
      setNotice("Đã hủy đăng ký cảnh báo tìm kiếm.");
    } catch {
      setError("Không thể kết nối máy chủ để hủy đăng ký. Vui lòng thử lại.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section id="saved-alerts" aria-labelledby="saved-alerts-heading" className="pt-4">
      <Card>
        <CardHeader>
          <CardTitle id="saved-alerts-heading" className="text-lg">
            Cảnh báo tìm kiếm đã lưu ({alerts.length} /{" "}
            {MAX_SAVED_SEARCH_ALERTS_PER_RENTER})
          </CardTitle>
          <CardDescription>
            Danh sách bộ lọc riêng tư của chính bạn. Khi hủy đăng ký, hệ thống
            xóa bộ lọc và dừng gửi thông báo mới cho cảnh báo đó.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <Icon name="info" size={17} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            >
              {notice}
            </div>
          )}

          {alerts.length === 0 ? (
            <EmptyState
              title="Chưa có cảnh báo tìm kiếm nào"
              description="Bạn có thể tìm kiếm thiết bị, chọn khung ngày và đồng ý lưu cảnh báo trên trang Tin cho thuê."
              action={
                <Link
                  href="/items"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--color-brand-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-text-main)] hover:bg-[var(--color-brand-hover)]"
                >
                  Tìm thiết bị để lưu cảnh báo
                </Link>
              }
            />
          ) : (
            <ul className="space-y-3">
              {alerts.map((alert) => (
                <li
                  key={alert.id}
                  data-testid={`saved-alert-${alert.id}`}
                  className="flex flex-col gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-[var(--color-navy)] wrap-anywhere">
                      {alert.query ? `“${alert.query}”` : "(Mọi từ khóa)"} ·{" "}
                      {alert.categoryName ?? "Tất cả danh mục"}
                    </p>
                    <p className="text-xs text-[var(--color-text-main)]">
                      Khung ngày: {formatDate(alert.fromDate)} –{" "}
                      {formatDate(alert.toDate)}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Đã lưu lúc {formatDateTime(alert.createdAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busyId === alert.id}
                    onClick={() => handleUnsubscribe(alert.id)}
                  >
                    {busyId === alert.id
                      ? "Đang hủy..."
                      : "Unsubscribe · Hủy đăng ký"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
