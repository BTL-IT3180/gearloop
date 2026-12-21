import {
  NOTIFICATIONS_UPDATED_EVENT,
  type NotificationCode,
  type NotificationView,
} from "./notifications";

const kinds = {
  "NTF-001": "request",
  "NTF-002": "approved",
  "NTF-003": "rejected",
  "NTF-005": "renterCancelled",
  "NTF-006": "ownerCancelled",
  "NTF-007": "pickup",
  "NTF-008": "returned",
  "NTF-009": "refunded",
  "NTF-010": "claimOpened",
  "NTF-011": "claimResolved",
  "NTF-012": "locked",
  "NTF-013": "suspended",
  "NTF-014": "matched",
} as const satisfies Record<NotificationCode, string>;

export function notificationKind(code: NotificationCode) {
  return kinds[code];
}

export const MARK_ALL_READ_LABEL = "Đánh dấu tất cả đã đọc";

type ReadUpdate = {
  unreadCount: number;
  notification?: NotificationView;
  readAllAt?: string;
};

export function onNotificationRead(listener: (update: ReadUpdate) => void) {
  function handleUpdate(event: Event) {
    listener((event as CustomEvent<ReadUpdate>).detail);
  }
  window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
  return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
}

export function applyNotificationRead(items: NotificationView[], update: ReadUpdate) {
  const { notification, readAllAt } = update;
  if (notification) {
    return items.map((item) => item.id === notification.id ? notification : item);
  }
  if (readAllAt) {
    return items.map((item) => item.isRead ? item : { ...item, isRead: true, readAt: readAllAt });
  }
  return items;
}

// Serialize writes across the bell and center so older counts cannot arrive last.
let pending: { target: number | "all"; result: Promise<void> } | undefined;

export function markNotificationsRead(target: number | "all"): Promise<void> {
  if (pending?.target === target || pending?.target === "all") return pending.result;
  const result = (pending?.result ?? Promise.resolve()).then(async () => {
    try {
      const path = target === "all" ? "read-all" : `${target}/read`;
      const response = await fetch(`/api/notifications/${path}`, { method: "POST" });
      if (!response.ok) return;
      const { data } = (await response.json()) as { data: ReadUpdate };
      window.dispatchEvent(new CustomEvent<ReadUpdate>(NOTIFICATIONS_UPDATED_EVENT, {
        detail: target === "all" ? { ...data, readAllAt: new Date().toISOString() } : data,
      }));
    } catch {
      // Giữ nguyên trạng thái đã đọc và vẫn cho phép mở liên kết khi mất mạng.
    } finally {
      if (pending?.result === result) pending = undefined;
    }
  });
  pending = { target, result };
  return result;
}
