import type { BookingStatus, Prisma, Role } from "@prisma/client";
import type {
  AdminCancelFaultParty,
  AdminCancelSafetyCategory,
} from "../../../lib/validation/booking";
import { bookingRepository } from "../../repositories/booking.repository";
import {
  buildHandoverOtcIssueDetail,
  HANDOVER_OTC_ISSUE_ACTION,
} from "../../utils/handover-otc";
import { emitNotification } from "../notification.service";
import {
  OWNER_STRIKE_WINDOW_DAYS,
  OWNER_STRIKE_WINDOW_MS,
  resolveSuspensionThreshold,
} from "./booking-rules";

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
    appliedVoucherId: number | null;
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
      appliedVoucherId: params.appliedVoucherId,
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

  // E4-F4-T4 (#290): Cấp cặp mã OTC dùng một lần (nhận / trả) gắn với lượt thuê ngay khi duyệt.
  await bookingRepository.createAuditLog(tx, {
    actorId: params.ownerId,
    action: HANDOVER_OTC_ISSUE_ACTION,
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: buildHandoverOtcIssueDetail({
      bookingId: params.bookingId,
      itemId: params.itemId,
      issuedAt: new Date(),
    }),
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
    percent: number;
  },
): Promise<void> {
  const reason =
    params.actorRole === "OWNER"
      ? "Owner hủy booking đã duyệt"
      : params.actorRole === "ADMIN"
        ? "Admin hủy khẩn cấp booking đã duyệt"
        : params.percent === 100
          ? "Renter hủy booking trước giờ nhận trên 48 giờ"
          : "Renter hủy booking trong vòng 48 giờ trước giờ nhận (50% mô phỏng)";

  await bookingRepository.createAuditLog(tx, {
    actorId: params.actorId,
    action: "booking.rent_refund_policy",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      amountVnd: params.amountVnd,
      percent: params.percent,
      simulated: true,
      reason,
    },
  });
}

export async function recordOwnerSuspensionReviewIfThresholdReached(
  tx: Prisma.TransactionClient,
  params: {
    actorId: number;
    ownerId: number;
    now: Date;
  },
): Promise<{
  suspensionReviewRequired: boolean;
  recentOwnerStrikeCount: number;
}> {
  const thresholdSetting = await bookingRepository.findPolicyValue(
    tx,
    "suspension_threshold",
  );
  const threshold = resolveSuspensionThreshold(thresholdSetting?.value);
  const since = new Date(params.now.getTime() - OWNER_STRIKE_WINDOW_MS);
  const strikes = await bookingRepository.listOwnerCancellationStrikesSince(
    tx,
    {
      ownerId: params.ownerId,
      since,
    },
  );
  const recentOwnerStrikeCount = strikes.length;
  const suspensionReviewRequired = recentOwnerStrikeCount >= threshold;

  if (suspensionReviewRequired) {
    const strikeBookingIds = strikes
      .map((strike) => {
        if (
          strike.detail &&
          typeof strike.detail === "object" &&
          !Array.isArray(strike.detail) &&
          typeof (strike.detail as Record<string, unknown>).bookingId === "number"
        ) {
          return (strike.detail as Record<string, number>).bookingId;
        }
        return null;
      })
      .filter((id): id is number => id !== null);

    await bookingRepository.createAuditLog(tx, {
      actorId: params.actorId,
      action: "owner.suspension_review_required",
      entity: "User",
      entityId: String(params.ownerId),
      detail: {
        threshold,
        windowDays: OWNER_STRIKE_WINDOW_DAYS,
        strikeCount: recentOwnerStrikeCount,
        strikeBookingIds,
      },
    });
  }

  return { suspensionReviewRequired, recentOwnerStrikeCount };
}

export async function recordAdminEmergencyCancellationEffects(
  tx: Prisma.TransactionClient,
  params: {
    adminId: number;
    ownerId: number;
    renterId: number;
    bookingId: number;
    itemId: number;
    previousStatus: BookingStatus;
    reason: string;
    safetyCategory: AdminCancelSafetyCategory;
    faultParty: AdminCancelFaultParty;
    recordOwnerStrike: boolean;
    releasedCalendarDays: number;
    releasedDepositVnd: number;
    rentalRefundPolicyVnd: number;
    voucherId: number | null;
    voucherDiscountPercent: number | null;
  },
): Promise<void> {
  await bookingRepository.createAuditLog(tx, {
    actorId: params.adminId,
    action: "booking.cancel_by_admin",
    entity: "Booking",
    entityId: String(params.bookingId),
    detail: {
      itemId: params.itemId,
      previousStatus: params.previousStatus,
      status: "CANCELLED",
      reason: params.reason,
      safetyCategory: params.safetyCategory,
      faultParty: params.faultParty,
      strike: params.recordOwnerStrike,
      releasedCalendarDays: params.releasedCalendarDays,
      releasedDepositVnd: params.releasedDepositVnd,
      rentalRefundPolicyVnd: params.rentalRefundPolicyVnd,
      ...(params.voucherId !== null
        ? {
            voucherId: params.voucherId,
            voucherDiscountPercent: params.voucherDiscountPercent,
          }
        : {}),
    },
  });

  if (params.recordOwnerStrike) {
    await bookingRepository.createAuditLog(tx, {
      actorId: params.adminId,
      action: "owner.cancellation_strike",
      entity: "User",
      entityId: String(params.ownerId),
      detail: {
        bookingId: params.bookingId,
        itemId: params.itemId,
        reason: params.reason,
        cancelledByAdmin: true,
      },
    });
  }

  await emitNotification(tx, {
    userId: params.renterId,
    code: "NTF-006",
    bookingId: params.bookingId,
    itemId: params.itemId,
  });

  await emitNotification(tx, {
    userId: params.ownerId,
    code: "NTF-005",
    bookingId: params.bookingId,
    itemId: params.itemId,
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
