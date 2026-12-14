"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card, CardContent, EmptyState, Input } from "@/components/ui";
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

const auditDateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

function actionVariant(
  action: string,
): "danger" | "success" | "warning" | "info" | "default" {
  if (action === "user.lock" || action === "item.suspend") return "danger";
  if (action === "user.unlock" || action === "item.restore") return "success";
  if (action.startsWith("claim.")) return "warning";
  if (MODERATION_ACTIONS.has(action)) return "info";
  return "default";
}

export function AdminAuditLogViewer({
  initialLogs,
}: {
  readonly initialLogs: readonly AdminAuditLogView[];
}) {
  const [scope, setScope] = useState<ScopeFilter>("ALL");
  const [entityFilter, setEntityFilter] = useState<EntityFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialLogs.filter((entry) => {
      if (scope === "MODERATION" && !MODERATION_ACTIONS.has(entry.action)) {
        return false;
      }
      if (entityFilter !== "ALL" && entry.entity !== entityFilter) {
        return false;
      }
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
  }, [initialLogs, scope, entityFilter, searchQuery]);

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

      {filteredLogs.length === 0 ? (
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
                      {auditDateTime.format(new Date(entry.createdAt))}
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
