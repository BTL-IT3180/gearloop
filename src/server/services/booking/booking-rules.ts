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
  createdAt: string;
};

export type CancelBookingResult = {
  booking: BookingView;
  within48h: boolean;
  warning: string | null;
  ownerStrikeRecorded: boolean;
  rentalRefundPolicyVnd: number;
  voucherIssued: boolean;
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

export const CANCELLATION_48H_MS = 48 * 60 * 60 * 1000;
export const CANCELLATION_VOUCHER_DISCOUNT_PERCENT = 10;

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
  const within48h =
    params.actorRole === "RENTER" &&
    params.bookingStatus === "APPROVED" &&
    params.startDate.getTime() - params.now.getTime() <= CANCELLATION_48H_MS;

  const rentalRefundPolicyVnd =
    params.actorRole === "OWNER" ||
    (params.actorRole === "RENTER" &&
      params.bookingStatus === "APPROVED" &&
      !within48h)
      ? params.totalVnd
      : 0;

  const warning = within48h
    ? "Bạn hủy trong vòng 48 giờ trước ngày nhận đồ. Theo chính sách hiện hành (Q5), cọc vẫn được hoàn 100% và thao tác hủy không bị chặn."
    : null;

  return { within48h, rentalRefundPolicyVnd, warning };
}

export function generateCancellationVoucherCode(): string {
  return `GL-${randomUUID().replaceAll("-", "").toUpperCase()}`;
}
