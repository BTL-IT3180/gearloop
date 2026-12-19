import type { PrismaClient } from "@prisma/client";
import {
  checkFullDepositHeld,
  resolveDepositCapPercent,
} from "../../features/deposits/rules";
import { requireOwnership } from "../../lib/rbac";
import {
  countInclusiveDays,
  parseAdminEmergencyCancelInput,
  parseBookingId,
  parseCreateBookingInput,
  parseOptionalBookingReason,
  resolveBookingPricing,
  toUtcDate,
} from "../../lib/validation/booking";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import { toRbacSession, type ServiceActor } from "../utils/actor";
import {
  runBookingDecisionTransaction,
  runSerializableTransaction,
} from "../utils/transaction";
import { assertActiveActor } from "./active-account.service";
import {
  recordAdminEmergencyCancellationEffects,
  recordBookingApprovedEffects,
  recordBookingCreatedEffects,
  recordBookingRejectedEffects,
  recordOwnerCancellationEffects,
  recordOwnerSuspensionReviewIfThresholdReached,
  recordRentalRefundPolicyAudit,
  recordRenterCancellationEffects,
} from "./booking/booking-effects";
import {
  lockBookingScopeForActor,
  lockCreateBookingParticipants,
} from "./booking/booking-lock";
import {
  ADMIN_EMERGENCY_CANCELLABLE_STATUSES,
  CANCELLATION_VOUCHER_DISCOUNT_PERCENT,
  PENDING_OWNER_DECISION_STATUSES,
  PRE_PICKUP_CANCELLABLE_STATUSES,
  calculateVoucherDiscountVnd,
  evaluatePrePickupCancellationPolicy,
  formatBookingView,
  generateCancellationVoucherCode,
  type BookingView,
  type CancelBookingResult,
} from "./booking/booking-rules";
import { appendDepositEntry } from "./deposit-ledger.service";

export type BookingActor = ServiceActor;
export type { BookingView, CancelBookingResult };

/**
 * Tạo yêu cầu đặt thuê (US-005 / E2-F1) trong một PostgreSQL Serializable transaction:
 * tạo Booking (REQUESTED) → chiếm đủ CalendarDay FREE → ghi DepositLedger (DEPOSIT_HELD)
 * → chuyển Booking sang DEPOSIT_HELD → ghi AuditLog → phát thông báo NTF-001 tới Owner.
 */
export async function createBookingRequest(
  actor: BookingActor | null | undefined,
  rawInput: unknown,
  options?: {
    db?: PrismaClient;
    todayUtc?: string;
    requirePickupPoint?: boolean;
  },
): Promise<BookingView> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const input = parseCreateBookingInput(rawInput, options?.todayUtc);

  const startDateObj = toUtcDate(input.startDate);
  const endDateObj = toUtcDate(input.endDate);
  const days = countInclusiveDays(input.startDate, input.endDate);

  const createdBooking = await runSerializableTransaction(db, async (tx) => {
    await lockCreateBookingParticipants(tx, {
      itemId: input.itemId,
      renterId: renter.id,
    });

    const item = await bookingRepository.findItemForBooking(tx, input.itemId);
    if (!item) {
      throw new AppError("ERR-USR-004");
    }
    if (item.ownerId === renter.id) {
      throw new AppError("ERR-USR-022");
    }
    if (item.status !== "ACTIVE" || !item.owner.isActive) {
      throw new AppError("ERR-USR-004");
    }

    const capSetting = await bookingRepository.findPolicyValue(
      tx,
      "deposit_cap_percent",
    );
    const depositCapPercent = resolveDepositCapPercent(capSetting?.value);

    const pricing = resolveBookingPricing({
      days,
      rateTiers: item.rateTiers,
      replacementValueVnd: item.replacementValueVnd,
      depositPolicyPercent: item.depositPolicy?.percent ?? null,
      depositCapPercent,
    });
    if (!pricing) {
      throw new AppError(
        "ERR-USR-005",
        ["Thời lượng thuê phù hợp bậc giá của thiết bị"],
        400,
      );
    }

    let pickupPointSnapshot: {
      pickupPointId: number | null;
      pickupPointName: string | null;
      pickupPointAddress: string | null;
      pickupPointArea: string | null;
    } = {
      pickupPointId: null,
      pickupPointName: null,
      pickupPointAddress: null,
      pickupPointArea: null,
    };

    if (input.pickupPointId !== undefined) {
      const point = await bookingRepository.findActiveItemPickupPoint(
        tx,
        item.id,
        input.pickupPointId,
      );
      if (!point) {
        throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
      }
      pickupPointSnapshot = {
        pickupPointId: point.id,
        pickupPointName: point.name,
        pickupPointAddress: point.publicAddress,
        pickupPointArea: `${point.district}, ${point.city}`,
      };
    } else if (
      options?.requirePickupPoint ||
      (await bookingRepository.countActiveItemPickupPoints(tx, item.id)) > 0
    ) {
      throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
    }

    let voucher: {
      id: number;
      code: string;
      recipientId: number;
      discountPercent: number;
      redeemedBookingId: number | null;
    } | null = null;
    let voucherDiscountVnd = 0;

    if (input.voucherId !== undefined && input.voucherId !== null) {
      const candidate = await bookingRepository.findVoucherByIdForRecipient(
        tx,
        {
          voucherId: input.voucherId,
          recipientId: renter.id,
        },
      );
      if (!candidate || candidate.redeemedBookingId !== null) {
        throw new AppError("ERR-USR-025");
      }
      voucher = candidate;
      voucherDiscountVnd = calculateVoucherDiscountVnd(
        pricing.totalVnd,
        voucher,
      );
    }

    const appliedVoucherId =
      voucher && voucherDiscountVnd > 0 ? voucher.id : null;
    const totalVnd = pricing.totalVnd - voucherDiscountVnd;

    const created = await bookingRepository.createBooking(tx, {
      itemId: item.id,
      renterId: renter.id,
      startDate: startDateObj,
      endDate: endDateObj,
      totalVnd,
      depositVnd: pricing.depositVnd,
      voucherDiscountVnd,
      appliedVoucherId,
      ...pickupPointSnapshot,
    });

    const reservedCount = await bookingRepository.reserveFreeCalendarDays(tx, {
      itemId: item.id,
      bookingId: created.id,
      startDate: startDateObj,
      endDate: endDateObj,
    });
    if (reservedCount !== days) {
      const rangeDays = await bookingRepository.findCalendarDaysInRange(tx, {
        itemId: item.id,
        startDate: startDateObj,
        endDate: endDateObj,
      });
      const hasBookedConflict = rangeDays.some(
        (day) => day.kind === "BOOKED" && day.bookingId !== created.id,
      );
      if (hasBookedConflict) {
        throw new AppError("ERR-USR-001");
      }
      throw new AppError("ERR-USR-005", ["Khung ngày đã mở cho thuê"], 400);
    }

    if (voucher && voucherDiscountVnd > 0) {
      const redeemed = await bookingRepository.redeemVoucher(tx, {
        voucherId: voucher.id,
        bookingId: created.id,
        redeemedAt: new Date(),
      });
      if (redeemed !== 1) {
        throw new AppError("ERR-USR-025");
      }
    }

    if (pricing.depositVnd > 0) {
      await appendDepositEntry(tx, {
        bookingId: created.id,
        type: "DEPOSIT_HELD",
        amountVnd: pricing.depositVnd,
        eventKey: `booking:${created.id}:hold`,
        reason: "Giữ cọc khi tạo yêu cầu thuê",
        createdById: renter.id,
      });
    }

    const transitioned = await bookingRepository.transitionBookingStatus(tx, {
      bookingId: created.id,
      fromStatus: "REQUESTED",
      toStatus: "DEPOSIT_HELD",
    });
    if (transitioned !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    await recordBookingCreatedEffects(tx, {
      renterId: renter.id,
      ownerId: item.ownerId,
      bookingId: created.id,
      itemId: item.id,
      startDate: input.startDate,
      endDate: input.endDate,
      days,
      pricePerDayVnd: pricing.pricePerDayVnd,
      depositPercent: pricing.depositPercent,
      totalVndBeforeVoucher: pricing.totalVnd,
      voucherDiscountVnd,
      appliedVoucherId,
      totalVnd,
      depositVnd: pricing.depositVnd,
    });

    const detail = await bookingRepository.findBookingById(tx, created.id);
    if (!detail) {
      throw new AppError("ERR-SYS-001");
    }
    return detail;
  });

  return formatBookingView(createdBooking, true);
}

/**
 * Lấy danh sách đơn thuê của chính Renter đang đăng nhập.
 */
export async function listRenterBookings(
  actor: BookingActor | null | undefined,
  options?: { db?: PrismaClient },
): Promise<BookingView[]> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const records = await bookingRepository.listBookingsByRenter(renter.id, db);
  return records.map((record) => formatBookingView(record, true));
}

/**
 * E2-F3 (US-007): Lấy danh sách yêu cầu/đơn thuê thuộc các thiết bị của Owner đang đăng nhập.
 */
export async function listOwnerBookings(
  actor: BookingActor | null | undefined,
  options?: { db?: PrismaClient },
): Promise<BookingView[]> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveActor(actor, db, "OWNER");
  const records = await bookingRepository.listBookingsByOwner(owner.id, db);
  return records.map((record) => formatBookingView(record));
}

/**
 * E2-F3 (US-007): Owner duyệt yêu cầu thuê (DEPOSIT_HELD/REQUESTED → APPROVED),
 * giữ nguyên cọc HOLD và lịch đã chiếm, ghi AuditLog và phát NTF-002 cho Renter.
 */
export async function approveBookingRequest(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  options?: { db?: PrismaClient },
): Promise<BookingView> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveActor(actor, db, "OWNER");
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(owner);

  const approved = await runBookingDecisionTransaction(
    db,
    async (tx, markDecisionSnapshotRead) => {
      await lockBookingScopeForActor(tx, bookingId, owner.id);

      const booking = await bookingRepository.findBookingForDecision(
        tx,
        bookingId,
      );
      markDecisionSnapshotRead();
      if (!booking) {
        throw new AppError("ERR-USR-004");
      }

      requireOwnership({ ownerId: booking.item.ownerId }, session);

      if (!PENDING_OWNER_DECISION_STATUSES.includes(booking.status)) {
        throw new AppError("ERR-USR-009");
      }

      const expectedDays = countInclusiveDays(
        booking.startDate.toISOString().slice(0, 10),
        booking.endDate.toISOString().slice(0, 10),
      );
      const reservedDays = await bookingRepository.countReservedCalendarDays(
        tx,
        { itemId: booking.itemId, bookingId: booking.id },
      );
      if (reservedDays !== expectedDays) {
        throw new AppError("ERR-SYS-002");
      }

      if (
        !checkFullDepositHeld(booking.ledgerEntries, booking.depositVnd)
          .isConsistent
      ) {
        throw new AppError("ERR-SYS-001");
      }

      const updated = await bookingRepository.transitionBookingStatusFromAny(
        tx,
        {
          bookingId: booking.id,
          fromStatuses: PENDING_OWNER_DECISION_STATUSES,
          toStatus: "APPROVED",
        },
      );
      if (updated !== 1) {
        throw new AppError("ERR-SYS-002");
      }

      await recordBookingApprovedEffects(tx, {
        ownerId: owner.id,
        renterId: booking.renterId,
        bookingId: booking.id,
        itemId: booking.itemId,
        previousStatus: booking.status,
      });

      const detail = await bookingRepository.findBookingById(tx, booking.id);
      if (!detail) {
        throw new AppError("ERR-SYS-001");
      }
      return detail;
    },
  );

  return formatBookingView(approved);
}

/**
 * E2-F3 (US-007): Owner từ chối yêu cầu thuê đang chờ duyệt (DEPOSIT_HELD/REQUESTED → CANCELLED),
 * giải phóng lịch FREE, RELEASE toàn bộ cọc HOLD, ghi AuditLog (không phạt) và phát NTF-003.
 */
export async function rejectBookingRequest(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  rawInput?: unknown,
  options?: { db?: PrismaClient },
): Promise<BookingView> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveActor(actor, db, "OWNER");
  const bookingId = parseBookingId(rawBookingId);
  const reason = parseOptionalBookingReason(rawInput);
  const session = toRbacSession(owner);

  const rejected = await runSerializableTransaction(db, async (tx) => {
    await lockBookingScopeForActor(tx, bookingId, owner.id);

    const booking = await bookingRepository.findBookingForDecision(
      tx,
      bookingId,
    );
    if (!booking) {
      throw new AppError("ERR-USR-004");
    }

    requireOwnership({ ownerId: booking.item.ownerId }, session);

    if (!PENDING_OWNER_DECISION_STATUSES.includes(booking.status)) {
      throw new AppError("ERR-USR-009");
    }

    const updated = await bookingRepository.transitionBookingStatusFromAny(tx, {
      bookingId: booking.id,
      fromStatuses: PENDING_OWNER_DECISION_STATUSES,
      toStatus: "CANCELLED",
    });
    if (updated !== 1) {
      throw new AppError("ERR-SYS-002");
    }

    const releasedDays = await bookingRepository.releaseBookingCalendarDays(
      tx,
      {
        itemId: booking.itemId,
        bookingId: booking.id,
      },
    );

    const { heldVnd, isConsistent } = checkFullDepositHeld(
      booking.ledgerEntries,
      booking.depositVnd,
    );
    if (!isConsistent) {
      throw new AppError("ERR-SYS-001");
    }
    if (heldVnd > 0) {
      await appendDepositEntry(tx, {
        bookingId: booking.id,
        type: "RELEASE",
        amountVnd: heldVnd,
        eventKey: `booking:${booking.id}:reject:release`,
        reason: "Hoàn cọc do chủ thiết bị từ chối yêu cầu thuê",
        createdById: owner.id,
      });
    }

    if (booking.appliedVoucherId !== null) {
      const restoredVoucher =
        await bookingRepository.releaseVoucherForBooking(tx, booking.id);
      if (restoredVoucher !== 1) {
        throw new AppError("ERR-SYS-001");
      }
    }

    await recordBookingRejectedEffects(tx, {
      ownerId: owner.id,
      renterId: booking.renterId,
      bookingId: booking.id,
      itemId: booking.itemId,
      previousStatus: booking.status,
      reason,
      releasedCalendarDays: releasedDays,
      releasedDepositVnd: heldVnd,
    });

    const detail = await bookingRepository.findBookingById(tx, booking.id);
    if (!detail) {
      throw new AppError("ERR-SYS-001");
    }
    return detail;
  });

  return formatBookingView(rejected);
}

/**
 * E2-F4 (US-008): Hủy lượt thuê trước khi nhận đồ (trước PICKED_UP).
 * - Renter: hủy đơn của mình ở REQUESTED/DEPOSIT_HELD/APPROVED; hoàn 100% cọc HOLD (RELEASE),
 *   nhả lịch FREE, trả cảnh báo nếu hủy APPROVED trong vòng ≤48h (Q5, không chặn), phát NTF-005.
 * - Owner: hủy đơn APPROVED thuộc thiết bị của mình; hoàn 100% cọc HOLD (RELEASE), nhả lịch FREE,
 *   ghi AuditLog strike theo Q6 và phát NTF-006.
 */
export async function cancelBookingBeforePickup(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  rawInput?: unknown,
  options?: { db?: PrismaClient; now?: Date },
): Promise<CancelBookingResult> {
  const db = options?.db ?? prisma;
  const current = await assertActiveActor(actor, db, "RENTER", "OWNER");
  const bookingId = parseBookingId(rawBookingId);
  const reason = parseOptionalBookingReason(rawInput);
  const session = toRbacSession(current);
  const now = options?.now ?? new Date();

  return runBookingDecisionTransaction(
    db,
    async (tx, markDecisionSnapshotRead) => {
      await lockBookingScopeForActor(tx, bookingId, current.id);

      const booking = await bookingRepository.findBookingForDecision(
        tx,
        bookingId,
      );
      markDecisionSnapshotRead();
      if (!booking) {
        throw new AppError("ERR-USR-004");
      }

      if (current.role === "RENTER") {
        requireOwnership({ ownerId: booking.renterId }, session);
      } else {
        requireOwnership({ ownerId: booking.item.ownerId }, session);
      }

      if (!PRE_PICKUP_CANCELLABLE_STATUSES.includes(booking.status)) {
        throw new AppError("ERR-USR-007");
      }

      if (current.role === "OWNER" && booking.status !== "APPROVED") {
        throw new AppError("ERR-USR-009");
      }

      const {
        within48h,
        rentalRefundPercent,
        rentalRefundPolicyVnd,
        warning,
      } = evaluatePrePickupCancellationPolicy({
        actorRole: current.role,
        bookingStatus: booking.status,
        startDate: booking.startDate,
        totalVnd: booking.totalVnd,
        now,
      });

      const updated = await bookingRepository.transitionBookingStatus(tx, {
        bookingId: booking.id,
        fromStatus: booking.status,
        toStatus: "CANCELLED",
      });
      if (updated !== 1) {
        throw new AppError("ERR-SYS-002");
      }

      const releasedDays = await bookingRepository.releaseBookingCalendarDays(
        tx,
        {
          itemId: booking.itemId,
          bookingId: booking.id,
        },
      );

      const { heldVnd, isConsistent } = checkFullDepositHeld(
        booking.ledgerEntries,
        booking.depositVnd,
      );
      if (!isConsistent) {
        throw new AppError("ERR-SYS-001");
      }
      if (heldVnd > 0) {
        await appendDepositEntry(tx, {
          bookingId: booking.id,
          type: "RELEASE",
          amountVnd: heldVnd,
          eventKey: `booking:${booking.id}:cancel:release`,
          reason:
            current.role === "OWNER"
              ? "Hoàn 100% cọc do chủ thiết bị hủy lượt thuê đã duyệt"
              : "Hoàn 100% cọc do người thuê hủy trước khi nhận đồ",
          createdById: current.id,
        });
      }

      if (booking.appliedVoucherId !== null) {
        const restoredVoucher =
          await bookingRepository.releaseVoucherForBooking(tx, booking.id);
        if (restoredVoucher !== 1) {
          throw new AppError("ERR-SYS-001");
        }
      }

      if (rentalRefundPolicyVnd > 0) {
        await bookingRepository.setRentalRefundPolicy(tx, {
          bookingId: booking.id,
          amountVnd: rentalRefundPolicyVnd,
        });
        await recordRentalRefundPolicyAudit(tx, {
          actorId: current.id,
          actorRole: current.role,
          bookingId: booking.id,
          amountVnd: rentalRefundPolicyVnd,
          percent: rentalRefundPercent,
        });
      }

      let voucherIssued = false;
      let suspensionReviewRequired = false;
      let recentOwnerStrikeCount = 0;
      if (current.role === "OWNER") {
        const voucher = await bookingRepository.issueRentalVoucher(tx, {
          code: generateCancellationVoucherCode(),
          recipientId: booking.renterId,
          sourceBookingId: booking.id,
          discountPercent: CANCELLATION_VOUCHER_DISCOUNT_PERCENT,
        });
        voucherIssued = true;
        await recordOwnerCancellationEffects(tx, {
          ownerId: current.id,
          renterId: booking.renterId,
          bookingId: booking.id,
          itemId: booking.itemId,
          previousStatus: booking.status,
          reason,
          releasedCalendarDays: releasedDays,
          releasedDepositVnd: heldVnd,
          rentalRefundPolicyVnd,
          voucherId: voucher.id,
          voucherDiscountPercent: voucher.discountPercent,
        });
        const strikeStatus = await recordOwnerSuspensionReviewIfThresholdReached(
          tx,
          {
            actorId: current.id,
            ownerId: current.id,
            now,
          },
        );
        suspensionReviewRequired = strikeStatus.suspensionReviewRequired;
        recentOwnerStrikeCount = strikeStatus.recentOwnerStrikeCount;
      } else {
        await recordRenterCancellationEffects(tx, {
          renterId: current.id,
          ownerId: booking.item.ownerId,
          bookingId: booking.id,
          itemId: booking.itemId,
          previousStatus: booking.status,
          within48h,
          reason,
          releasedCalendarDays: releasedDays,
          releasedDepositVnd: heldVnd,
          rentalRefundPolicyVnd,
        });
      }

      const detail = await bookingRepository.findBookingById(tx, booking.id);
      if (!detail) {
        throw new AppError("ERR-SYS-001");
      }

      return {
        booking: formatBookingView(detail),
        within48h,
        warning,
        ownerStrikeRecorded: current.role === "OWNER",
        rentalRefundPolicyVnd,
        voucherIssued,
        suspensionReviewRequired,
        recentOwnerStrikeCount,
      };
    },
  );
}

/**
 * E4-F5-T3 (#295 / Q-A1): Admin hủy khẩn cấp đơn thuê ở trạng thái DEPOSIT_HELD hoặc APPROVED
 * (trước PICKED_UP) vì lý do an toàn sàn (tối thiểu 10 ký tự -> thiếu trả ERR-USR-023).
 */
export async function emergencyCancelBookingByAdmin(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; now?: Date },
): Promise<CancelBookingResult> {
  const db = options?.db ?? prisma;
  const admin = await assertActiveActor(actor, db, "ADMIN");
  const bookingId = parseBookingId(rawBookingId);
  const { reason, safetyCategory, faultParty } =
    parseAdminEmergencyCancelInput(rawInput);
  const now = options?.now ?? new Date();

  return runBookingDecisionTransaction(
    db,
    async (tx, markDecisionSnapshotRead) => {
      await lockBookingScopeForActor(tx, bookingId, admin.id);

      const booking = await bookingRepository.findBookingForDecision(
        tx,
        bookingId,
      );
      markDecisionSnapshotRead();
      if (!booking) {
        throw new AppError("ERR-USR-004");
      }

      if (booking.renterId === admin.id || booking.item.ownerId === admin.id) {
        throw new AppError("ERR-USR-008");
      }

      if (!ADMIN_EMERGENCY_CANCELLABLE_STATUSES.includes(booking.status)) {
        throw new AppError("ERR-USR-007");
      }

      const { rentalRefundPercent, rentalRefundPolicyVnd } =
        evaluatePrePickupCancellationPolicy({
          actorRole: "ADMIN",
          bookingStatus: booking.status,
          startDate: booking.startDate,
          totalVnd: booking.totalVnd,
          now,
        });

      const updated = await bookingRepository.transitionBookingStatus(tx, {
        bookingId: booking.id,
        fromStatus: booking.status,
        toStatus: "CANCELLED",
      });
      if (updated !== 1) {
        throw new AppError("ERR-SYS-002");
      }

      const releasedDays = await bookingRepository.releaseBookingCalendarDays(
        tx,
        {
          itemId: booking.itemId,
          bookingId: booking.id,
        },
      );

      const { heldVnd, isConsistent } = checkFullDepositHeld(
        booking.ledgerEntries,
        booking.depositVnd,
      );
      if (!isConsistent) {
        throw new AppError("ERR-SYS-001");
      }
      if (heldVnd > 0) {
        await appendDepositEntry(tx, {
          bookingId: booking.id,
          type: "RELEASE",
          amountVnd: heldVnd,
          eventKey: `booking:${booking.id}:cancel:release`,
          reason: "Hoàn 100% cọc do quản trị viên hủy khẩn cấp",
          createdById: admin.id,
        });
      }

      if (booking.appliedVoucherId !== null) {
        const restoredVoucher =
          await bookingRepository.releaseVoucherForBooking(tx, booking.id);
        if (restoredVoucher !== 1) {
          throw new AppError("ERR-SYS-001");
        }
      }

      if (rentalRefundPolicyVnd > 0) {
        await bookingRepository.setRentalRefundPolicy(tx, {
          bookingId: booking.id,
          amountVnd: rentalRefundPolicyVnd,
        });
        await recordRentalRefundPolicyAudit(tx, {
          actorId: admin.id,
          actorRole: "ADMIN",
          bookingId: booking.id,
          amountVnd: rentalRefundPolicyVnd,
          percent: rentalRefundPercent,
        });
      }

      const recordOwnerStrike =
        faultParty === "OWNER" && booking.status === "APPROVED";
      let voucherId: number | null = null;
      let voucherDiscountPercent: number | null = null;
      if (recordOwnerStrike) {
        const voucher = await bookingRepository.issueRentalVoucher(tx, {
          code: generateCancellationVoucherCode(),
          recipientId: booking.renterId,
          sourceBookingId: booking.id,
          discountPercent: CANCELLATION_VOUCHER_DISCOUNT_PERCENT,
        });
        voucherId = voucher.id;
        voucherDiscountPercent = voucher.discountPercent;
      }

      await recordAdminEmergencyCancellationEffects(tx, {
        adminId: admin.id,
        ownerId: booking.item.ownerId,
        renterId: booking.renterId,
        bookingId: booking.id,
        itemId: booking.itemId,
        previousStatus: booking.status,
        reason,
        safetyCategory,
        faultParty,
        recordOwnerStrike,
        releasedCalendarDays: releasedDays,
        releasedDepositVnd: heldVnd,
        rentalRefundPolicyVnd,
        voucherId,
        voucherDiscountPercent,
      });

      let suspensionReviewRequired = false;
      let recentOwnerStrikeCount = 0;
      if (recordOwnerStrike) {
        const strikeStatus =
          await recordOwnerSuspensionReviewIfThresholdReached(tx, {
            actorId: admin.id,
            ownerId: booking.item.ownerId,
            now,
          });
        suspensionReviewRequired = strikeStatus.suspensionReviewRequired;
        recentOwnerStrikeCount = strikeStatus.recentOwnerStrikeCount;
      }

      const detail = await bookingRepository.findBookingById(tx, booking.id);
      if (!detail) {
        throw new AppError("ERR-SYS-001");
      }

      return {
        booking: formatBookingView(detail),
        within48h: false,
        warning: null,
        ownerStrikeRecorded: recordOwnerStrike,
        rentalRefundPolicyVnd,
        voucherIssued: recordOwnerStrike,
        suspensionReviewRequired,
        recentOwnerStrikeCount,
      };
    },
  );
}
