"use client";

import { useEffect, useState } from "react";
import { MAX_SAVED_SEARCH_ALERTS_PER_RENTER } from "@/lib/validation/saved-search-alert";
import type { SavedSearchAlertView } from "@/server/services/saved-search-alert.service";
import { Button, ButtonLink, EmptyState } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { formatDateTime, formatDayRange } from "@/lib/format";

export function SavedSearchAlertsSection({
  initialAlerts,
}: {
  readonly initialAlerts: SavedSearchAlertView[];
}) {
  const [alerts, setAlerts] = useState<SavedSearchAlertView[]>(initialAlerts);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function handleUnsubscribe() {
    if (confirmId === null || busy) return;
    const alertId = confirmId;
    setBusy(true);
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
        setError(body?.error ?? "Không thể hủy đăng ký. Vui lòng thử lại.");
        return;
      }

      setAlerts((prev) => prev.filter((item) => item.id !== alertId));
      setConfirmId(null);
      setNotice("Đã hủy đăng ký theo dõi tìm kiếm.");
    } catch {
      setError("Không thể kết nối máy chủ để hủy đăng ký. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="saved-alerts" aria-label="Theo dõi tìm kiếm">
      <div role="status" className="text-sm text-[var(--color-status-success)]">
        {notice && <p className="mb-3">{notice}</p>}
      </div>
      {alerts.length === 0 ? (
        <EmptyState
          as="h2"
          className="p-5! sm:p-6!"
          icon={<Icon name="search" size={24} />}
          title="Bạn chưa theo dõi tìm kiếm nào"
          description="Khi có thiết bị mới khớp từ khóa và ngày thuê của bạn, GearLoop sẽ báo ngay."
          action={<ButtonLink href="/items">Tạo theo dõi tìm kiếm</ButtonLink>}
        />
      ) : (
        <>
          {alerts.length >= MAX_SAVED_SEARCH_ALERTS_PER_RENTER - 2 && (
            <p className="mb-3 text-sm text-[var(--color-text-muted)]">
              Đang theo dõi {alerts.length}/{MAX_SAVED_SEARCH_ALERTS_PER_RENTER} tìm kiếm
            </p>
          )}
          <ul className="divide-y divide-[var(--color-border-subtle)] rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-bg-surface)]">
            {alerts.map((alert) => {
              const confirming = confirmId === alert.id;
              return (
                <li
                  key={alert.id}
                  data-testid={`saved-alert-${alert.id}`}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p id={`search-${alert.id}`} className="wrap-anywhere text-sm font-semibold">
                      {alert.query ? `“${alert.query}”` : "Mọi từ khóa"} ·{" "}
                      {alert.categoryName ?? "Tất cả danh mục"}
                    </p>
                    <p className="text-sm">
                      Ngày thuê: {formatDayRange(alert.fromDate, alert.toDate)}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Đã lưu lúc {formatDateTime(alert.createdAt)}
                    </p>
                    {confirming && (
                      <p role="status" id={`confirm-${alert.id}`} className="pt-1 text-sm">
                        Hủy đăng ký sẽ xóa bộ lọc và dừng thông báo cho tìm kiếm này.
                      </p>
                    )}
                    {confirming && error && (
                      <p role="alert" className="text-sm text-[var(--color-status-error)]">
                        {error}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      aria-describedby={`search-${alert.id}`}
                      onClick={() => {
                        setConfirmId(confirming ? null : alert.id);
                        setError(null);
                      }}
                    >
                      {confirming ? "Giữ lại" : "Hủy đăng ký"}
                    </Button>
                    {confirming && (
                      <Button
                        variant="danger"
                        size="sm"
                        isLoading={busy}
                        aria-describedby={`search-${alert.id} confirm-${alert.id}`}
                        onClick={handleUnsubscribe}
                      >
                        {busy ? "Đang hủy…" : "Xác nhận hủy"}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
