import type { BookingStatus, ClaimStatus, ItemStatus } from "@prisma/client";
import { bookingListAnchor } from "./booking-anchors";

/**
 * 13 mã sự kiện thông báo đang kích hoạt (12 mã B3 + NTF-014 cho US-014).
 * NTF-004 bị loại theo Q3 (không triển khai trạng thái EXPIRED).
 */
export const ACTIVE_NOTIFICATION_CODES = [
  "NTF-001",
  "NTF-002",
  "NTF-003",
  "NTF-005",
  "NTF-006",
  "NTF-007",
  "NTF-008",
  "NTF-009",
  "NTF-010",
  "NTF-011",
  "NTF-012",
  "NTF-013",
  "NTF-014",
] as const;

export type NotificationCode = (typeof ACTIVE_NOTIFICATION_CODES)[number];

const ACTIVE_CODE_SET: ReadonlySet<string> = new Set(ACTIVE_NOTIFICATION_CODES);

export function isActiveNotificationCode(
  code: string,
): code is NotificationCode {
  return ACTIVE_CODE_SET.has(code);
}

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  REQUESTED: "Chờ duyệt",
  DEPOSIT_HELD: "Chờ duyệt (đã giữ cọc)",
  APPROVED: "Đã xác nhận",
  PICKED_UP: "Đang thuê",
  RETURN_PENDING: "Chờ xác nhận trả",
  RETURNED: "Đã trả đồ",
  CLOSED: "Hoàn tất",
  DISPUTED: "Đang tranh chấp",
  RESOLVED: "Đã phân xử",
  CANCELLED: "Đã hủy",
};

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  ACTIVE: "Đang mở",
  ARCHIVED: "Đã lưu trữ",
  SUSPENDED: "Bị tạm khóa",
};

export type NotificationBookingSnapshot = {
  id: number;
  status: BookingStatus;
  startDate: Date | string;
  endDate: Date | string;
  totalVnd: number;
  depositVnd: number;
  rentalRefundPolicyVnd: number;
  claims?: readonly {
    id: number;
    status: ClaimStatus;
    amountAwardedVnd: number | null;
    resolutionReason?: string | null;
  }[];
  ledgerEntries?: readonly { eventKey: string; reason: string }[];
  renter: { id: number; fullName: string };
  item: { id: number; title: string; status: ItemStatus; ownerId?: number };
};

export type NotificationItemSnapshot = {
  id: number;
  title: string;
  status: ItemStatus;
};

export type NotificationRecord = {
  id: number;
  userId: number;
  code: string;
  bookingId: number | null;
  itemId: number | null;
  readAt: Date | string | null;
  createdAt: Date | string;
  booking: NotificationBookingSnapshot | null;
  item: NotificationItemSnapshot | null;
};

export type NotificationView = {
  id: number;
  code: NotificationCode;
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  bookingId: number | null;
  itemId: number | null;
  href: string;
  isActionable: boolean;
  currentBookingStatus: BookingStatus | null;
  currentBookingStatusLabel: string | null;
  bookingSummary: {
    id: number;
    itemTitle: string;
    renterName: string;
    startDate: string;
    endDate: string;
    totalVnd: number;
    depositVnd: number;
    status: BookingStatus;
    statusLabel: string;
  } | null;
  itemSummary: {
    id: number;
    title: string;
    status: ItemStatus;
    statusLabel: string;
  } | null;
};

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toUtcDateLabel(value: Date | string): string {
  const iso = toIsoString(value).slice(0, 10);
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

function formatVnd(amount: number): string {
  return `${amount.toLocaleString("vi-VN")} ₫`;
}

function isPendingOwnerReview(status: BookingStatus): boolean {
  return status === "REQUESTED" || status === "DEPOSIT_HELD";
}

/**
 * Dựng nội dung hiển thị động tại thời điểm đọc (theo B3 & AC-006-03),
 * luôn phản ánh trạng thái hiện tại của booking/item.
 */
export function formatNotification(record: NotificationRecord): NotificationView {
  if (!isActiveNotificationCode(record.code)) {
    throw new Error(`Unsupported notification code: ${record.code}`);
  }

  const code = record.code;
  const booking = record.booking;
  const item = record.item ?? booking?.item ?? null;
  const itemTitle = item?.title ?? "Thiết bị";
  const bookingStatusLabel = booking
    ? BOOKING_STATUS_LABELS[booking.status]
    : null;
  const dateRange = booking
    ? `${toUtcDateLabel(booking.startDate)} – ${toUtcDateLabel(booking.endDate)}`
    : null;
  const financeNote = booking
    ? `Tổng thuê ${formatVnd(booking.totalVnd)} · Cọc ${formatVnd(booking.depositVnd)}`
    : null;

  let title = "Thông báo từ GearLoop";
  let message = "Bạn có một cập nhật mới trên GearLoop.";
  let isActionable = false;
  let href = `/notifications?selected=${record.id}`;

  switch (code) {
    case "NTF-001": {
      const isOwner =
        !booking ||
        booking.item.ownerId === undefined ||
        record.userId === booking.item.ownerId;
      if (booking && isPendingOwnerReview(booking.status) && isOwner) {
        title = "Yêu cầu thuê mới · Chờ duyệt";
        message = `${booking.renter.fullName} muốn thuê "${itemTitle}" (${dateRange}). ${financeNote}. Trạng thái hiện tại: ${bookingStatusLabel}.`;
        isActionable = true;
        href = `/requests#${bookingListAnchor(booking.id)}`;
      } else if (booking && !isOwner) {
        title = `Yêu cầu thuê (${bookingStatusLabel})`;
        message = `Bạn không còn quyền xử lý yêu cầu thuê "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`;
        isActionable = false;
      } else if (booking) {
        title = `Yêu cầu thuê (${bookingStatusLabel})`;
        message = `Yêu cầu thuê "${itemTitle}" (${dateRange}) của ${booking.renter.fullName} hiện đã chuyển sang trạng thái ${bookingStatusLabel} — không cần phản hồi thêm.`;
        isActionable = false;
      } else {
        title = "Yêu cầu thuê mới";
        message = `Có yêu cầu thuê mới cho thiết bị "${itemTitle}".`;
      }
      break;
    }
    case "NTF-002": {
      title = "Yêu cầu thuê đã được duyệt";
      message = booking
        ? `Chủ thiết bị đã duyệt lượt thuê "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Yêu cầu thuê "${itemTitle}" của bạn đã được duyệt.`;
      break;
    }
    case "NTF-003": {
      title = "Yêu cầu thuê bị từ chối";
      message = booking
        ? `Chủ thiết bị đã từ chối yêu cầu thuê "${itemTitle}" (${dateRange}). Tiền cọc được giải phóng theo quy định. Trạng thái: ${bookingStatusLabel}.`
        : `Yêu cầu thuê "${itemTitle}" đã bị từ chối.`;
      break;
    }
    case "NTF-005": {
      title = "Người thuê đã hủy lượt thuê";
      message = booking
        ? `${booking.renter.fullName} đã hủy lượt thuê "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Người thuê đã hủy lượt thuê "${itemTitle}".`;
      break;
    }
    case "NTF-006": {
      title = "Chủ thiết bị đã hủy lượt thuê";
      message = booking
        ? `Chủ thiết bị đã hủy lượt thuê "${itemTitle}" (${dateRange}). Khoản cọc được hoàn lại theo quy định. Tiền thuê đủ điều kiện hoàn (mô phỏng): ${formatVnd(booking.rentalRefundPolicyVnd)}. Voucher 10% cho lượt kế tiếp đã được cấp. Trạng thái: ${bookingStatusLabel}.`
        : `Chủ thiết bị đã hủy lượt thuê "${itemTitle}".`;
      break;
    }
    case "NTF-007": {
      title = "Người thuê đã xác nhận nhận đồ";
      message = booking
        ? `${booking.renter.fullName} đã xác nhận nhận "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Lượt thuê "${itemTitle}" đã được xác nhận nhận đồ.`;
      break;
    }
    case "NTF-008": {
      title = "Chủ thiết bị đã xác nhận trả đồ";
      message = booking
        ? `Chủ thiết bị đã xác nhận trả "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Thiết bị "${itemTitle}" đã được xác nhận trả.`;
      break;
    }
    case "NTF-009": {
      title = "Hệ thống đã tự động nhả cọc";
      message = booking
        ? `Khoản cọc ${formatVnd(booking.depositVnd)} của lượt thuê "${itemTitle}" (${dateRange}) đã được tự động nhả sau 48 giờ. Trạng thái: ${bookingStatusLabel}.`
        : `Khoản cọc của lượt thuê "${itemTitle}" đã được tự động nhả.`;
      break;
    }
    case "NTF-010": {
      title = "Khiếu nại hư hỏng mới được mở";
      message = booking
        ? `Có khiếu nại liên quan đến lượt thuê "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Có khiếu nại hư hỏng mới cần xem xét.`;
      const claim = booking?.claims?.[0];
      isActionable = claim?.status === "OPEN" || claim?.status === "UNDER_REVIEW";
      if (booking && claim) {
        const isParticipant = record.userId === booking.renter.id || record.userId === booking.item.ownerId;
        href = isParticipant ? `/bookings/${booking.id}/handover` : `/disputes/${claim.id}`;
      }
      break;
    }
    case "NTF-011": {
      title = "Khiếu nại đã được phân xử";
      message = booking
        ? `Quản trị viên đã hoàn tất phân xử cho lượt thuê "${itemTitle}" (${dateRange}). Trạng thái hiện tại: ${bookingStatusLabel}.`
        : `Khiếu nại cho "${itemTitle}" đã được quản trị viên phân xử.`;
      const claim = booking?.claims?.[0];
      const award = claim?.amountAwardedVnd;
      if (booking && claim && award != null) {
        message += ` Trừ cọc ${formatVnd(award)}, hoàn cọc ${formatVnd(booking.depositVnd - award)}.`;
        href = `/bookings/${booking.id}/handover`;
      }
      // Lý do lưu ở dòng sổ cọc của phán quyết (#359); thiếu thì lấy từ AuditLog claim.resolve (#294).
      const ledgerReason = claim
        ? booking?.ledgerEntries?.find(
            (entry) => entry.eventKey === `claim:${claim.id}:resolve` && entry.reason.trim().length > 0,
          )?.reason
        : undefined;
      const reason = (ledgerReason ?? claim?.resolutionReason ?? "").trim();
      if (reason) {
        message += ` Lý do phân xử: ${reason}${reason.endsWith(".") ? "" : "."}`;
      }
      break;
    }
    case "NTF-012": {
      title = "Tài khoản đã bị tạm khóa";
      message =
        "Tài khoản của bạn đã bị quản trị viên tạm khóa. Vui lòng liên hệ quản trị viên để biết thêm chi tiết.";
      break;
    }
    case "NTF-013": {
      title = "Tin đăng đã bị tạm ẩn bởi quản trị viên";
      message = item
        ? `Tin đăng "${item.title}" hiện đang ở trạng thái ${ITEM_STATUS_LABELS[item.status]}.`
        : "Một tin đăng của bạn đã bị quản trị viên tạm ẩn.";
      href = "/my-items";
      break;
    }
    case "NTF-014": {
      title = "Thiết bị mới khớp tìm kiếm đã lưu";
      if (item && item.status === "ACTIVE") {
        message = `Có thiết bị phù hợp với tìm kiếm đã lưu của bạn: ${item.title}. Vui lòng kiểm tra lịch rảnh trước khi đặt thuê.`;
        href = `/items/${item.id}`;
        isActionable = true;
      } else if (item) {
        message = `Thiết bị "${item.title}" từng khớp tìm kiếm đã lưu của bạn hiện đang ở trạng thái ${ITEM_STATUS_LABELS[item.status]}.`;
        href = `/items/${item.id}`;
      } else {
        message =
          "Có thiết bị phù hợp với tìm kiếm đã lưu của bạn. Vui lòng kiểm tra lịch rảnh trước khi đặt thuê.";
        href = "/items";
      }
      break;
    }
  }

  return {
    id: record.id,
    code,
    title,
    message,
    isRead: record.readAt !== null,
    readAt: record.readAt ? toIsoString(record.readAt) : null,
    createdAt: toIsoString(record.createdAt),
    bookingId: record.bookingId,
    itemId: record.itemId,
    href,
    isActionable,
    currentBookingStatus: booking?.status ?? null,
    currentBookingStatusLabel: bookingStatusLabel,
    bookingSummary: booking
      ? {
          id: booking.id,
          itemTitle: booking.item.title,
          renterName: booking.renter.fullName,
          startDate: toIsoString(booking.startDate).slice(0, 10),
          endDate: toIsoString(booking.endDate).slice(0, 10),
          totalVnd: booking.totalVnd,
          depositVnd: booking.depositVnd,
          status: booking.status,
          statusLabel: BOOKING_STATUS_LABELS[booking.status],
        }
      : null,
    itemSummary: item
      ? {
          id: item.id,
          title: item.title,
          status: item.status,
          statusLabel: ITEM_STATUS_LABELS[item.status],
        }
      : null,
  };
}

export const NOTIFICATIONS_UPDATED_EVENT = "gearloop:notifications-updated";

export function dispatchNotificationsUpdated(unreadCount: number): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ unreadCount: number }>(NOTIFICATIONS_UPDATED_EVENT, {
      detail: { unreadCount },
    }),
  );
}
