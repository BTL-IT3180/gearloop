"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NotificationView } from "@/lib/notifications";
import {
  applyNotificationRead,
  MARK_ALL_READ_LABEL,
  markNotificationsRead,
  onNotificationRead,
} from "@/lib/notification-events";
import { formatShortDateTime as formatTimeLabel } from "@/lib/format";
import { Icon } from "@/components/ui/icon";

type ApiNotificationsResponse = {
  data?: {
    items: NotificationView[];
    unreadCount: number;
  };
};

export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<NotificationView[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);

  const loadNotifications = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const response = await fetch("/api/notifications?limit=8", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return;
      const body = (await response.json()) as ApiNotificationsResponse;
      if (body.data && !controller.signal.aborted) {
        setItems(body.data.items);
        setUnreadCount(body.data.unreadCount);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trên chuông header để không phá thanh điều hướng.
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [loadNotifications, pathname]);

  useEffect(() => onNotificationRead((update) => {
    request.current?.abort();
    request.current = null;
    setLoading(false);
    setUnreadCount(update.unreadCount);
    setItems((prev) => applyNotificationRead(prev, update));
  }), []);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  async function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      await loadNotifications();
    }
  }

  async function handleOpenItem(item: NotificationView) {
    if (!item.isRead) {
      setBusy(true);
      await markNotificationsRead(item.id);
      setBusy(false);
    }
    setOpen(false);
    router.push(item.href);
  }

  async function handleMarkAllRead() {
    setBusy(true);
    await markNotificationsRead("all");
    setBusy(false);
  }

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div className="notification-bell" ref={containerRef}>
      <button
        type="button"
        className="notification-bell-button"
        aria-label={
          unreadCount > 0
            ? `Thông báo (${unreadCount} chưa đọc)`
            : "Thông báo"
        }
        aria-expanded={open}
        onClick={() => void handleToggle()}
      >
        <Icon name="bell" size={19} />
        {unreadCount > 0 && (
          <span className="notification-bell-badge" aria-hidden="true">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          className="notification-bell-panel"
          role="region"
          aria-label="Danh sách thông báo gần đây"
        >
          <div className="notification-bell-header">
            <strong>Thông báo</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notification-bell-mark-all"
                disabled={busy || loading}
                onClick={() => void handleMarkAllRead()}
              >
                {MARK_ALL_READ_LABEL}
              </button>
            )}
          </div>

          <div className="notification-bell-list">
            {loading && items.length === 0 ? (
              <p className="notification-bell-empty">Đang tải thông báo...</p>
            ) : items.length === 0 ? (
              <p className="notification-bell-empty">
                Bạn chưa có thông báo nào.
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`notification-bell-item${item.isRead ? "" : " is-unread"}`}
                  disabled={busy || loading}
                  onClick={() => void handleOpenItem(item)}
                >
                  <span className="notification-bell-item-top">
                    <span className="notification-bell-item-title">
                      {item.title}
                    </span>
                    <span className="notification-bell-item-time">
                      {formatTimeLabel(item.createdAt)}
                    </span>
                  </span>
                  <span className="notification-bell-item-message">
                    {item.message}
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="notification-bell-footer">
            <Link href="/notifications" onClick={() => setOpen(false)}>
              Xem tất cả thông báo
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
