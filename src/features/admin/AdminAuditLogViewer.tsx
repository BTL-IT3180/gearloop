"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, CardContent, EmptyState, Input } from "@/components/ui";
import { ROLE_LABELS } from "@/components/layout/nav-items";
import { formatDateTimeWithSeconds } from "@/lib/format";
import { BOOKING_STATUS_LABELS, ITEM_STATUS_LABELS } from "@/lib/notifications";
import type { AdminAuditLogView } from "@/server/services/admin-audit.service";
import { AUDIT_ACTION_LABELS as ACTION_LABELS, MODERATION_AUDIT_ACTIONS } from "@/lib/admin-audit";
import { moderationErrorText } from "./moderation-copy";

type ScopeFilter = "ALL" | "MODERATION";
const ENTITY_LABELS = {
  User: "Người dùng",
  Item: "Tin đăng",
  Booking: "Đơn thuê",
  DamageClaim: "Khiếu nại",
  Review: "Đánh giá",
  Upload: "Tệp tải lên",
} as const;
const ENTITY_FILTERS = ["ALL", "User", "Item", "Booking", "DamageClaim"] as const;
type EntityFilter = typeof ENTITY_FILTERS[number];

const MODERATION_ACTIONS = new Set<string>(MODERATION_AUDIT_ACTIONS);
const PAGE_SIZE = 100;
type Cursor = { createdAt: string; id: number };

function actionVariant(
  action: string,
): "danger" | "success" | "warning" | "info" | "default" {
  if (action === "user.lock" || action === "item.suspend") return "danger";
  if (action === "user.unlock" || action === "item.restore") return "success";
  if (action.startsWith("claim.")) return "warning";
  if (MODERATION_ACTIONS.has(action)) return "info";
  return "default";
}

function statusLabel(entity: string, status: string) {
  const labels: Readonly<Record<string, string>> = entity === "User"
    ? { ACTIVE: "Đang hoạt động", LOCKED: "Bị tạm khóa" }
    : entity === "Item" ? ITEM_STATUS_LABELS : BOOKING_STATUS_LABELS;
  return Object.hasOwn(labels, status) ? labels[status] : "Trạng thái khác";
}

export function AdminAuditLogViewer({
  initialLogs,
}: {
  readonly initialLogs: readonly AdminAuditLogView[];
}) {
  const [scope, setScope] = useState<ScopeFilter>("ALL");
  const [entityFilter, setEntityFilter] = useState<EntityFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [logs, setLogs] = useState(initialLogs);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cursors, setCursors] = useState<readonly Cursor[]>([]);
  const [loadedKey, setLoadedKey] = useState("");

  const params = new URLSearchParams();
  if (fromDate) params.set("from", fromDate);
  if (toDate) params.set("to", toDate);
  const action = actionFilter.trim();
  if (action) {
    const code = Object.entries(ACTION_LABELS).find(([, label]) => label.toLowerCase() === action.toLowerCase())?.[0];
    params.set("action", code ?? action);
  }
  if (entityFilter !== "ALL") params.set("entityType", entityFilter);
  if (scope === "MODERATION") params.set("scope", "moderation");
  if (searchQuery.trim()) params.set("q", searchQuery.trim());
  const filterKey = params.toString();
  const cursor = cursors.at(-1);
  if (cursor) {
    params.set("beforeDate", cursor.createdAt);
    params.set("beforeId", String(cursor.id));
  }
  const requestKey = params.toString();
  const pending = loading || loadedKey !== requestKey;
  const filteredLogs = pending || loadError ? [] : logs.slice(0, PAGE_SIZE);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/audit-logs?${requestKey}&limit=${PAGE_SIZE + 1}`, {
          signal: controller.signal,
        });
        const body = await response.json() as { data?: AdminAuditLogView[]; error?: string };
        if (!response.ok || !body.data) throw new Error(moderationErrorText(body.error || "Không thể tải nhật ký."));
        if (!controller.signal.aborted) {
          setLogs(body.data);
          setLoadedKey(requestKey);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : "Không thể kết nối đến máy chủ.");
          setLoadedKey(requestKey);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [requestKey]);

  function changeFilter(update: () => void) {
    update();
    setCursors([]);
  }

  async function handleExport() {
    setExportError(null);

    if (fromDate && toDate && toDate < fromDate) {
      setExportError("Từ ngày không được sau đến ngày.");
      return;
    }

    setExporting(true);
    try {
      const res = await fetch(`/api/admin/audit-logs/export?${filterKey}`);
      if (!res.ok) {
        const body = (await res.json()) as { error?: string; code?: string };
        setExportError(moderationErrorText(body.error || "Không thể xuất nhật ký. Vui lòng thử lại."));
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
        Nhật ký kiểm toán chỉ ghi thêm. Các bản ghi đã lưu không thể sửa hoặc xóa.
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full lg:max-w-sm">
          <Input
            id="admin-audit-search"
            label="Tìm nhật ký"
            type="search"
            value={searchQuery}
            onChange={(event) => changeFilter(() => setSearchQuery(event.target.value))}
            maxLength={200}
            placeholder="Tìm theo hành động, lý do hoặc quản trị viên"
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
              onClick={() => changeFilter(() => setScope("MODERATION"))}
            >
              Thao tác quản trị
            </Button>
            <Button
              variant={scope === "ALL" ? "primary" : "outline"}
              size="sm"
              onClick={() => changeFilter(() => setScope("ALL"))}
            >
              Tất cả sự kiện
            </Button>
          </div>

          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Lọc theo đối tượng"
          >
            {ENTITY_FILTERS.map(
              (entity) => (
                <Button
                  key={entity}
                  variant={entityFilter === entity ? "secondary" : "outline"}
                  size="sm"
                  onClick={() => changeFilter(() => setEntityFilter(entity))}
                >
                  {entity === "ALL" ? "Mọi đối tượng" : ENTITY_LABELS[entity]}
                </Button>
              ),
            )}
          </div>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--color-status-error)] bg-[var(--color-status-error-surface)] px-3 py-2 text-sm text-[var(--color-status-error)]"
        >
          {exportError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Input
          id="audit-log-export-from"
          label="Từ ngày"
          type="date"
          value={fromDate}
          onChange={(event) => changeFilter(() => setFromDate(event.target.value))}
        />
        <Input
          id="audit-log-export-to"
          label="Đến ngày"
          type="date"
          value={toDate}
          onChange={(event) => changeFilter(() => setToDate(event.target.value))}
        />
        <Input
          id="audit-log-export-action"
          label="Hành động"
          value={actionFilter}
          onChange={(event) => changeFilter(() => setActionFilter(event.target.value))}
          placeholder="Ví dụ: Duyệt yêu cầu thuê"
          list="audit-action-suggestions"
        />
        <datalist id="audit-action-suggestions">
          {Object.values(ACTION_LABELS).map((label) => <option key={label} value={label} />)}
        </datalist>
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

      <p className="text-sm text-[var(--color-text-muted)]">
        Ngày lọc theo UTC, bao gồm cả hai ngày. CSV xuất toàn bộ kết quả khớp bộ lọc qua mọi trang.
      </p>
      <div role="status" aria-live="polite" className="text-sm">
        {pending ? "Đang tải nhật ký..." : `Trang ${cursors.length + 1} · ${filteredLogs.length} bản ghi trên trang (tối đa ${PAGE_SIZE}).`}
        {!pending && !filterKey && cursors.length === 0 && logs.length > PAGE_SIZE && " Đang hiện 100 bản ghi gần nhất."}
      </div>
      {loadError && <p role="alert">{loadError}</p>}

      {pending || loadError ? null : filteredLogs.length === 0 ? (
        <EmptyState
          title="Chưa có bản ghi kiểm toán phù hợp"
          description="Thử chuyển sang 'Tất cả sự kiện' hoặc thay đổi từ khóa lọc."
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
                        {Object.hasOwn(ACTION_LABELS, entry.action) ? ACTION_LABELS[entry.action] : "Hành động khác"}
                      </Badge>
                      <span className="font-mono text-xs text-[var(--color-text-muted)]">
                        {Object.hasOwn(ENTITY_LABELS, entry.entity) ? ENTITY_LABELS[entry.entity as keyof typeof ENTITY_LABELS] : "Đối tượng khác"}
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
                      ? ` (mã #${entry.actorId}${entry.actorRole ? ` · ${ROLE_LABELS[entry.actorRole]}` : ""})`
                      : ""}
                    {entry.previousStatus && entry.nextStatus
                      ? ` · Trạng thái: ${statusLabel(entry.entity, entry.previousStatus)} → ${statusLabel(entry.entity, entry.nextStatus)}`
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
      <nav aria-label="Phân trang nhật ký" className="flex flex-wrap gap-3">
        <Button variant="outline" size="sm" disabled={pending || cursors.length === 0}
          onClick={() => setCursors((previous) => previous.slice(0, -1))}>
          Trang trước
        </Button>
        <Button variant="outline" size="sm" disabled={pending || !!loadError || logs.length <= PAGE_SIZE}
          onClick={() => {
            const last = filteredLogs.at(-1);
            if (last) setCursors((previous) => [...previous, { createdAt: last.createdAt, id: last.id }]);
          }}>
          Trang sau
        </Button>
      </nav>
    </div>
  );
}
