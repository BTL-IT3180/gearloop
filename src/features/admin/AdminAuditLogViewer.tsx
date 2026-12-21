"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, CardContent, EmptyState, Input } from "@/components/ui";
import { formatDateTimeWithSeconds } from "@/lib/format";
import type { AdminAuditLogView } from "@/server/services/admin-audit.service";

type ScopeFilter = "ALL" | "MODERATION";
type EntityFilter = "ALL" | "User" | "Item" | "Booking" | "DamageClaim";

const MODERATION_ACTIONS = new Set([
  "user.lock",
  "user.unlock",
  "item.suspend",
  "item.restore",
  "claim.start_review",
  "claim.resolve",
]);

const ACTION_LABELS: Readonly<Record<string, string>> = {
  "user.lock": "Khóa tài khoản",
  "user.unlock": "Mở khóa tài khoản",
  "item.suspend": "Ẩn tin đăng",
  "item.restore": "Bỏ ẩn tin đăng",
  "claim.start_review": "Xem xét khiếu nại",
  "claim.resolve": "Phân xử khiếu nại",
  "booking.create": "Tạo yêu cầu thuê",
  "booking.approve": "Duyệt yêu cầu thuê",
  "booking.reject": "Từ chối yêu cầu thuê",
  "booking.cancel_by_renter": "Người thuê hủy đơn",
  "booking.cancel_by_owner": "Chủ đồ hủy đơn",
  "booking.pickup": "Xác nhận nhận đồ",
  "booking.return": "Xác nhận trả đồ",
  "ledger.auto_release": "Tự động nhả cọc 48h",
};

function actionVariant(
  action: string,
): "danger" | "success" | "warning" | "info" | "default" {
  if (action === "user.lock" || action === "item.suspend") return "danger";
  if (action === "user.unlock" || action === "item.restore") return "success";
  if (action.startsWith("claim.")) return "warning";
  if (MODERATION_ACTIONS.has(action)) return "info";
  return "default";
}

const DEFAULT_PAGE_LIMIT = 50;

export function AdminAuditLogViewer({
  initialLogs,
  initialHasMore,
  initialCursor,
}: {
  readonly initialLogs: readonly AdminAuditLogView[];
  readonly initialHasMore: boolean;
  readonly initialCursor: { createdAt: string; id: number } | null;
}) {
  const [scope, setScope] = useState<ScopeFilter>("ALL");
  const [entityFilter, setEntityFilter] = useState<EntityFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [logs, setLogs] = useState<AdminAuditLogView[]>([...initialLogs]);
  const [cursor, setCursor] = useState<{ createdAt: string; id: number } | null>(
    initialCursor,
  );
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const mounted = useRef(false);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const from = fromDate ? new Date(`${fromDate}T00:00:00.000Z`) : null;
    const to = toDate ? new Date(`${toDate}T23:59:59.999Z`) : null;
    return logs.filter((entry) => {
      if (scope === "MODERATION" && !MODERATION_ACTIONS.has(entry.action)) {
        return false;
      }
      if (entityFilter !== "ALL" && entry.entity !== entityFilter) {
        return false;
      }
      const entryDate = new Date(entry.createdAt);
      if (from && entryDate < from) return false;
      if (to && entryDate > to) return false;
      if (actionFilter && entry.action !== actionFilter) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        (ACTION_LABELS[entry.action] ?? "").toLowerCase().includes(q) ||
        entry.entity.toLowerCase().includes(q) ||
        (entry.entityId ?? "").toLowerCase().includes(q) ||
        (entry.actorName ?? "").toLowerCase().includes(q) ||
        (entry.reason ?? "").toLowerCase().includes(q)
      );
    });
  }, [
    logs,
    scope,
    entityFilter,
    fromDate,
    toDate,
    actionFilter,
    searchQuery,
  ]);

  const fetchPage = useCallback(
    async (reset: boolean) => {
      setLoading(true);
      setExportError(null);
      try {
        const params = new URLSearchParams();
        if (scope !== "ALL") params.set("scope", "moderation");
        if (entityFilter !== "ALL") params.set("entity", entityFilter);
        params.set("limit", String(DEFAULT_PAGE_LIMIT));
        if (fromDate) params.set("from", fromDate);
        if (toDate) params.set("to", toDate);
        if (actionFilter) params.set("action", actionFilter);
        if (!reset && cursor) {
          params.set("cursor", JSON.stringify(cursor));
        }

        const res = await fetch(`/api/admin/audit-logs?${params.toString()}`);
        const payload = await res.json();
        if (!res.ok) {
          const body = (payload as { error?: string }) ?? {};
          setExportError(body.error || `Lỗi ${res.status}.`);
          return;
        }
        const data = (payload as {
          data?: { logs: AdminAuditLogView[]; hasMore: boolean; nextCursor: { createdAt: string; id: number } | null };
        }).data;
        if (!data) throw new Error("Phản hồi không hợp lệ.");
        setLogs((prev) => (reset ? data.logs : [...prev, ...data.logs]));
        setCursor(data.nextCursor);
        setHasMore(data.hasMore);
      } catch {
        setExportError("Không thể tải nhật ký. Vui lòng thử lại.");
      } finally {
        setLoading(false);
      }
    },
    [cursor, scope, entityFilter, fromDate, toDate, actionFilter],
  );

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    setLogs([]);
    setCursor(null);
    setHasMore(true);
    void fetchPage(true);
  }, [scope, entityFilter, fromDate, toDate, actionFilter, fetchPage]);

  async function handleExport() {
    setExportError(null);

    if (fromDate && toDate && toDate < fromDate) {
      setExportError("Từ ngày không được sau đến ngày.");
      return;
    }

    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (actionFilter) params.set("action", actionFilter);
    if (entityFilter !== "ALL") params.set("entityType", entityFilter);

    setExporting(true);
    try {
      const res = await fetch(`/api/admin/audit-logs/export?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json()) as { error?: string; code?: string };
        setExportError(body.error || `Lỗi ${res.status}.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      a.download = match ? match[1] : "audit-logs.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Không thể kết nối đến máy chủ.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        Nhật ký kiểm toán chỉ đọc (append-only) — bảo toàn toàn vẹn lịch sử quản trị và giao dịch, không thể chỉnh sửa hoặc xóa.
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full lg:max-w-sm">
          <Input
            id="admin-audit-search"
            label="Tìm nhật ký"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Tìm theo hành động, lý do, admin..."
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Phạm vi nhật ký"
          >
            <Button
              variant={scope === "MODERATION" ? "primary" : "outline"}
              size="sm"
              onClick={() => setScope("MODERATION")}
            >
              Thao tác quản trị
            </Button>
            <Button
              variant={scope === "ALL" ? "primary" : "outline"}
              size="sm"
              onClick={() => setScope("ALL")}
            >
              Tất cả sự kiện
            </Button>
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Lọc theo đối tượng"
          >
            {(["ALL", "User", "Item", "Booking", "DamageClaim"] as const).map(
              (entity) => (
                <Button
                  key={entity}
                  variant={entityFilter === entity ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => setEntityFilter(entity)}
                >
                  {entity === "ALL" ? "Mọi đối tượng" : entity}
                </Button>
              ),
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          id="audit-log-from"
          label="Từ ngày"
          type="date"
          value={fromDate}
          onChange={(event) => setFromDate(event.target.value)}
        />
        <Input
          id="audit-log-to"
          label="Đến ngày"
          type="date"
          value={toDate}
          onChange={(event) => setToDate(event.target.value)}
        />
        <Input
          id="audit-log-action"
          label="Hành động"
          value={actionFilter}
          onChange={(event) => setActionFilter(event.target.value)}
          placeholder="Mã hành động (ví dụ booking.approve)"
        />
        <Button
          data-testid="audit-export-button"
          variant="primary"
          size="sm"
          isLoading={exporting}
          disabled={exporting}
          onClick={handleExport}
        >
          {exporting ? "Đang xuất..." : "Xuất CSV"}
        </Button>
      </div>

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--color-status-error)] bg-[var(--color-status-error-surface)] px-3 py-2 text-sm text-[var(--color-status-error)]"
        >
          {exportError}
        </div>
      )}

      <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)]">
        <span>
          Đang hiển thị {filteredLogs.length} bản ghi
          {hasMore ? " · có bản ghi cũ hơn" : "."}
        </span>
        {hasMore && (
          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => void fetchPage(false)}
          >
            {loading ? "Đang tải..." : "Xem thêm"}
          </Button>
        )}
      </div>

      {filteredLogs.length === 0 ? (
        <EmptyState
          title="Chưa có bản ghi kiểm toán phù hợp"
          description="Thử chuyển sang 'Tất cả sự kiện' hoặc thay đổi từ khóa, khoảng ngày và hành động lọc."
        />
      ) : (
        <ul className="space-y-3">
          {filteredLogs.map((entry) => (
            <li key={entry.id}>
              <Card data-testid={`audit-entry-${entry.id}`}>
                <CardContent className="space-y-2 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={actionVariant(entry.action)}>
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </Badge>
                      <span className="font-mono text-xs text-[var(--color-text-muted)]">
                        {entry.action} · {entry.entity}
                        {entry.entityId ? ` #${entry.entityId}` : ""}
                      </span>
                    </div>
                    <time
                      dateTime={entry.createdAt}
                      className="text-xs text-[var(--color-text-muted)]"
                    >
                      {formatDateTimeWithSeconds(entry.createdAt)}
                    </time>
                  </div>

                  <p className="text-xs text-[var(--color-text-muted)]">
                    Người thực hiện:{" "}
                    <span className="font-medium text-[var(--color-text-main)]">
                      {entry.actorName ?? "Hệ thống"}
                    </span>
                    {entry.actorId !== null
                      ? ` (ID #${entry.actorId}${entry.actorRole ? ` · ${entry.actorRole}` : ""})`
                      : ""}
                    {entry.previousStatus && entry.nextStatus
                      ? ` · Trạng thái: ${entry.previousStatus} → ${entry.nextStatus}`
                      : ""}
                  </p>

                  {entry.reason && (
                    <p className="whitespace-pre-wrap break-words rounded-md bg-[var(--color-bg-base)] px-3 py-2 text-sm text-[var(--color-text-main)]">
                      Lý do: {entry.reason}
                    </p>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
