import { randomUUID } from "node:crypto";
import type { BookingStatus, Role } from "@prisma/client";
import {
  summarizeDeposit,
  summarizeRefundedDeposit,
} from "../../../features/deposits/rules";
import { countInclusiveDays } from "../../../lib/validation/booking";
import type { BookingDetailRecord } from "../../repositories/booking.repository";

export type BookingView = {
  id: number;
  itemId: number;
  itemTitle: string;
  categoryName: string;
  ownerName: string;
  renterId: number;
  renterName: string;
  startDate: string;
  endDate: string;
  days: number;
  status: BookingStatus;
  totalVnd: number;
  depositVnd: number;
  heldDepositVnd: number;
  refundedDepositVnd: number;
  rentalRefundPolicyVnd: number;
  voucherDiscountVnd: number;
  appliedVoucherCode: string | null;
  issuedVoucher: {
    code: string;
    discountPercent: number;
    redeemedBookingId: number | null;
  } | null;
  pickupPoint: {
    id: number;
    name: string;
    address: string;
    area: string;
  } | null;
  createdAt: string;
};

export type CancelBookingResult = {
  booking: BookingView;
  within48h: boolean;
  warning: string | null;
  ownerStrikeRecorded: boolean;
  rentalRefundPolicyVnd: number;
  voucherIssued: boolean;
  suspensionReviewRequired?: boolean;
  recentOwnerStrikeCount?: number;
};

export const PENDING_OWNER_DECISION_STATUSES: readonly BookingStatus[] = [
  "REQUESTED",
  "DEPOSIT_HELD",
];

export const PRE_PICKUP_CANCELLABLE_STATUSES: readonly BookingStatus[] = [
  "REQUESTED",
  "DEPOSIT_HELD",
  "APPROVED",
];

export const ADMIN_EMERGENCY_CANCELLABLE_STATUSES: readonly BookingStatus[] = [
  "DEPOSIT_HELD",
  "APPROVED",
];

export const CANCELLATION_48H_MS = 48 * 60 * 60 * 1000;
export const CANCELLATION_VOUCHER_DISCOUNT_PERCENT = 10;
export const OWNER_STRIKE_WINDOW_DAYS = 30;
export const OWNER_STRIKE_WINDOW_MS =
  OWNER_STRIKE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_OWNER_SUSPENSION_THRESHOLD = 3;

export function resolveSuspensionThreshold(
  rawValue: string | null | undefined,
): number {
  const parsed =
    rawValue != null ? Number(rawValue) : DEFAULT_OWNER_SUSPENSION_THRESHOLD;
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : DEFAULT_OWNER_SUSPENSION_THRESHOLD;
}

export function formatBookingView(
  record: BookingDetailRecord,
  includeVoucherCodes = false,
): BookingView {
  const startDate = record.startDate.toISOString().slice(0, 10);
  const endDate = record.endDate.toISOString().slice(0, 10);
  const { heldVnd: heldDepositVnd } = summarizeDeposit(record.ledgerEntries);
  const refundedDepositVnd = summarizeRefundedDeposit(record.ledgerEntries);

  return {
    id: record.id,
    itemId: record.itemId,
    itemTitle: record.item.title,
    categoryName: record.item.category.name,
    ownerName: record.item.owner.fullName,
    renterId: record.renterId,
    renterName: record.renter.fullName,
    startDate,
    endDate,
    days: countInclusiveDays(startDate, endDate),
    status: record.status,
    totalVnd: record.totalVnd,
    depositVnd: record.depositVnd,
    heldDepositVnd,
    refundedDepositVnd,
    rentalRefundPolicyVnd: record.rentalRefundPolicyVnd,
    voucherDiscountVnd: record.voucherDiscountVnd,
    appliedVoucherCode: includeVoucherCodes
      ? (record.appliedVoucher?.code ?? null)
      : null,
    issuedVoucher:
      includeVoucherCodes && record.voucherIssued
        ? {
            code: record.voucherIssued.code,
            discountPercent: record.voucherIssued.discountPercent,
            redeemedBookingId: record.voucherIssued.redeemedBookingId,
          }
        : null,
    createdAt: record.createdAt.toISOString(),
    pickupPoint:
      record.pickupPointId !== null &&
      record.pickupPointName !== null &&
      record.pickupPointAddress !== null &&
      record.pickupPointArea !== null
        ? {
            id: record.pickupPointId,
            name: record.pickupPointName,
            address: record.pickupPointAddress,
            area: record.pickupPointArea,
          }
        : null,
  };
}

export function calculateVoucherDiscountVnd(
  totalVnd: number,
  voucher: { discountPercent: number } | null,
): number {
  if (!voucher || totalVnd <= 0) {
    return 0;
  }
  return Math.floor((totalVnd * voucher.discountPercent) / 100);
}

export function evaluatePrePickupCancellationPolicy(params: {
  actorRole: Role;
  bookingStatus: BookingStatus;
  startDate: Date;
  totalVnd: number;
  now: Date;
}) {
  const msUntilStart = params.startDate.getTime() - params.now.getTime();
  const within48h =
    params.actorRole === "RENTER" &&
    params.bookingStatus === "APPROVED" &&
    msUntilStart <= CANCELLATION_48H_MS;

  let rentalRefundPercent = 0;
  if (params.actorRole === "OWNER") {
    rentalRefundPercent = 100;
  } else if (params.actorRole === "ADMIN") {
    rentalRefundPercent = params.bookingStatus === "APPROVED" ? 100 : 0;
  } else if (
    params.actorRole === "RENTER" &&
    params.bookingStatus === "APPROVED"
  ) {
    if (msUntilStart > CANCELLATION_48H_MS) {
      rentalRefundPercent = 100;
    } else if (msUntilStart > 0) {
      rentalRefundPercent = 50;
    }
  }

  const rentalRefundPolicyVnd =
    rentalRefundPercent === 100
      ? params.totalVnd
      : rentalRefundPercent === 50
        ? Math.floor((params.totalVnd * 50) / 100)
        : 0;

  const warning = within48h
    ? msUntilStart > 0
      ? "Bạn hủy trong vòng 48 giờ trước ngày nhận đồ (ERR-USR-021). Cọc được hoàn 100% và chính sách hoàn tiền thuê mô phỏng là 50%; thao tác hủy không bị chặn."
      : "Bạn hủy sau mốc bắt đầu ngày nhận đồ nhưng chưa nhận đồ (ERR-USR-021). Cọc được hoàn 100% và chính sách hoàn tiền thuê mô phỏng là 0%; thao tác hủy không bị chặn."
    : null;

  return { within48h, rentalRefundPercent, rentalRefundPolicyVnd, warning };
}

export function generateCancellationVoucherCode(): string {
  return `GL-${randomUUID().replaceAll("-", "").toUpperCase()}`;
}
