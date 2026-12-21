"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Role } from "@prisma/client";
import type { NotificationView } from "@/lib/notifications";
import {
  applyNotificationRead,
  MARK_ALL_READ_LABEL,
  markNotificationsRead,
  onNotificationRead,
} from "@/lib/notification-events";
import { Button, ButtonLink, Card } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { NotificationDetail } from "./NotificationDetail";
import { NotificationRow } from "./NotificationRow";

type NotificationCenterProps = {
  readonly initialItems: NotificationView[];
  readonly initialUnreadCount: number;
  readonly initialSelectedId: number | null;
  readonly userRole: Role;
  readonly total: number;
  readonly page: number;
  readonly pageCount: number;
  readonly unreadOnly: boolean;
};

const narrowScreen = "(width < 48rem)";

function subscribeToScreen(onChange: () => void) {
  const media = window.matchMedia(narrowScreen);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function NotificationCenter({
  initialItems,
  initialUnreadCount,
  initialSelectedId,
  userRole,
  total,
  page,
  pageCount,
  unreadOnly,
}: NotificationCenterProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [serverItems, setServerItems] = useState(initialItems);
  // Accept a refilled page without replacing the open detail or its focus.
  if (serverItems !== initialItems) {
    setServerItems(initialItems);
    setItems(initialItems);
    setUnreadCount(initialUnreadCount);
  }
  const [selection, setSelection] = useState(() =>
    initialItems.find((item) => item.id === initialSelectedId),
  );
  const [missingSelected] = useState(initialSelectedId !== null && !selection);
  const mobile = useSyncExternalStore(
    subscribeToScreen,
    () => window.matchMedia(narrowScreen).matches,
    () => false,
  );
  const [detailOpen, setDetailOpen] = useState(Boolean(selection));
  const selectedOption = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const unreadFilter = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => onNotificationRead((update) => {
    if (selectedOption.current === document.activeElement) restoreFocus.current = true;
    setUnreadCount(update.unreadCount);
    setItems((prev) => applyNotificationRead(prev, update));
    if (!unreadOnly) return;
    if (update.readAllAt) {
      setSelection(undefined);
      setDetailOpen(false);
    } else if (update.notification) {
      setSelection((prev) => prev?.id === update.notification?.id ? update.notification : prev);
    }
    if (pageCount > 1) router.refresh();
  }), [pageCount, router, unreadOnly]);

  const visibleItems = unreadOnly ? items.filter((item) => !item.isRead) : items;
  const current = visibleItems.find((item) => item.id === selection?.id);
  const tabStop = current ?? visibleItems[0];
  // Reading removes the option, not the detail the user just opened.
  const selected = current ?? selection ?? tabStop;
  const showDetail = mobile && detailOpen;

  useEffect(() => {
    if (showDetail) backButton.current?.focus();
  }, [showDetail]);

  useEffect(() => {
    if (!showDetail && restoreFocus.current) {
      (selectedOption.current ?? unreadFilter.current)?.focus();
    }
    restoreFocus.current = false;
  }, [showDetail, tabStop, items]);

  function selectItem(item: NotificationView, open = true) {
    setSelection(item);
    setDetailOpen(mobile && open);
    if (open && !item.isRead) void markNotificationsRead(item.id);
  }

  function pageHref(next: number) {
    return `/notifications?page=${next}${unreadOnly ? "&filter=unread" : ""}`;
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
    <Card className={`grid overflow-clip wrap-anywhere ${selected ? "md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]" : ""}`}>
      <div className={`min-w-0 ${selected ? "md:border-r md:border-[var(--color-border-subtle)]" : ""} ${showDetail ? "hidden" : ""}`}>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border-subtle)] p-3 tabular-nums">
          <Button
            type="button"
            size="sm"
            variant={unreadOnly ? "secondary" : "primary"}
            aria-pressed={!unreadOnly}
            onClick={() => router.push("/notifications")}
          >
            Tất cả ({total})
          </Button>
          <Button
            ref={unreadFilter}
            type="button"
            size="sm"
            variant={unreadOnly ? "primary" : "secondary"}
            aria-pressed={unreadOnly}
            onClick={() => router.push("/notifications?filter=unread")}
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
              {MARK_ALL_READ_LABEL}
            </Button>
          )}
        </div>
        {missingSelected && (
          <div role="status" className="bg-[var(--color-bg-base)] px-4 py-3 text-sm text-[var(--color-text-muted)]">
            Thông báo được chọn không còn khả dụng hoặc không thuộc tài khoản của bạn.
          </div>
        )}
        {visibleItems.length === 0 ? (
          <div role="status" className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-[var(--color-text-muted)]">
            <Icon name="bell" size={24} />
            {unreadOnly
              ? unreadCount > 0 ? "Đang tải thông báo…" : "Không còn thông báo chưa đọc"
              : "Bạn chưa có thông báo nào"}
          </div>
        ) : (
          <div
            role="listbox"
            aria-label="Danh sách thông báo"
            className="divide-y divide-[var(--color-border-subtle)]"
          >
            {visibleItems.map((item, index) => {
              const isSelected = selected?.id === item.id;
              const isTabStop = tabStop?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  ref={isTabStop ? selectedOption : null}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isTabStop ? 0 : -1}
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
                  <NotificationRow item={item} />
                </button>
              );
            })}
          </div>
        )}
        {pageCount > 1 && (!unreadOnly || unreadCount > 0) && (
          <nav
            aria-label="Phân trang thông báo"
            className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--color-border-subtle)] p-3"
          >
            {page > 1 && (
              <ButtonLink size="sm" variant="secondary" href={pageHref(page - 1)} rel="prev">
                Trang trước
              </ButtonLink>
            )}
            <span aria-current="page" className="text-sm tabular-nums text-[var(--color-text-muted)]">
              {page} / {pageCount}
            </span>
            {page < pageCount && (
              <ButtonLink size="sm" variant="secondary" href={pageHref(page + 1)} rel="next">
                Trang sau
              </ButtonLink>
            )}
          </nav>
        )}
      </div>

      {selected && (!mobile || showDetail) && (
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
          <NotificationDetail item={selected} userRole={userRole} />
        </div>
      )}
    </Card>
  );
}
