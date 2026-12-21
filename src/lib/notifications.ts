import type { BookingStatus, ClaimStatus, ItemStatus } from "@prisma/client";
import { bookingListAnchor } from "./booking-anchors";
import { formatDay, formatVnd } from "./format";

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
  return formatDay(toIsoString(value));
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
        message = `${booking.renter.fullName} muốn thuê "${itemTitle}" (${dateRange}). Tiền thuê: ${formatVnd(booking.totalVnd)}. Tiền cọc: ${formatVnd(booking.depositVnd)}.`;
        isActionable = true;
        href = `/requests#${bookingListAnchor(booking.id)}`;
      } else if (booking && !isOwner) {
        title = `Yêu cầu thuê (${bookingStatusLabel})`;
        message = `Bạn không còn quyền xử lý yêu cầu thuê "${itemTitle}" (${dateRange}).`;
        isActionable = false;
      } else if (booking) {
        title = `Yêu cầu thuê (${bookingStatusLabel})`;
        message = `Đơn thuê "${itemTitle}" (${dateRange}) của ${booking.renter.fullName}: ${bookingStatusLabel}. Bạn không cần phản hồi thêm.`;
        isActionable = false;
      } else {
        title = "Yêu cầu thuê mới";
        message = `Có yêu cầu thuê mới cho thiết bị "${itemTitle}".`;
      }
      break;
    }
    case "NTF-002": {
      title = "Chủ thiết bị đã duyệt đơn thuê";
      message = booking
        ? `Chủ thiết bị đã duyệt đơn thuê "${itemTitle}" (${dateRange}).`
        : `Chủ thiết bị đã duyệt đơn thuê "${itemTitle}" của bạn.`;
      break;
    }
    case "NTF-003": {
      title = "Chủ thiết bị đã từ chối đơn thuê";
      message = booking
        ? `Chủ thiết bị đã từ chối đơn thuê "${itemTitle}" (${dateRange}).`
        : `Chủ thiết bị đã từ chối đơn thuê "${itemTitle}" của bạn.`;
      if (booking && booking.depositVnd > 0) {
        message += " GearLoop đã hoàn lại tiền cọc cho bạn.";
      }
      break;
    }
    case "NTF-005": {
      title = "Người thuê đã hủy đơn thuê";
      message = booking
        ? `${booking.renter.fullName} đã hủy đơn thuê "${itemTitle}" (${dateRange}).`
        : `Người thuê đã hủy đơn thuê "${itemTitle}".`;
      break;
    }
    case "NTF-006": {
      title = "Chủ thiết bị đã hủy đơn thuê";
      message = booking
        ? `Tiền thuê đủ điều kiện hoàn (mô phỏng): ${formatVnd(booking.rentalRefundPolicyVnd)}. Bạn đã nhận Voucher 10% cho đơn thuê tiếp theo.`
        : `Chủ thiết bị đã hủy đơn thuê "${itemTitle}".`;
      break;
    }
    case "NTF-007": {
      title = "Người thuê đã nhận thiết bị";
      message = booking
        ? `${booking.renter.fullName} đã nhận "${itemTitle}" (${dateRange}).`
        : `Người thuê đã nhận "${itemTitle}".`;
      break;
    }
    case "NTF-008": {
      title = "Chủ thiết bị đã xác nhận trả đồ";
      message = booking
        ? `Chủ thiết bị đã xác nhận bạn trả "${itemTitle}" (${dateRange}).`
        : `Chủ thiết bị đã xác nhận bạn trả "${itemTitle}".`;
      break;
    }
    case "NTF-009": {
      if (booking?.depositVnd === 0) {
        title = "Đã hết hạn khiếu nại";
        message = `Đơn thuê "${itemTitle}" (${dateRange}) không yêu cầu đặt cọc.`;
        break;
      }
      title = "GearLoop đã hoàn lại tiền cọc";
      message = booking
        ? `Khi hết hạn khiếu nại, GearLoop đã tự động hoàn lại tiền cọc ${formatVnd(booking.depositVnd)} cho đơn thuê "${itemTitle}" (${dateRange}).`
        : `GearLoop đã tự động hoàn lại tiền cọc cho đơn thuê "${itemTitle}".`;
      break;
    }
    case "NTF-010": {
      title = "Có khiếu nại về hư hỏng thiết bị";
      message = booking
        ? `Chủ thiết bị đã gửi khiếu nại về hư hỏng của "${itemTitle}" (${dateRange}).`
        : `Có khiếu nại mới về hư hỏng thiết bị.`;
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
        ? "Quản trị viên đã phân xử khiếu nại về đơn thuê này."
        : `Quản trị viên đã phân xử khiếu nại về "${itemTitle}".`;
      const claim = booking?.claims?.[0];
      const award = claim?.amountAwardedVnd;
      if (booking && claim && award != null) {
        message = booking.depositVnd === 0
          ? `Đơn thuê không yêu cầu đặt cọc. Tiền bồi thường: ${formatVnd(award)}. Tiền cọc còn lại: ${formatVnd(booking.depositVnd - award)}.`
          : `Trừ cọc ${formatVnd(award)}, hoàn lại tiền cọc ${formatVnd(booking.depositVnd - award)}.`;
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
      title = "Quản trị viên đã tạm khóa tài khoản của bạn";
      message = "Vui lòng liên hệ quản trị viên để biết lý do tạm khóa tài khoản.";
      break;
    }
    case "NTF-013": {
      title = "Quản trị viên đã tạm ẩn tin đăng";
      message = item
        ? `Tin đăng "${item.title}": ${ITEM_STATUS_LABELS[item.status]}.`
        : "Quản trị viên đã tạm ẩn một tin đăng của bạn.";
      href = "/my-items";
      break;
    }
    case "NTF-014": {
      title = "Thiết bị mới khớp với tìm kiếm đã lưu";
      if (item && item.status === "ACTIVE") {
        message = `"${item.title}" khớp với tìm kiếm đã lưu của bạn. Vui lòng kiểm tra lịch còn trống trước khi đặt thuê.`;
        href = `/items/${item.id}`;
        isActionable = true;
      } else if (item) {
        message = `"${item.title}" từng khớp với tìm kiếm đã lưu của bạn. Trạng thái tin đăng: ${ITEM_STATUS_LABELS[item.status]}.`;
        href = `/items/${item.id}`;
      } else {
        message =
          "Có thiết bị phù hợp với tìm kiếm đã lưu của bạn. Vui lòng kiểm tra lịch còn trống trước khi đặt thuê.";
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
