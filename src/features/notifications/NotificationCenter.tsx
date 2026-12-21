"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { BookingStatus, Role } from "@prisma/client";
import { bookingListAnchor } from "@/lib/booking-anchors";
import {
  dispatchNotificationsUpdated,
  type NotificationView,
} from "@/lib/notifications";
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";

function bookingStatusVariant(status: BookingStatus): BadgeVariant {
  switch (status) {
    case "REQUESTED":
    case "DEPOSIT_HELD":
    case "RETURN_PENDING":
      return "warning";
    case "APPROVED":
    case "PICKED_UP":
    case "RETURNED":
      return "info";
    case "CLOSED":
    case "RESOLVED":
      return "success";
    case "CANCELLED":
    case "DISPUTED":
      return "danger";
  }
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

function formatDate(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : yyyyMmDd;
}

function formatVnd(amount: number): string {
  return `${amount.toLocaleString("vi-VN")} ₫`;
}

export function NotificationCenter({
  initialItems,
  initialUnreadCount,
  initialSelectedId,
  userRole,
}: {
  readonly initialItems: NotificationView[];
  readonly initialUnreadCount: number;
  readonly initialSelectedId: number | null;
  readonly userRole: Role;
}) {
  const [items, setItems] = useState<NotificationView[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [selectedId, setSelectedId] = useState<number | null>(
    initialSelectedId ?? initialItems[0]?.id ?? null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    dispatchNotificationsUpdated(initialUnreadCount);
  }, [initialUnreadCount]);

  const visibleItems =
    filter === "unread" ? items.filter((item) => !item.isRead) : items;
  const selected =
    items.find((item) => item.id === selectedId) ?? visibleItems[0] ?? null;
  const missingSelected =
    initialSelectedId !== null &&
    !items.some((item) => item.id === initialSelectedId);
  const bookingListPath =
    userRole === "OWNER" ? "/requests" : userRole === "RENTER" ? "/bookings" : null;
  const claimHref = selected && (selected.code === "NTF-010" || selected.code === "NTF-011") &&
    !selected.href.startsWith("/notifications?") ? selected.href : null;

  async function markRead(item: NotificationView) {
    setSelectedId(item.id);
    if (item.isRead || busyId === item.id) return;

    setBusyId(item.id);
    try {
      const response = await fetch(`/api/notifications/${item.id}/read`, {
        method: "POST",
      });
      if (!response.ok) return;
      const body = (await response.json()) as {
        data?: { notification: NotificationView; unreadCount: number };
      };
      if (body.data) {
        setUnreadCount(body.data.unreadCount);
        dispatchNotificationsUpdated(body.data.unreadCount);
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === item.id ? body.data!.notification : entry,
          ),
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      const response = await fetch("/api/notifications/read-all", {
        method: "POST",
      });
      if (!response.ok) return;
      const now = new Date().toISOString();
      setUnreadCount(0);
      dispatchNotificationsUpdated(0);
      setItems((prev) =>
        prev.map((entry) => ({
          ...entry,
          isRead: true,
          readAt: entry.readAt ?? now,
        })),
      );
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-navy)]">
            Trung tâm thông báo
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">
            Cập nhật trạng thái thực tế của các lượt thuê, khoản cọc và khiếu
            nại liên quan đến tài khoản của bạn.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:justify-end">
          <Button
            type="button"
            size="sm"
            variant={filter === "all" ? "primary" : "secondary"}
            className="min-h-10 w-full sm:w-auto"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            Tất cả ({items.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={filter === "unread" ? "primary" : "secondary"}
            className="min-h-10 w-full sm:w-auto"
            aria-pressed={filter === "unread"}
            onClick={() => setFilter("unread")}
          >
            Chưa đọc ({unreadCount})
          </Button>
          {unreadCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-10 w-full sm:w-auto"
              isLoading={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              Đánh dấu tất cả đã đọc
            </Button>
          )}
        </div>
      </div>

      {missingSelected && (
        <div
          role="status"
          className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-bg-base)] px-4 py-3 text-sm text-[var(--color-text-muted)]"
        >
          Thông báo được chọn không còn khả dụng hoặc không thuộc tài khoản của bạn.
        </div>
      )}

      {visibleItems.length === 0 ? (
        <EmptyState
          title={
            filter === "unread"
              ? "Không còn thông báo chưa đọc"
              : "Bạn chưa có thông báo nào"
          }
          description={
            filter === "unread"
              ? "Tất cả thông báo hiện tại đã được xem."
              : "Khi có yêu cầu thuê mới, thay đổi trạng thái lượt thuê hoặc cập nhật từ quản trị viên, thông báo sẽ hiển thị tại đây."
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="min-w-0 space-y-3">
            {visibleItems.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => void markRead(item)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand-primary)] ${
                    isSelected
                      ? "border-[var(--color-status-success-accent)] bg-[var(--color-status-success-surface)]"
                      : item.isRead
                        ? "border-[var(--color-border-subtle)] bg-white hover:border-[var(--color-border-hover)]"
                        : "border-amber-300 bg-amber-50/60 hover:border-amber-400"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-2">
                      {!item.isRead && (
                        <span
                          className="mt-2 inline-block h-2 w-2 shrink-0 rounded-full bg-amber-500"
                          aria-label="Chưa đọc"
                        />
                      )}
                      <span className="break-words font-semibold text-[var(--color-navy)]">
                        {item.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" size="sm">
                        {item.code}
                      </Badge>
                      {item.bookingSummary && (
                        <Badge
                          variant={bookingStatusVariant(
                            item.bookingSummary.status,
                          )}
                          size="sm"
                        >
                          {item.bookingSummary.statusLabel}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-[var(--color-text-main)]">
                    {item.message}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                    {formatDateTime(item.createdAt)}
                    {item.isRead ? " · Đã đọc" : " · Chưa đọc"}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <Card className="h-fit min-w-0 lg:sticky lg:top-6">
              <CardHeader>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <CardTitle className="min-w-0 break-words">
                    {selected.title}
                  </CardTitle>
                  <Badge
                    variant={selected.isRead ? "default" : "warning"}
                    className="w-fit shrink-0"
                  >
                    {selected.isRead ? "Đã đọc" : "Chưa đọc"}
                  </Badge>
                </div>
                <p className="text-xs leading-5 text-[var(--color-text-muted)]">
                  Mã sự kiện: {selected.code} ·{" "}
                  {formatDateTime(selected.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="space-y-4 text-sm leading-6 text-[var(--color-text-main)]">
                <p>{selected.message}</p>

                {selected.bookingSummary && (
                  <div className="space-y-3 rounded-lg bg-[var(--color-bg-base)] p-4 text-xs">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <span className="font-semibold text-[var(--color-navy)]">
                        Chi tiết lượt thuê #{selected.bookingSummary.id}
                      </span>
                      <Badge
                        variant={bookingStatusVariant(
                          selected.bookingSummary.status,
                        )}
                        size="sm"
                        className="w-fit"
                      >
                        {selected.bookingSummary.statusLabel}
                      </Badge>
                    </div>
                    <div className="grid gap-3 pt-1 leading-5 text-[var(--color-text-muted)] sm:grid-cols-2">
                      <div>
                        Thiết bị:{" "}
                        <strong className="font-medium text-[var(--color-navy)]">
                          {selected.bookingSummary.itemTitle}
                        </strong>
                      </div>
                      <div>
                        Người thuê:{" "}
                        <strong className="font-medium text-[var(--color-navy)]">
                          {selected.bookingSummary.renterName}
                        </strong>
                      </div>
                      <div>
                        Khung ngày:{" "}
                        <strong className="font-medium text-[var(--color-navy)]">
                          {formatDate(selected.bookingSummary.startDate)} –{" "}
                          {formatDate(selected.bookingSummary.endDate)}
                        </strong>
                      </div>
                      <div>
                        Tổng thuê:{" "}
                        <strong className="font-medium text-[var(--color-navy)] tabular-nums">
                          {formatVnd(selected.bookingSummary.totalVnd)}
                        </strong>
                      </div>
                      <div>
                        Tiền cọc:{" "}
                        <strong className="font-medium text-[var(--color-navy)] tabular-nums">
                          {formatVnd(selected.bookingSummary.depositVnd)}
                        </strong>
                      </div>
                    </div>

                    {selected.code === "NTF-001" && !selected.isActionable && (
                      <p className="border-t border-[var(--color-border-subtle)] pt-3 text-xs font-medium leading-5 text-red-700">
                        Yêu cầu thuê này không còn ở trạng thái chờ duyệt nên
                        không mở thao tác duyệt/từ chối.
                      </p>
                    )}
                  </div>
                )}
                {claimHref ? (
                  <Link
                    href={claimHref}
                    className="inline-flex min-h-10 items-center font-semibold text-[var(--color-green)] underline underline-offset-4"
                  >
                    Xem khiếu nại
                  </Link>
                ) : bookingListPath && selected.bookingSummary && (
                  <a
                    href={`${bookingListPath}#${bookingListAnchor(selected.bookingSummary.id)}`}
                    className="inline-flex min-h-10 items-center font-semibold text-[var(--color-green)] underline underline-offset-4"
                  >
                    Xem đơn thuê #{selected.bookingSummary.id}
                  </a>
                )}

                {!selected.bookingSummary && selected.itemSummary && (
                  <div className="rounded-lg bg-[var(--color-bg-base)] p-4 text-xs leading-5">
                    <p>
                      Thiết bị:{" "}
                      <strong className="font-medium text-[var(--color-navy)]">
                        {selected.itemSummary.title}
                      </strong>{" "}
                      ({selected.itemSummary.statusLabel})
                    </p>
                    {selected.code === "NTF-013" && (
                      <Link
                        href="/my-items"
                        className="mt-3 inline-block font-semibold text-[var(--color-green)] underline underline-offset-4"
                      >
                        Mở danh sách thiết bị của tôi
                      </Link>
                    )}
                    {selected.code === "NTF-014" && (
                      <Link
                        href={selected.href}
                        className="mt-3 inline-block font-semibold text-[var(--color-green)] underline underline-offset-4"
                      >
                        Xem thiết bị & kiểm tra lịch rảnh
                      </Link>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
