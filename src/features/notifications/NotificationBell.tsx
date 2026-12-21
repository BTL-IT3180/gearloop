"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  NOTIFICATIONS_UPDATED_EVENT,
  dispatchNotificationsUpdated,
  type NotificationView,
} from "@/lib/notifications";
import { Icon } from "@/components/ui/icon";

type ApiNotificationsResponse = {
  data?: {
    items: NotificationView[];
    unreadCount: number;
  };
};

function formatTimeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<NotificationView[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/notifications?limit=8", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const body = (await response.json()) as ApiNotificationsResponse;
      if (body.data) {
        setItems(body.data.items);
        setUnreadCount(body.data.unreadCount);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trên chuông header để không phá thanh điều hướng.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, pathname]);

  useEffect(() => {
    function handleNotificationsUpdated(event: Event) {
      const detail = (event as CustomEvent<{ unreadCount?: number }>).detail;
      if (typeof detail?.unreadCount === "number") {
        setUnreadCount(Math.max(0, detail.unreadCount));
      }
      if (open) {
        void loadNotifications();
      }
    }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleNotificationsUpdated);
    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleNotificationsUpdated);
    };
  }, [loadNotifications, open]);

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
      try {
        const res = await fetch(`/api/notifications/${item.id}/read`, {
          method: "POST",
        });
        if (res.ok) {
          const body = (await res.json()) as {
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
        }
      } catch {
        // Vẫn điều hướng ngay cả khi đánh dấu đọc gặp lỗi tạm thời.
      }
    }
    setOpen(false);
    router.push(item.href);
  }

  async function handleMarkAllRead() {
    try {
      const res = await fetch("/api/notifications/read-all", {
        method: "POST",
      });
      if (!res.ok) return;
      setUnreadCount(0);
      dispatchNotificationsUpdated(0);
      setItems((prev) =>
        prev.map((entry) => ({
          ...entry,
          isRead: true,
          readAt: entry.readAt ?? new Date().toISOString(),
        })),
      );
    } catch {
      // Giữ trạng thái hiện tại nếu lỗi mạng.
    }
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
        aria-haspopup="menu"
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
                onClick={() => void handleMarkAllRead()}
              >
                Đọc tất cả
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
