"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BookingStatus, Role } from "@prisma/client";
import { formatDateTime, formatDay as formatDate, formatVnd } from "@/lib/format";
import { bookingListAnchor } from "@/lib/booking-anchors";
import type { NotificationView } from "@/lib/notifications";
import {
  applyNotificationRead,
  MARK_ALL_READ_LABEL,
  markNotificationsRead,
  notificationKind,
  onNotificationRead,
} from "@/lib/notification-events";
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

type NotificationCenterProps = {
  readonly initialItems: NotificationView[];
  readonly initialUnreadCount: number;
  readonly initialSelectedId: number | null;
  readonly userRole: Role;
};

export function NotificationCenter(props: NotificationCenterProps) {
  return <Inbox key={props.initialSelectedId} {...props} />;
}

const narrowScreen = "(width < 48rem)";

function subscribeToScreen(onChange: () => void) {
  const media = window.matchMedia(narrowScreen);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function Inbox({
  initialItems,
  initialUnreadCount,
  initialSelectedId,
  userRole,
}: NotificationCenterProps) {
  const [items, setItems] = useState<NotificationView[]>(initialItems);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [selectedId, setSelectedId] = useState<number | null>(
    initialSelectedId ?? initialItems[0]?.id ?? null,
  );
  const mobile = useSyncExternalStore(
    subscribeToScreen,
    () => window.matchMedia(narrowScreen).matches,
    () => false,
  );
  const [detailOpen, setDetailOpen] = useState(
    () => initialSelectedId !== null && initialItems.some((item) => item.id === initialSelectedId),
  );
  const selectedOption = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const unreadFilter = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => onNotificationRead((update) => {
    if (selectedOption.current === document.activeElement) restoreFocus.current = true;
    setUnreadCount(update.unreadCount);
    setItems((prev) => applyNotificationRead(prev, update));
  }), []);

  const visibleItems =
    filter === "unread" ? items.filter((item) => !item.isRead) : items;
  const active = visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0];
  const missingSelected =
    initialSelectedId !== null &&
    !items.some((item) => item.id === initialSelectedId);
  // An opened mobile detail outlives its row in the unread filter.
  const showDetail = mobile && detailOpen;
  const selected = showDetail ? items.find((item) => item.id === selectedId) : active;

  useEffect(() => {
    if (showDetail) backButton.current?.focus();
  }, [showDetail]);

  useEffect(() => {
    if (!showDetail && restoreFocus.current) {
      (selectedOption.current ?? unreadFilter.current)?.focus();
    }
    restoreFocus.current = false;
  }, [showDetail, active, items]);

  const bookingListPath =
    userRole === "OWNER" ? "/requests" : userRole === "RENTER" ? "/bookings" : null;
  const kind = selected && notificationKind(selected.code);
  const claimHref =
    selected && (kind === "claimOpened" || kind === "claimResolved") &&
    !selected.href.startsWith("/notifications?") ? selected.href : null;

  function selectItem(item: NotificationView, open = true) {
    setSelectedId(item.id);
    setDetailOpen(mobile && open);
    if (open && !item.isRead) void markNotificationsRead(item.id);
  }

  function changeFilter(next: "all" | "unread") {
    setDetailOpen(false);
    setFilter(next);
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markNotificationsRead("all");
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
            Cập nhật trạng thái thực tế của các đơn thuê, khoản cọc và khiếu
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
            onClick={() => changeFilter("all")}
          >
            Tất cả ({items.length})
          </Button>
          <Button
            ref={unreadFilter}
            type="button"
            size="sm"
            variant={filter === "unread" ? "primary" : "secondary"}
            className="min-h-10 w-full sm:w-auto"
            aria-pressed={filter === "unread"}
            onClick={() => changeFilter("unread")}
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
              {MARK_ALL_READ_LABEL}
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

      {!selected ? (
        <EmptyState
          title={
            filter === "unread"
              ? "Không còn thông báo chưa đọc"
              : "Bạn chưa có thông báo nào"
          }
          description={
            filter === "unread"
              ? "Tất cả thông báo hiện tại đã được xem."
                     : "Khi có yêu cầu thuê mới, thay đổi trạng thái đơn thuê hoặc cập nhật từ quản trị viên, thông báo sẽ hiển thị tại đây."
          }
        />
      ) : (
        <Card className="grid overflow-clip wrap-anywhere md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div
            role="listbox"
            aria-label="Danh sách thông báo"
            className={`min-w-0 divide-y divide-[var(--color-border-subtle)] md:border-r md:border-[var(--color-border-subtle)] ${showDetail ? "hidden" : ""}`}
          >
            {visibleItems.map((item, index) => {
              const isSelected = active?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  ref={isSelected ? selectedOption : null}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => selectItem(item)}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                    event.preventDefault();
                    const next = visibleItems[index + (event.key === "ArrowDown" ? 1 : -1)];
                    if (!next) return;
                    restoreFocus.current = true;
                    selectItem(next, !mobile);
                  }}
                  className={`block w-full border-l-4 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-navy)] ${
                    isSelected
                      ? "border-l-[var(--color-brand-primary)] bg-[var(--color-brand-light)]"
                      : "border-l-transparent hover:bg-[var(--color-bg-subtle)]"
                  }`}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-2">
                      {!item.isRead && (
                        <span className="mt-2 size-2 shrink-0 rounded-full bg-[var(--color-status-warning)]">
                          <span className="sr-only">Chưa đọc</span>
                        </span>
                      )}
                      <span className={`text-[var(--color-navy)] ${item.isRead ? "font-normal" : "font-bold"}`}>
                        {item.title}
                      </span>
                    </div>
                    {item.bookingSummary && (
                      <Badge
                        variant={bookingStatusVariant(item.bookingSummary.status)}
                        size="sm"
                        className="w-fit"
                      >
                        {item.bookingSummary.statusLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-3 text-sm leading-6 text-[var(--color-text-main)]">
                    {item.message}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                    {formatDateTime(item.createdAt)}
                  </p>
                </button>
              );
            })}
          </div>

          {(!mobile || showDetail) && (
            <div className="h-fit min-w-0 md:sticky md:top-34">
              {showDetail && (
                <Button
                  ref={backButton}
                  variant="ghost"
                  className="ml-1 mt-2"
                  onClick={() => {
                    restoreFocus.current = true;
                    setDetailOpen(false);
                  }}
                >
                  Quay lại danh sách
                </Button>
              )}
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
                  {formatDateTime(selected.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="space-y-4 text-sm leading-6 text-[var(--color-text-main)]">
                <p>{selected.message}</p>

                {selected.bookingSummary && (
                  <div className="space-y-3 rounded-lg bg-[var(--color-bg-base)] p-4 text-xs">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <span className="font-semibold text-[var(--color-navy)]">
                        Chi tiết đơn thuê #{selected.bookingSummary.id}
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

                    {kind === "request" && !selected.isActionable && (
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
                    {kind === "suspended" && (
                      <Link
                        href="/my-items"
                        className="mt-3 inline-block font-semibold text-[var(--color-green)] underline underline-offset-4"
                      >
                        Mở danh sách thiết bị của tôi
                      </Link>
                    )}
                    {kind === "matched" && (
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
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
