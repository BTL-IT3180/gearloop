import { randomUUID } from "node:crypto";
import {
  Prisma,
  type BookingStatus,
  type PrismaClient,
  type Role,
} from "@prisma/client";
import {
  countInclusiveDays,
  parseBookingId,
  parseCreateBookingInput,
  parseOptionalBookingReason,
  resolveBookingPricing,
  toUtcDate,
} from "../../lib/validation/booking";
import { DEPOSIT_MAX_PERCENT } from "../../lib/validation/item";
import { requireOwnership, requireRole } from "../../lib/rbac";
import { summarizeDeposit } from "../../features/deposits/rules";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import {
  bookingRepository,
  type BookingDetailRecord,
} from "../repositories/booking.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import {
  isConcurrencyConflict,
  runTransactionWithRetry,
} from "../utils/transaction";
import { emitNotification } from "./notification.service";
import { appendDepositEntry } from "./deposit-ledger.service";

export { isConcurrencyConflict };

export type BookingActor = {
  id: number;
  role: Role;
};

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

const PENDING_OWNER_DECISION_STATUSES: readonly BookingStatus[] = [
  "REQUESTED",
  "DEPOSIT_HELD",
];

const PRE_PICKUP_CANCELLABLE_STATUSES: readonly BookingStatus[] = [
  "REQUESTED",
  "DEPOSIT_HELD",
  "APPROVED",
];

const CANCELLATION_48H_MS = 48 * 60 * 60 * 1000;
const CANCELLATION_VOUCHER_DISCOUNT_PERCENT = 10;

function toRbacSession(actor: BookingActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

function formatBookingView(
  record: BookingDetailRecord,
  includeVoucherCodes = false,
): BookingView {
  const startDate = record.startDate.toISOString().slice(0, 10);
  const endDate = record.endDate.toISOString().slice(0, 10);
  const heldDepositVnd = record.ledgerEntries
    .filter((entry) => entry.type === "DEPOSIT_HELD")
    .reduce((sum, entry) => sum + entry.amountVnd, 0);
  const refundedDepositVnd = record.ledgerEntries
    .filter((entry) => entry.type === "RELEASE" || entry.type === "VOID")
    .reduce((sum, entry) => sum + entry.amountVnd, 0);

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

function resolveDepositCap(rawValue: string | undefined): number {
  const parsed = rawValue !== undefined ? Number(rawValue) : DEPOSIT_MAX_PERCENT;
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : DEPOSIT_MAX_PERCENT;
}

async function assertActiveActor(
  actor: BookingActor | null | undefined,
  db: PrismaClient,
  ...allowedRoles: Role[]
): Promise<BookingActor> {
  requireRole(toRbacSession(actor), ...allowedRoles);
  const current = actor as BookingActor;

  const userRecord = await bookingRepository.findUserById(current.id, db);
  if (!userRecord) {
    throw new AppError("ERR-SYS-003");
  }
  if (!userRecord.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (!allowedRoles.includes(userRecord.role)) {
    throw new AppError("ERR-USR-008");
  }

  return current;
}

/**
 * Tạo yêu cầu đặt thuê (US-005 / E2-F1) trong một PostgreSQL Serializable transaction:
 * tạo Booking (REQUESTED) → chiếm đủ CalendarDay FREE → ghi DepositLedger (DEPOSIT_HELD)
 * → chuyển Booking sang DEPOSIT_HELD → ghi AuditLog → phát thông báo NTF-001 tới Owner.
 */
export async function createBookingRequest(
  actor: BookingActor | null | undefined,
  rawInput: unknown,
  options?: { db?: PrismaClient; todayUtc?: string },
): Promise<BookingView> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const input = parseCreateBookingInput(rawInput, options?.todayUtc);

  const startDateObj = toUtcDate(input.startDate);
  const endDateObj = toUtcDate(input.endDate);
  const days = countInclusiveDays(input.startDate, input.endDate);

  const createdBooking = await runTransactionWithRetry(
    db,
    async (tx) => {
      const itemMeta = await bookingRepository.findItemOwnerId(tx, input.itemId);
      if (!itemMeta) {
        throw new AppError("ERR-USR-004");
      }
      if (itemMeta.ownerId === renter.id) {
        throw new AppError("ERR-USR-022");
      }

      // Khóa theo thứ tự chuẩn: Rank 1 User([renter, owner] ASC) FOR SHARE -> Rank 2 Item FOR SHARE
      const { users, item: lockedItem } =
        await rowLockRepository.lockBookingParticipantsAndItem(tx, {
          itemId: itemMeta.id,
          renterId: renter.id,
          ownerId: itemMeta.ownerId,
        });
      const lockedRenter = users.find((user) => user.id === renter.id);
      const lockedOwner = users.find((user) => user.id === itemMeta.ownerId);
      if (!lockedRenter) {
        throw new AppError("ERR-SYS-003");
      }
      if (!lockedRenter.isActive) {
        throw new AppError("ERR-USR-011");
      }
      if (
        !lockedOwner ||
        !lockedOwner.isActive ||
        !lockedItem ||
        lockedItem.status !== "ACTIVE"
      ) {
        throw new AppError("ERR-USR-004");
      }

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
        const depositCapPercent = resolveDepositCap(capSetting?.value);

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

        const voucher = await bookingRepository.findNextAvailableVoucher(
          tx,
          renter.id,
        );
        const voucherDiscountVnd =
          voucher && pricing.totalVnd > 0
            ? Math.floor((pricing.totalVnd * voucher.discountPercent) / 100)
            : 0;
        const totalVnd = pricing.totalVnd - voucherDiscountVnd;

        const created = await bookingRepository.createBooking(tx, {
          itemId: item.id,
          renterId: renter.id,
          startDate: startDateObj,
          endDate: endDateObj,
          totalVnd,
          depositVnd: pricing.depositVnd,
          voucherDiscountVnd,
          appliedVoucherId: voucherDiscountVnd > 0 ? voucher?.id ?? null : null,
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
            throw new AppError("ERR-SYS-002");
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

        await bookingRepository.createAuditLog(tx, {
          actorId: renter.id,
          action: "booking.create",
          entity: "Booking",
          entityId: String(created.id),
          detail: {
            itemId: item.id,
            startDate: input.startDate,
            endDate: input.endDate,
            days,
            pricePerDayVnd: pricing.pricePerDayVnd,
            depositPercent: pricing.depositPercent,
            totalVndBeforeVoucher: pricing.totalVnd,
            voucherDiscountVnd,
            totalVnd,
            depositVnd: pricing.depositVnd,
            status: "DEPOSIT_HELD",
          },
        });

        await emitNotification(tx, {
          userId: item.ownerId,
          code: "NTF-001",
          bookingId: created.id,
          itemId: item.id,
        });

        const detail = await bookingRepository.findBookingById(tx, created.id);
        if (!detail) {
          throw new AppError("ERR-SYS-001");
        }
        return detail;
      },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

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

  let decisionSnapshotRead = false;
  const approved = await runTransactionWithRetry(
    db,
    async (tx) => {
      decisionSnapshotRead = false;
      const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
      if (!scope) {
        throw new AppError("ERR-USR-004");
      }
      const { users } = await rowLockRepository.lockBookingParticipantsAndItem(
        tx,
        scope,
      );
      const lockedOwner = users.find((user) => user.id === owner.id);
      if (lockedOwner && !lockedOwner.isActive) {
        throw new AppError("ERR-USR-011");
      }

      const booking = await bookingRepository.findBookingForDecision(
        tx,
        bookingId,
      );
      decisionSnapshotRead = true;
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

        await bookingRepository.createAuditLog(tx, {
          actorId: owner.id,
          action: "booking.approve",
          entity: "Booking",
          entityId: String(booking.id),
          detail: {
            itemId: booking.itemId,
            previousStatus: booking.status,
            status: "APPROVED",
          },
        });

        await emitNotification(tx, {
          userId: booking.renterId,
          code: "NTF-002",
          bookingId: booking.id,
          itemId: booking.itemId,
        });

        const detail = await bookingRepository.findBookingById(tx, booking.id);
        if (!detail) {
          throw new AppError("ERR-SYS-001");
        }
        return detail;
      },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      // Chỉ retry xung đột tương tranh xảy ra trước khi đọc snapshot quyết định (ví dụ khóa kiểm duyệt/P2028);
      // nếu xung đột xảy ra khi hai thao tác quyết định cùng đua trên 1 booking (AC-007-06) -> trả 409 ERR-SYS-002.
      shouldRetry: () => !decisionSnapshotRead,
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

  const rejected = await runTransactionWithRetry(
    db,
    async (tx) => {
      const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
      if (!scope) {
        throw new AppError("ERR-USR-004");
      }
      const { users } = await rowLockRepository.lockBookingParticipantsAndItem(
        tx,
        scope,
      );
      const lockedOwner = users.find((user) => user.id === owner.id);
      if (lockedOwner && !lockedOwner.isActive) {
        throw new AppError("ERR-USR-011");
      }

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

      const updated = await bookingRepository.transitionBookingStatusFromAny(
        tx,
        {
          bookingId: booking.id,
          fromStatuses: PENDING_OWNER_DECISION_STATUSES,
          toStatus: "CANCELLED",
        },
      );
        if (updated !== 1) {
          throw new AppError("ERR-SYS-002");
        }

        const releasedDays =
          await bookingRepository.releaseBookingCalendarDays(tx, {
            itemId: booking.itemId,
            bookingId: booking.id,
          });

        const { heldVnd, balanceVnd } = summarizeDeposit(booking.ledgerEntries);
        if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) {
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

        await bookingRepository.createAuditLog(tx, {
          actorId: owner.id,
          action: "booking.reject",
          entity: "Booking",
          entityId: String(booking.id),
          detail: {
            itemId: booking.itemId,
            previousStatus: booking.status,
            status: "CANCELLED",
            reason,
            releasedCalendarDays: releasedDays,
            releasedDepositVnd: heldVnd,
          },
        });

        await emitNotification(tx, {
          userId: booking.renterId,
          code: "NTF-003",
          bookingId: booking.id,
          itemId: booking.itemId,
        });

        const detail = await bookingRepository.findBookingById(tx, booking.id);
        if (!detail) {
          throw new AppError("ERR-SYS-001");
        }
        return detail;
      },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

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

  let decisionSnapshotRead = false;
  return runTransactionWithRetry(
    db,
    async (tx) => {
      decisionSnapshotRead = false;
      const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
      if (!scope) {
        throw new AppError("ERR-USR-004");
      }
      const { users } = await rowLockRepository.lockBookingParticipantsAndItem(
        tx,
        scope,
      );
      const lockedActor = users.find((user) => user.id === current.id);
      if (lockedActor && !lockedActor.isActive) {
        throw new AppError("ERR-USR-011");
      }

      const booking = await bookingRepository.findBookingForDecision(
        tx,
        bookingId,
      );
      decisionSnapshotRead = true;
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

        const within48h =
          current.role === "RENTER" &&
          booking.status === "APPROVED" &&
          booking.startDate.getTime() - now.getTime() <= CANCELLATION_48H_MS;
        const rentalRefundPolicyVnd =
          current.role === "OWNER" ||
          (current.role === "RENTER" &&
            booking.status === "APPROVED" &&
            !within48h)
            ? booking.totalVnd
            : 0;

        const warning = within48h
          ? "Bạn hủy trong vòng 48 giờ trước ngày nhận đồ. Theo chính sách hiện hành (Q5), cọc vẫn được hoàn 100% và thao tác hủy không bị chặn."
          : null;

        const updated = await bookingRepository.transitionBookingStatus(tx, {
          bookingId: booking.id,
          fromStatus: booking.status,
          toStatus: "CANCELLED",
        });
        if (updated !== 1) {
          throw new AppError("ERR-SYS-002");
        }

        const releasedDays =
          await bookingRepository.releaseBookingCalendarDays(tx, {
            itemId: booking.itemId,
            bookingId: booking.id,
          });

        const { heldVnd, balanceVnd } = summarizeDeposit(booking.ledgerEntries);
        if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) {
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
          await bookingRepository.createAuditLog(tx, {
            actorId: current.id,
            action: "booking.rent_refund_policy",
            entity: "Booking",
            entityId: String(booking.id),
            detail: {
              amountVnd: rentalRefundPolicyVnd,
              percent: 100,
              simulated: true,
              reason:
                current.role === "OWNER"
                  ? "Owner hủy booking đã duyệt"
                  : "Renter hủy booking trước giờ nhận trên 48 giờ",
            },
          });
        }

        let voucherIssued = false;
        if (current.role === "OWNER") {
          const voucherCode = `GL-${randomUUID().replaceAll("-", "").toUpperCase()}`;
          const voucher = await bookingRepository.issueRentalVoucher(tx, {
            code: voucherCode,
            recipientId: booking.renterId,
            sourceBookingId: booking.id,
            discountPercent: CANCELLATION_VOUCHER_DISCOUNT_PERCENT,
          });
          voucherIssued = true;
          await bookingRepository.createAuditLog(tx, {
            actorId: current.id,
            action: "booking.cancel_by_owner",
            entity: "Booking",
            entityId: String(booking.id),
            detail: {
              itemId: booking.itemId,
              previousStatus: booking.status,
              status: "CANCELLED",
              strike: true,
              reason,
              releasedCalendarDays: releasedDays,
              releasedDepositVnd: heldVnd,
              rentalRefundPolicyVnd,
              voucherId: voucher.id,
              voucherDiscountPercent: voucher.discountPercent,
            },
          });
          await bookingRepository.createAuditLog(tx, {
            actorId: current.id,
            action: "owner.cancellation_strike",
            entity: "User",
            entityId: String(current.id),
            detail: {
              bookingId: booking.id,
              itemId: booking.itemId,
              reason,
            },
          });
          await emitNotification(tx, {
            userId: booking.renterId,
            code: "NTF-006",
            bookingId: booking.id,
            itemId: booking.itemId,
          });
        } else {
          await bookingRepository.createAuditLog(tx, {
            actorId: current.id,
            action: "booking.cancel_by_renter",
            entity: "Booking",
            entityId: String(booking.id),
            detail: {
              itemId: booking.itemId,
              previousStatus: booking.status,
              status: "CANCELLED",
              within48h,
              reason,
              releasedCalendarDays: releasedDays,
              releasedDepositVnd: heldVnd,
              rentalRefundPolicyVnd,
            },
          });
          await emitNotification(tx, {
            userId: booking.item.ownerId,
            code: "NTF-005",
            bookingId: booking.id,
            itemId: booking.itemId,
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
        };
      },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      // Không tự retry sau khi đã đọc snapshot quyết định để tránh Renter hủy đè ngay sau khi Owner vừa duyệt (AC-007-06).
      shouldRetry: () => !decisionSnapshotRead,
    },
  );
}
