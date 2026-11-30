"use client";

import Link from "next/link";
import { useState } from "react";
import type { BookingStatus } from "@prisma/client";
import type { NotificationView } from "@/lib/notifications";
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
}: {
  readonly initialItems: NotificationView[];
  readonly initialUnreadCount: number;
  readonly initialSelectedId: number | null;
}) {
  const [items, setItems] = useState<NotificationView[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [selectedId, setSelectedId] = useState<number | null>(
    initialSelectedId ?? initialItems[0]?.id ?? null,
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const visibleItems =
    filter === "unread" ? items.filter((item) => !item.isRead) : items;
  const selected =
    items.find((item) => item.id === selectedId) ?? visibleItems[0] ?? null;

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Trung tâm thông báo
          </h1>
          <p className="text-sm text-slate-600">
            Cập nhật trạng thái thực tế của các lượt thuê, khoản cọc và khiếu
            nại liên quan đến tài khoản của bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={filter === "all" ? "primary" : "secondary"}
            onClick={() => setFilter("all")}
          >
            Tất cả ({items.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={filter === "unread" ? "primary" : "secondary"}
            onClick={() => setFilter("unread")}
          >
            Chưa đọc ({unreadCount})
          </Button>
          {unreadCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              isLoading={markingAll}
              onClick={() => void handleMarkAllRead()}
            >
              Đánh dấu tất cả đã đọc
            </Button>
          )}
        </div>
      </div>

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
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="space-y-3">
            {visibleItems.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void markRead(item)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${
                    isSelected
                      ? "border-emerald-700 bg-emerald-50/40"
                      : item.isRead
                        ? "border-slate-200 bg-white hover:border-slate-300"
                        : "border-amber-300 bg-amber-50/40 hover:border-amber-400"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {!item.isRead && (
                        <span
                          className="inline-block h-2 w-2 rounded-full bg-amber-500"
                          aria-label="Chưa đọc"
                        />
                      )}
                      <span className="font-semibold text-slate-900">
                        {item.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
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
                  <p className="mt-2 text-sm text-slate-700">{item.message}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {formatDateTime(item.createdAt)}
                    {item.isRead ? " · Đã đọc" : " · Chưa đọc"}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <Card className="h-fit">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{selected.title}</CardTitle>
                  <Badge variant={selected.isRead ? "default" : "warning"}>
                    {selected.isRead ? "Đã đọc" : "Chưa đọc"}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500">
                  Mã sự kiện: {selected.code} ·{" "}
                  {formatDateTime(selected.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-slate-700">
                <p>{selected.message}</p>

                {selected.bookingSummary && (
                  <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Chi tiết lượt thuê #{selected.bookingSummary.id}
                      </span>
                      <Badge
                        variant={bookingStatusVariant(
                          selected.bookingSummary.status,
                        )}
                        size="sm"
                      >
                        {selected.bookingSummary.statusLabel}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-slate-600">
                      <div>
                        Thiết bị:{" "}
                        <strong className="text-slate-900">
                          {selected.bookingSummary.itemTitle}
                        </strong>
                      </div>
                      <div>
                        Người thuê:{" "}
                        <strong className="text-slate-900">
                          {selected.bookingSummary.renterName}
                        </strong>
                      </div>
                      <div>
                        Khung ngày:{" "}
                        <strong className="text-slate-900">
                          {formatDate(selected.bookingSummary.startDate)} –{" "}
                          {formatDate(selected.bookingSummary.endDate)}
                        </strong>
                      </div>
                      <div>
                        Tổng thuê:{" "}
                        <strong className="text-slate-900">
                          {formatVnd(selected.bookingSummary.totalVnd)}
                        </strong>
                      </div>
                      <div>
                        Tiền cọc:{" "}
                        <strong className="text-slate-900">
                          {formatVnd(selected.bookingSummary.depositVnd)}
                        </strong>
                      </div>
                    </div>

                    {selected.code === "NTF-001" && !selected.isActionable && (
                      <p className="pt-2 text-xs font-medium text-red-700">
                        Yêu cầu thuê này không còn ở trạng thái chờ duyệt nên
                        không mở thao tác duyệt/từ chối.
                      </p>
                    )}
                  </div>
                )}

                {!selected.bookingSummary && selected.itemSummary && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs">
                    <p>
                      Thiết bị:{" "}
                      <strong className="text-slate-900">
                        {selected.itemSummary.title}
                      </strong>{" "}
                      ({selected.itemSummary.statusLabel})
                    </p>
                    {selected.code === "NTF-013" && (
                      <Link
                        href="/my-items"
                        className="mt-2 inline-block font-medium text-emerald-800 underline"
                      >
                        Mở danh sách thiết bị của tôi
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
