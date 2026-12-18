import type { BookingStatus, Prisma, Role } from "@prisma/client";
import { bookingRepository } from "../../repositories/booking.repository";
import { emitNotification } from "../notification.service";

export async function recordBookingCreatedEffects(
  tx: Prisma.TransactionClient,
  params: {
    renterId: number;
    ownerId: number;
    bookingId: number;
    itemId: number;
    startDate: string;
    endDate: string;
    days: number;
    pricePerDayVnd: number;
    depositPercent: number;
    totalVndBeforeVoucher: number;
    voucherDiscountVnd: number;
    totalVnd: number;
    depositVnd: number;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.renterId,
    action: "booking.create",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      startDate: params.startDate,
      endDate: params.endDate,
      days: params.days,
      pricePerDayVnd: params.pricePerDayVnd,
      depositPercent: params.depositPercent,
      totalVndBeforeVoucher: params.totalVndBeforeVoucher,
      voucherDiscountVnd: params.voucherDiscountVnd,
      totalVnd: params.totalVnd,
      depositVnd: params.depositVnd,
      status: "DEPOSIT_HELD",
    },
  });

  await emitNotification(tx, {
    userId: params.ownerId,
    code: "NTF-001",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });
}

export async function recordBookingApprovedEffects(
  tx: Prisma.TransactionClient,
  params: {
    ownerId: number;
    renterId: number;
    bookingId: number;
    itemId: number;
    previousStatus: BookingStatus;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.ownerId,
    action: "booking.approve",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      previousStatus: params.previousStatus,
      status: "APPROVED",
    },
  });

  await emitNotification(tx, {
    userId: params.renterId,
    code: "NTF-002",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });
}

export async function recordBookingRejectedEffects(
  tx: Prisma.TransactionClient,
  params: {
    ownerId: number;
    renterId: number;
    bookingId: number;
    itemId: number;
    previousStatus: BookingStatus;
    reason: string | null;
    releasedCalendarDays: number;
    releasedDepositVnd: number;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.ownerId,
    action: "booking.reject",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      previousStatus: params.previousStatus,
      status: "CANCELLED",
      reason: params.reason,
      releasedCalendarDays: params.releasedCalendarDays,
      releasedDepositVnd: params.releasedDepositVnd,
    },
  });

  await emitNotification(tx, {
    userId: params.renterId,
    code: "NTF-003",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });
}

export async function recordRentalRefundPolicyAudit(
  tx: Prisma.TransactionClient,
  params: {
    actorId: number;
    actorRole: Role;
    bookingId: number;
    amountVnd: number;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.actorId,
    action: "booking.rent_refund_policy",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      amountVnd: params.amountVnd,
      percent: 100,
      simulated: true,
      reason:
        params.actorRole === "OWNER"
          ? "Owner hủy booking đã duyệt"
          : "Renter hủy booking trước giờ nhận trên 48 giờ",
    },
  });
}

export async function recordOwnerCancellationEffects(
  tx: Prisma.TransactionClient,
  params: {
    ownerId: number;
    renterId: number;
    bookingId: number;
    itemId: number;
    previousStatus: BookingStatus;
    reason: string | null;
    releasedCalendarDays: number;
    releasedDepositVnd: number;
    rentalRefundPolicyVnd: number;
    voucherId: number;
    voucherDiscountPercent: number;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.ownerId,
    action: "booking.cancel_by_owner",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      previousStatus: params.previousStatus,
      status: "CANCELLED",
      strike: true,
      reason: params.reason,
      releasedCalendarDays: params.releasedCalendarDays,
      releasedDepositVnd: params.releasedDepositVnd,
      rentalRefundPolicyVnd: params.rentalRefundPolicyVnd,
      voucherId: params.voucherId,
      voucherDiscountPercent: params.voucherDiscountPercent,
    },
  });

  await bookingRepository.createAuditLog(tx, {
    actorId: params.ownerId,
    action: "owner.cancellation_strike",
    entity: "User",
    entityId: String(params.ownerId),
    detail: {
      bookingId: params.bookingId,
      itemId: params.itemId,
      reason: params.reason,
    },
  });

  await emitNotification(tx, {
    userId: params.renterId,
    code: "NTF-006",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });
}

export async function recordRenterCancellationEffects(
  tx: Prisma.TransactionClient,
  params: {
    renterId: number;
    ownerId: number;
    bookingId: number;
    itemId: number;
    previousStatus: BookingStatus;
    within48h: boolean;
    reason: string | null;
    releasedCalendarDays: number;
    releasedDepositVnd: number;
    rentalRefundPolicyVnd: number;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.renterId,
    action: "booking.cancel_by_renter",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      previousStatus: params.previousStatus,
      status: "CANCELLED",
      within48h: params.within48h,
      reason: params.reason,
      releasedCalendarDays: params.releasedCalendarDays,
      releasedDepositVnd: params.releasedDepositVnd,
      rentalRefundPolicyVnd: params.rentalRefundPolicyVnd,
    },
  });

  await emitNotification(tx, {
    userId: params.ownerId,
    code: "NTF-005",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });
}
