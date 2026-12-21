import type { ClaimStatus } from "@prisma/client";
import { BOOKING_STATUS_LABELS, ITEM_STATUS_LABELS } from "@/lib/notifications";

const AUDIT_STATUS_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  User: { ACTIVE: "Đang hoạt động", LOCKED: "Bị tạm khóa" },
  Item: ITEM_STATUS_LABELS,
  Booking: BOOKING_STATUS_LABELS,
  DamageClaim: {
    OPEN: "Chờ xem xét",
    UNDER_REVIEW: "Đang xem xét",
    RESOLVED: "Đã phân xử",
  } satisfies Record<ClaimStatus, string>,
};

export function auditStatusLabel(entity: string, status: string): string {
  const labels = Object.hasOwn(AUDIT_STATUS_LABELS, entity)
    ? AUDIT_STATUS_LABELS[entity]
    : undefined;
  return labels && Object.hasOwn(labels, status) ? labels[status] : "Trạng thái khác";
}

const FALLBACK_ERROR = "Hệ thống gặp sự cố. Vui lòng thử lại sau.";

export function moderationErrorText(message?: string) {
  return (message ?? FALLBACK_ERROR)
    .replace(/\s*Mã lỗi:\s*ERR-[A-Z]+-\d+\.?$/u, "")
    .replaceAll("Lượt thuê", "Đơn thuê")
    .replaceAll("lượt thuê", "đơn thuê");
}
