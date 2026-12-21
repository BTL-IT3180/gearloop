"use client";

import { useSyncExternalStore } from "react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Icon, type IconName } from "@/components/ui/icon";
import { formatDateTime, formatDayRange, formatShortDateTime } from "@/lib/format";
import { notificationKind } from "@/lib/notification-events";
import type { NotificationView } from "@/lib/notifications";

const events = {
  request: { label: "Yêu cầu thuê mới", variant: "info", icon: "calendar" },
  approved: { label: "Đã được duyệt", variant: "success", icon: "check" },
  rejected: { label: "Bị từ chối", variant: "danger", icon: "close" },
  renterCancelled: { label: "Người thuê đã hủy", variant: "warning", icon: "calendar" },
  ownerCancelled: { label: "Chủ thiết bị đã hủy", variant: "warning", icon: "calendar" },
  pickup: { label: "Đã nhận đồ", variant: "info", icon: "box" },
  returned: { label: "Đã trả đồ", variant: "success", icon: "box" },
  refunded: { label: "Đã hoàn lại tiền cọc", variant: "success", icon: "shield" },
  claimOpened: { label: "Khiếu nại mới", variant: "warning", icon: "info" },
  claimResolved: { label: "Đã phân xử", variant: "info", icon: "shield" },
  locked: { label: "Bị tạm khóa", variant: "danger", icon: "user" },
  suspended: { label: "Tin đăng bị tạm ẩn", variant: "warning", icon: "box" },
  matched: { label: "Khớp tìm kiếm đã lưu", variant: "info", icon: "search" },
} satisfies Record<string, { label: string; variant: BadgeVariant; icon: IconName }>;

function rowCopy(item: NotificationView, kind: keyof typeof events) {
  const title = item.bookingSummary?.itemTitle ?? item.itemSummary?.title;
  switch (kind) {
    case "locked":
      return { title: "Tài khoản của bạn", preview: "Liên hệ quản trị viên để biết thêm chi tiết." };
    case "suspended":
      return { title: title ?? "Thiết bị của bạn", preview: "Xem chi tiết trong danh sách thiết bị của bạn." };
    case "matched":
      return { title: title ?? "Thiết bị cho thuê", preview: "Kiểm tra lịch còn trống trước khi đặt thuê." };
    default: {
      const booking = item.bookingSummary;
      const preview = booking
        ? `${booking.renterName} · ${formatDayRange(booking.startDate, booking.endDate)}`
        : "Xem chi tiết đơn thuê.";
      return { title: title ?? "Đơn thuê thiết bị", preview };
    }
  }
}

// Dùng chung một đồng hồ cho cả danh sách, chỉ chạy khi có hàng hiển thị.
const listeners = new Set<() => void>();
let timer: number;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = window.setInterval(() => listeners.forEach((notify) => notify()), 60_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) clearInterval(timer);
  };
}

function currentMinute() {
  return Math.floor(Date.now() / 60_000);
}

function relativeTime(minutes: number) {
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  return `${Math.floor(minutes / 1440)} ngày trước`;
}

function NotificationTime({ createdAt }: { readonly createdAt: string }) {
  const minute = useSyncExternalStore<number | null>(subscribe, currentMinute, () => null);
  const absolute = formatDateTime(createdAt);
  return (
    <time
      dateTime={createdAt}
      aria-label={absolute}
      title={absolute}
      className="shrink-0 text-xs tabular-nums text-[var(--color-text-muted)]"
    >
      {minute === null
        ? formatShortDateTime(createdAt)
        : relativeTime(minute - Math.floor(Date.parse(createdAt) / 60_000))}
    </time>
  );
}

export function NotificationRow({ item }: { readonly item: NotificationView }) {
  const kind = notificationKind(item.code);
  const event = events[kind];
  const { title, preview } = rowCopy(item, kind);

  return (
    <span className="flex min-w-0 items-start gap-3 text-left text-sm font-normal">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--color-bg-muted)] text-[var(--color-navy-raised)]">
        <Icon name={event.icon} size={20} />
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-1 gap-1">
        <span className="flex min-w-0 items-center gap-2">
          {!item.isRead && (
            <span className="size-2 shrink-0 rounded-full bg-[var(--color-green)]">
              <span className="sr-only">Chưa đọc</span>
            </span>
          )}
          <span className={`min-w-0 flex-1 truncate text-[var(--color-navy)] ${item.isRead ? "font-normal" : "font-bold"}`}>
            {title}
          </span>
          <NotificationTime createdAt={item.createdAt} />
        </span>
        <span className="truncate text-xs leading-5 text-[var(--color-text-muted)]">{preview}</span>
        <Badge size="sm" variant={event.variant} className="justify-self-start">
          {event.label}
        </Badge>
      </span>
    </span>
  );
}
