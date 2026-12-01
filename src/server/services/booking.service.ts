import { Prisma, type BookingStatus, type PrismaClient, type Role } from "@prisma/client";
import {
  countInclusiveDays,
  parseCreateBookingInput,
  resolveBookingPricing,
  toUtcDate,
} from "../../lib/validation/booking";
import { DEPOSIT_MAX_PERCENT } from "../../lib/validation/item";
import { requireRole } from "../../lib/rbac";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import {
  bookingRepository,
  type BookingDetailRecord,
} from "../repositories/booking.repository";
import { emitNotification } from "./notification.service";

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
  startDate: string;
  endDate: string;
  days: number;
  status: BookingStatus;
  totalVnd: number;
  depositVnd: number;
  heldDepositVnd: number;
  createdAt: string;
};

function toRbacSession(actor: BookingActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

function formatBookingView(record: BookingDetailRecord): BookingView {
  const startDate = record.startDate.toISOString().slice(0, 10);
  const endDate = record.endDate.toISOString().slice(0, 10);
  const heldDepositVnd = record.ledgerEntries
    .filter((entry) => entry.type === "DEPOSIT_HELD")
    .reduce((sum, entry) => sum + entry.amountVnd, 0);

  return {
    id: record.id,
    itemId: record.itemId,
    itemTitle: record.item.title,
    categoryName: record.item.category.name,
    ownerName: record.item.owner.fullName,
    renterId: record.renterId,
    startDate,
    endDate,
    days: countInclusiveDays(startDate, endDate),
    status: record.status,
    totalVnd: record.totalVnd,
    depositVnd: record.depositVnd,
    heldDepositVnd,
    createdAt: record.createdAt.toISOString(),
  };
}

function resolveDepositCap(rawValue: string | undefined): number {
  const parsed = rawValue !== undefined ? Number(rawValue) : DEPOSIT_MAX_PERCENT;
  return Number.isSafeInteger(parsed) && parsed > 0
    ? parsed
    : DEPOSIT_MAX_PERCENT;
}

/**
 * Nhận diện lỗi xung đột tương tranh PostgreSQL/Prisma (serialization failure / deadlock).
 */
export function isConcurrencyConflict(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034";
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as {
    code?: unknown;
    meta?: { code?: unknown };
  };
  return (
    candidate.code === "P2034" ||
    candidate.code === "40001" ||
    candidate.code === "40P01" ||
    candidate.meta?.code === "40001" ||
    candidate.meta?.code === "40P01"
  );
}

async function assertActiveRenter(
  actor: BookingActor | null | undefined,
  db: PrismaClient,
): Promise<BookingActor> {
  requireRole(toRbacSession(actor), "RENTER");
  const renter = actor as BookingActor;

  const renterRecord = await bookingRepository.findUserById(renter.id, db);
  if (!renterRecord) {
    throw new AppError("ERR-SYS-003");
  }
  if (!renterRecord.isActive) {
    throw new AppError("ERR-USR-011");
  }
  if (renterRecord.role !== "RENTER") {
    throw new AppError("ERR-USR-008");
  }

  return renter;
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
  const renter = await assertActiveRenter(actor, db);
  const input = parseCreateBookingInput(rawInput, options?.todayUtc);

  const startDateObj = toUtcDate(input.startDate);
  const endDateObj = toUtcDate(input.endDate);
  const days = countInclusiveDays(input.startDate, input.endDate);

  try {
    const createdBooking = await db.$transaction(
      async (tx) => {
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
          throw new AppError("ERR-USR-004");
        }

        const created = await bookingRepository.createBooking(tx, {
          itemId: item.id,
          renterId: renter.id,
          startDate: startDateObj,
          endDate: endDateObj,
          totalVnd: pricing.totalVnd,
          depositVnd: pricing.depositVnd,
        });

        const reservedCount = await bookingRepository.reserveFreeCalendarDays(tx, {
          itemId: item.id,
          bookingId: created.id,
          startDate: startDateObj,
          endDate: endDateObj,
        });
        if (reservedCount !== days) {
          throw new AppError("ERR-USR-001");
        }

        if (pricing.depositVnd > 0) {
          await bookingRepository.createDepositHold(tx, {
            bookingId: created.id,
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
            totalVnd: pricing.totalVnd,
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

    return formatBookingView(createdBooking);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isConcurrencyConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}

/**
 * Lấy danh sách đơn thuê của chính Renter đang đăng nhập.
 */
export async function listRenterBookings(
  actor: BookingActor | null | undefined,
  options?: { db?: PrismaClient },
): Promise<BookingView[]> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveRenter(actor, db);
  const records = await bookingRepository.listBookingsByRenter(renter.id, db);
  return records.map(formatBookingView);
}
