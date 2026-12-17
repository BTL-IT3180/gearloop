"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
} from "@/components/ui";
import { formatDayRange, formatVnd } from "@/features/items/format";
import type { ApiFailure, ApiSuccess } from "@/lib/api-response";
import { errorMessage } from "@/lib/error-catalog";
import {
  BOOKING_STATUS_LABELS,
  ITEM_STATUS_LABELS,
} from "@/lib/notifications";
import {
  ADMIN_REASON_MAX_LENGTH,
  validateModerationReasonClient,
} from "@/lib/validation/admin-item";
import type { AdminItemView } from "@/server/services/admin-item.service";

type ItemStatusFilter = "ALL" | "ACTIVE" | "SUSPENDED" | "ARCHIVED";

const auditDateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function itemStatusVariant(
  status: AdminItemView["status"],
): "success" | "danger" | "default" {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "SUSPENDED":
      return "danger";
    default:
      return "default";
  }
}

export function AdminItemManagement({
  initialItems,
}: {
  readonly initialItems: readonly AdminItemView[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<readonly AdminItemView[]>(initialItems);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ItemStatusFilter>("ALL");
  const [activeFormItemId, setActiveFormItemId] = useState<number | null>(null);
  const [reasonDrafts, setReasonDrafts] = useState<Record<number, string>>({});
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submittingItemId, setSubmittingItemId] = useState<number | null>(null);

  const counts = useMemo(() => {
    const active = items.filter((i) => i.status === "ACTIVE").length;
    const suspended = items.filter((i) => i.status === "SUSPENDED").length;
    const archived = items.filter((i) => i.status === "ARCHIVED").length;
    return { total: items.length, active, suspended, archived };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.name.toLowerCase().includes(q) ||
        item.owner.fullName.toLowerCase().includes(q) ||
        item.owner.email.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, statusFilter]);

  function openModerationForm(itemId: number) {
    setActiveFormItemId(itemId);
    setFieldError(null);
    setFormError(null);
  }

  function closeModerationForm() {
    setActiveFormItemId(null);
    setFieldError(null);
    setFormError(null);
  }

  async function refreshItemsList() {
    try {
      const response = await fetch("/api/admin/items");
      if (!response.ok) return;
      const body = (await response.json()) as ApiSuccess<AdminItemView[]>;
      if (Array.isArray(body.data)) {
        setItems(body.data);
      }
    } catch {
      // Bỏ qua lỗi làm mới phụ trợ
    }
  }

  async function handleModerationSubmit(
    event: FormEvent<HTMLFormElement>,
    item: AdminItemView,
  ) {
    event.preventDefault();
    const rawReason = reasonDrafts[item.id] ?? "";
    const validationError = validateModerationReasonClient(rawReason);
    if (validationError) {
      setFieldError(validationError);
      setFormError(null);
      return;
    }

    const action = item.status === "ACTIVE" ? "suspend" : "restore";
    setFieldError(null);
    setFormError(null);
    setStatusMessage(null);
    setSubmittingItemId(item.id);

    try {
      const response = await fetch(`/api/admin/items/${item.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rawReason.trim() }),
      });

      const payload = (await response.json()) as
        | ApiSuccess<AdminItemView>
        | ApiFailure;

      if (!response.ok || !("data" in payload)) {
        const message =
          "error" in payload ? payload.error : errorMessage("ERR-SYS-001");
        setFormError(message);
        if (
          "code" in payload &&
          (payload.code === "ERR-USR-024" ||
            payload.code === "ERR-USR-020" ||
            payload.code === "ERR-SYS-002")
        ) {
          await refreshItemsList();
        }
        return;
      }

      const updatedItem = payload.data;
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === updatedItem.id ? updatedItem : entry,
        ),
      );
      setReasonDrafts((prev) => ({ ...prev, [item.id]: "" }));
      setActiveFormItemId(null);
      setStatusMessage(
        action === "suspend"
          ? `Đã tạm ẩn tin đăng "${updatedItem.title}" và phát thông báo NTF-013 tới chủ thiết bị.`
          : `Đã bỏ ẩn tin đăng "${updatedItem.title}". Tin đăng đã hiển thị công khai trở lại.`,
      );
      router.refresh();
    } catch {
      setFormError(errorMessage("ERR-SYS-001"));
    } finally {
      setSubmittingItemId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Tổng tin đăng
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--color-text-main)]">
              {counts.total}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Đang mở
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {counts.active}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Bị tạm khóa
            </p>
            <p className="mt-1 text-2xl font-bold text-red-700">
              {counts.suspended}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Đã lưu trữ
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--color-text-muted)]">
              {counts.archived}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <Input
            id="admin-item-search"
            label="Tìm tin đăng"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Nhập tên thiết bị, danh mục hoặc chủ đồ..."
          />
        </div>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Lọc trạng thái tin đăng"
        >
          {(
            [
              { key: "ALL", label: "Tất cả" },
              { key: "ACTIVE", label: "Đang mở" },
              { key: "SUSPENDED", label: "Bị tạm khóa" },
              { key: "ARCHIVED", label: "Đã lưu trữ" },
            ] as const
          ).map((option) => (
            <Button
              key={option.key}
              variant={statusFilter === option.key ? "primary" : "outline"}
              size="sm"
              onClick={() => setStatusFilter(option.key)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {statusMessage}
        </div>
      )}

      {filteredItems.length === 0 ? (
        <EmptyState
          title="Không tìm thấy tin đăng phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái tin đăng."
        />
      ) : (
        <ul className="space-y-4">
          {filteredItems.map((item) => {
            const isFormOpen = activeFormItemId === item.id;
            const isSubmitting = submittingItemId === item.id;
            const draftReason = reasonDrafts[item.id] ?? "";
            const reasonInputId = `item-moderation-reason-${item.id}`;
            const canModerate =
              item.status === "ACTIVE" || item.status === "SUSPENDED";
            const isSuspending = item.status === "ACTIVE";

            return (
              <li key={item.id}>
                <Card data-testid={`item-card-${item.id}`}>
                  <CardContent className="space-y-4 pt-5">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.status === "ACTIVE" && item.owner.isActive ? (
                            <Link
                              href={`/items/${item.id}`}
                              className="text-base font-semibold text-[var(--color-text-main)] underline-offset-2 hover:underline"
                            >
                              {item.title}
                            </Link>
                          ) : (
                            <h2 className="text-base font-semibold text-[var(--color-text-main)]">
                              {item.title}
                            </h2>
                          )}
                          <Badge variant={itemStatusVariant(item.status)}>
                            {ITEM_STATUS_LABELS[item.status]}
                          </Badge>
                          {!item.owner.isActive && (
                            <Badge variant="warning">
                              Chủ đồ đang bị khóa
                            </Badge>
                          )}
                        </div>
                        <p className="break-words text-sm text-[var(--color-text-muted)]">
                          Tin #{item.id} · {item.category.name} · Giá trị thay thế{" "}
                          {formatVnd(item.replacementValueVnd)}
                        </p>
                        <p className="break-all text-xs text-[var(--color-text-muted)]">
                          Chủ thiết bị: {item.owner.fullName} ({item.owner.email})
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {!canModerate ? (
                          <span className="text-xs font-medium text-[var(--color-text-muted)]">
                            Đã lưu trữ bởi chủ thiết bị
                          </span>
                        ) : !isFormOpen ? (
                          <Button
                            variant={isSuspending ? "danger" : "primary"}
                            size="sm"
                            onClick={() => openModerationForm(item.id)}
                          >
                            {isSuspending ? "Ẩn tin đăng" : "Bỏ ẩn tin đăng"}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {item.activeBookings.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                        <p className="font-semibold">
                          Đang có {item.activeBookings.length} lượt thuê đang diễn ra (chặn ẩn tin với ERR-USR-024):
                        </p>
                        <ul className="space-y-1 text-xs">
                          {item.activeBookings.map((booking) => (
                            <li key={booking.id} className="break-words">
                              • Đơn #{booking.id} · Người thuê:{" "}
                              {booking.renterName} (
                              {formatDayRange(
                                booking.startDate,
                                booking.endDate,
                              )}
                              ) · {BOOKING_STATUS_LABELS[booking.status]}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {item.lastModeration && (
                      <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-3 text-xs text-[var(--color-text-muted)]">
                        <span className="font-semibold text-[var(--color-text-main)]">
                          Kiểm toán gần nhất:
                        </span>{" "}
                        {item.lastModeration.action === "item.suspend"
                          ? "Ẩn tin đăng"
                          : "Bỏ ẩn tin đăng"}{" "}
                        vào{" "}
                        {auditDateTime.format(
                          new Date(item.lastModeration.createdAt),
                        )}
                        {item.lastModeration.actorName
                          ? ` bởi ${item.lastModeration.actorName}`
                          : ""}
                        {item.lastModeration.reason
                          ? ` — Lý do: ${item.lastModeration.reason}`
                          : ""}
                      </div>
                    )}

                    {isFormOpen && canModerate && (
                      <form
                        onSubmit={(event) =>
                          handleModerationSubmit(event, item)
                        }
                        noValidate
                        className="space-y-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] p-4"
                      >
                        <div className="space-y-1.5">
                          <label
                            htmlFor={reasonInputId}
                            className="block text-sm font-medium text-[var(--color-text-main)]"
                          >
                            {isSuspending
                              ? "Lý do ẩn tin đăng *"
                              : "Lý do bỏ ẩn tin đăng *"}
                          </label>
                          <textarea
                            id={reasonInputId}
                            name="reason"
                            rows={3}
                            maxLength={ADMIN_REASON_MAX_LENGTH}
                            value={draftReason}
                            onChange={(event) => {
                              const value = event.target.value;
                              setReasonDrafts((prev) => ({
                                ...prev,
                                [item.id]: value,
                              }));
                              if (fieldError) setFieldError(null);
                              if (formError) setFormError(null);
                            }}
                            aria-invalid={
                              fieldError || formError ? "true" : undefined
                            }
                            placeholder="Nhập rõ lý do xử lý (tối thiểu 10 ký tự)..."
                            className={`w-full rounded-lg border bg-[var(--color-bg-surface)] px-3 py-2 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)] focus:outline-hidden focus:ring-2 ${
                              fieldError || formError
                                ? "border-[var(--color-status-error)] focus:ring-[var(--color-focus-danger)]"
                                : "border-[var(--color-border-control)] focus:ring-[var(--color-status-warning)]"
                            }`}
                          />
                          <p className="text-xs text-[var(--color-text-muted)]">
                            Tối thiểu 10 ký tự · Sẽ ghi bất biến vào AuditLog.
                          </p>
                          {fieldError && (
                            <p className="text-xs font-medium text-red-700">
                              {fieldError}
                            </p>
                          )}
                        </div>

                        {formError && (
                          <div
                            role="alert"
                            className="rounded-lg border border-[var(--color-status-error)] bg-red-50 px-3 py-2 text-sm text-red-700"
                          >
                            {formError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="submit"
                            variant={isSuspending ? "danger" : "primary"}
                            size="sm"
                            isLoading={isSubmitting}
                          >
                            {isSuspending
                              ? "Xác nhận ẩn tin đăng"
                              : "Xác nhận bỏ ẩn tin"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSubmitting}
                            onClick={closeModerationForm}
                          >
                            Hủy
                          </Button>
                        </div>
                      </form>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
