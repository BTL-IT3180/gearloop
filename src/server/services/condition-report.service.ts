import {
  Prisma,
  type BookingStatus,
  type ClaimStatus,
  type PrismaClient,
  type ReportItemState,
  type ReportPhase,
  type Role,
} from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { requireOwnership, requireRole } from "../../lib/rbac";
import { countInclusiveDays, parseBookingId } from "../../lib/validation/booking";
import { parseConditionReportInput } from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import {
  conditionReportRepository,
  type BookingHandoverRecord,
  type DbClient,
} from "../repositories/condition-report.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { getClaimWindowHours, HOUR_MS } from "../utils/claim-window";
import { runTransactionWithRetry } from "../utils/transaction";
import { isConcurrencyConflict, type BookingActor } from "./booking.service";
import { emitNotification } from "./notification.service";
import { attachConditionPhotosToReport } from "./upload.service";

export type ChecklistTemplateItemView = {
  id: number;
  label: string;
  required: boolean;
};

export type ConditionReportEntryView = {
  id: number;
  checklistItemId: number;
  labelSnapshot: string;
  requiredSnapshot: boolean;
  state: ReportItemState;
  note: string | null;
  photoUrl: string | null;
};

export type ConditionReportView = {
  id: number;
  phase: ReportPhase;
  note: string | null;
  capturedAt: string | null;
  createdAt: string;
  reporter: {
    id: number;
    fullName: string;
  };
  entries: ConditionReportEntryView[];
};

export type BookingHandoverDetailView = {
  booking: {
    id: number;
    itemId: number;
    itemTitle: string;
    categoryId: number;
    categoryName: string;
    ownerId: number;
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
    returnedAt: string | null;
    claimWindowHours: number;
    autoReleaseDeadlineAt: string | null;
    createdAt: string;
  };
  checklistTemplate: ChecklistTemplateItemView[];
  pickupReport: ConditionReportView | null;
  returnReport: ConditionReportView | null;
  canSubmitPickup: boolean;
  canSubmitReturn: boolean;
  claim: {
    id: number;
    status: ClaimStatus;
    reason: string;
    resolutionReason: string | null;
    amountRequestedVnd: number;
    amountAwardedVnd: number | null;
    resolvedAt: string | null;
  } | null;
  canOpenClaim: boolean;
};

function toRbacSession(actor: BookingActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

function isHandoverConflict(error: unknown): boolean {
  if (isConcurrencyConflict(error)) {
    return true;
  }
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function assertActiveHandoverActor(
  actor: BookingActor | null | undefined,
  db: DbClient,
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

  return { id: userRecord.id, role: userRecord.role };
}

type CapturedAtByPhase = {
  PICKUP?: string | null;
  RETURN?: string | null;
};

export function extractCapturedAtByPhase(
  logs: readonly { action: string; detail: Prisma.JsonValue | null }[],
): CapturedAtByPhase {
  const result: CapturedAtByPhase = {};
  for (const log of logs) {
    if (
      !log.detail ||
      typeof log.detail !== "object" ||
      Array.isArray(log.detail)
    ) {
      continue;
    }
    const rawCapturedAt = (log.detail as Record<string, unknown>).capturedAt;
    if (typeof rawCapturedAt !== "string" || Number.isNaN(Date.parse(rawCapturedAt))) {
      continue;
    }
    if (log.action === "booking.pickup" && result.PICKUP === undefined) {
      result.PICKUP = rawCapturedAt;
    } else if (log.action === "booking.return" && result.RETURN === undefined) {
      result.RETURN = rawCapturedAt;
    }
  }
  return result;
}

function formatConditionReport(
  report: BookingHandoverRecord["conditionReports"][number],
  capturedAt: string | null = null,
): ConditionReportView {
  return {
    id: report.id,
    phase: report.phase,
    note: report.note,
    capturedAt,
    createdAt: report.createdAt.toISOString(),
    reporter: {
      id: report.reporter.id,
      fullName: report.reporter.fullName,
    },
    entries: report.entries.map((entry) => ({
      id: entry.id,
      checklistItemId: entry.checklistItemId,
      labelSnapshot: entry.labelSnapshot,
      requiredSnapshot: entry.requiredSnapshot,
      state: entry.state,
      note: entry.note,
      photoUrl: entry.photoUrl,
    })),
  };
}

function formatHandoverDetailView(
  record: BookingHandoverRecord,
  actor: BookingActor,
  claimWindowHours: number,
  capturedAtByPhase: CapturedAtByPhase = {},
): BookingHandoverDetailView {
  const startDate = record.startDate.toISOString().slice(0, 10);
  const endDate = record.endDate.toISOString().slice(0, 10);
  const pickupRaw = record.conditionReports.find(
    (report) => report.phase === "PICKUP",
  );
  const returnRaw = record.conditionReports.find(
    (report) => report.phase === "RETURN",
  );
  const pickupReport = pickupRaw
    ? formatConditionReport(pickupRaw, capturedAtByPhase.PICKUP ?? null)
    : null;
  const returnReport = returnRaw
    ? formatConditionReport(returnRaw, capturedAtByPhase.RETURN ?? null)
    : null;
  const { heldVnd, balanceVnd } = summarizeDeposit(record.ledgerEntries);
  const [rawClaim = null] = record.claims;
  const claim = rawClaim
    ? {
        id: rawClaim.id,
        status: rawClaim.status,
        reason: rawClaim.reason,
        resolutionReason:
          rawClaim.status === "RESOLVED"
            ? (record.ledgerEntries.find(
                (entry) =>
                  entry.eventKey === `claim:${rawClaim.id}:resolve` &&
                  (entry.type === "DEDUCT" || entry.type === "RELEASE") &&
                  entry.reason.trim().length > 0,
              )?.reason.trim() ?? null)
            : null,
        amountRequestedVnd: rawClaim.amountRequestedVnd,
        amountAwardedVnd: rawClaim.amountAwardedVnd,
        resolvedAt: rawClaim.resolvedAt ? rawClaim.resolvedAt.toISOString() : null,
      }
    : null;
  const autoReleaseDeadlineAt = record.returnedAt
    ? new Date(
        record.returnedAt.getTime() + claimWindowHours * HOUR_MS,
      ).toISOString()
    : null;

  return {
    booking: {
      id: record.id,
      itemId: record.itemId,
      itemTitle: record.item.title,
      categoryId: record.item.categoryId,
      categoryName: record.item.category.name,
      ownerId: record.item.ownerId,
      ownerName: record.item.owner.fullName,
      renterId: record.renterId,
      renterName: record.renter.fullName,
      startDate,
      endDate,
      days: countInclusiveDays(startDate, endDate),
      status: record.status,
      totalVnd: record.totalVnd,
      depositVnd: record.depositVnd,
      heldDepositVnd: heldVnd,
      returnedAt: record.returnedAt ? record.returnedAt.toISOString() : null,
      claimWindowHours,
      autoReleaseDeadlineAt,
      createdAt: record.createdAt.toISOString(),
    },
    checklistTemplate: record.item.category.checklistItems.map((item) => ({
      id: item.id,
      label: item.label,
      required: item.required,
    })),
    pickupReport,
    returnReport,
    canSubmitPickup:
      actor.role === "RENTER" &&
      record.renterId === actor.id &&
      record.status === "APPROVED" &&
      !pickupReport,
    canSubmitReturn:
      actor.role === "OWNER" &&
      record.item.ownerId === actor.id &&
      record.status === "PICKED_UP" &&
      !returnReport,
    claim,
    canOpenClaim:
      actor.role !== "ADMIN" && record.status === "RETURNED" && !claim &&
      record.depositVnd > 0 &&
      autoReleaseDeadlineAt !== null && Date.now() < Date.parse(autoReleaseDeadlineAt) &&
      heldVnd === record.depositVnd && balanceVnd === heldVnd && pickupReport !== null &&
      (returnReport?.entries.some(({ state }) => state === "NOT_OK") ?? false),
  };
}

/**
 * Lấy thông tin giao nhận, checklist danh mục và biên bản PICKUP/RETURN (nếu có) của một đơn thuê.
 * Chỉ RENTER của đơn, OWNER của thiết bị hoặc ADMIN (chỉ đọc) được phép truy cập.
 */
export async function getBookingHandoverDetail(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  options?: { db?: PrismaClient },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const current = await assertActiveHandoverActor(
    actor,
    db,
    "RENTER",
    "OWNER",
    "ADMIN",
  );
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(current);

  const record = await conditionReportRepository.findBookingForHandover(
    db,
    bookingId,
  );
  if (!record) {
    throw new AppError("ERR-USR-004");
  }

  if (current.role === "RENTER") {
    requireOwnership({ ownerId: record.renterId }, session);
  } else if (current.role === "OWNER") {
    requireOwnership({ ownerId: record.item.ownerId }, session);
  }

  const [policy, auditLogs] = await Promise.all([
    bookingRepository.findPolicyValue(db, "claim_window_hours"),
    conditionReportRepository.findHandoverAuditLogs(db, bookingId),
  ]);
  const claimWindowHours = getClaimWindowHours(policy?.value);

  return formatHandoverDetailView(
    record,
    current,
    claimWindowHours,
    extractCapturedAtByPhase(auditLogs),
  );
}

/**
 * E3-F1 (US-010): Renter hoàn thành ConditionReport PICKUP và xác nhận nhận đồ.
 * Chuyển Booking APPROVED → PICKED_UP trong cùng transaction, ghi AuditLog và phát NTF-007 cho Owner.
 */
export async function confirmBookingPickup(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; now?: Date },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveHandoverActor(actor, db, "RENTER");
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(renter);

  try {
    return await runTransactionWithRetry(
      db,
      async (tx) => {
        const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
        if (!scope) {
          throw new AppError("ERR-USR-004");
        }
        const { users } = await rowLockRepository.lockBookingHierarchy(
          tx,
          scope,
          "NO_KEY_UPDATE",
        );
        const lockedRenter = users.find((user) => user.id === renter.id);
        if (lockedRenter && !lockedRenter.isActive) {
          throw new AppError("ERR-USR-011");
        }

        const booking = await conditionReportRepository.findBookingForHandover(
          tx,
          bookingId,
        );
        if (!booking) {
          throw new AppError("ERR-USR-004");
        }

        requireOwnership({ ownerId: booking.renterId }, session);

        const existingPickup = booking.conditionReports.some(
          (report) => report.phase === "PICKUP",
        );
        if (booking.status !== "APPROVED" || existingPickup) {
          throw new AppError("ERR-USR-016");
        }

        const parsed = parseConditionReportInput(
          rawInput,
          booking.item.category.checklistItems,
          options?.now,
        );

        const updated = await bookingRepository.transitionBookingStatus(tx, {
          bookingId: booking.id,
          fromStatus: "APPROVED",
          toStatus: "PICKED_UP",
        });
        if (updated !== 1) {
          throw new AppError("ERR-SYS-002");
        }

        const createdReport =
          await conditionReportRepository.createConditionReport(tx, {
            bookingId: booking.id,
            phase: "PICKUP",
            reporterId: renter.id,
            note: parsed.note,
            entries: parsed.entries,
          });

        await attachConditionPhotosToReport(tx, {
          actorId: renter.id,
          bookingId: booking.id,
          phase: "PICKUP",
          reportId: createdReport.id,
          photoUrls: parsed.entries.map((entry) => entry.photoUrl),
          now: options?.now ?? new Date(),
        });

        await bookingRepository.createAuditLog(tx, {
          actorId: renter.id,
          action: "booking.pickup",
          entity: "Booking",
          entityId: String(booking.id),
          detail: {
            itemId: booking.itemId,
            reportId: createdReport.id,
            capturedAt: parsed.capturedAt,
            previousStatus: "APPROVED",
            status: "PICKED_UP",
            entryCount: parsed.entries.length,
            notOkCount: parsed.notOkCount,
            photoCount: parsed.photoCount,
          },
        });

        await emitNotification(tx, {
          userId: booking.item.ownerId,
          code: "NTF-007",
          bookingId: booking.id,
          itemId: booking.itemId,
        });

        const [detail, policy, auditLogs] = await Promise.all([
          conditionReportRepository.findBookingForHandover(tx, booking.id),
          bookingRepository.findPolicyValue(tx, "claim_window_hours"),
          conditionReportRepository.findHandoverAuditLogs(tx, booking.id),
        ]);
        if (!detail) {
          throw new AppError("ERR-SYS-001");
        }

        const capturedAtByPhase = extractCapturedAtByPhase(auditLogs);
        return formatHandoverDetailView(
          detail,
          renter,
          getClaimWindowHours(policy?.value),
          {
            ...capturedAtByPhase,
            PICKUP: capturedAtByPhase.PICKUP ?? parsed.capturedAt,
          },
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isHandoverConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}

/**
 * E3-F2 (US-011): Owner hoàn thành ConditionReport RETURN và xác nhận đã nhận lại đồ.
 * Chuyển Booking PICKED_UP → RETURNED (DB trigger tự ghi returnedAt UTC), ghi AuditLog và phát NTF-008 cho Renter.
 */
export async function confirmBookingReturn(
  actor: BookingActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; now?: Date },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveHandoverActor(actor, db, "OWNER");
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(owner);

  try {
    return await runTransactionWithRetry(
      db,
      async (tx) => {
        const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
        if (!scope) {
          throw new AppError("ERR-USR-004");
        }
        const { users } = await rowLockRepository.lockBookingHierarchy(
          tx,
          scope,
          "NO_KEY_UPDATE",
        );
        const lockedOwner = users.find((user) => user.id === owner.id);
        if (lockedOwner && !lockedOwner.isActive) {
          throw new AppError("ERR-USR-011");
        }

        const booking = await conditionReportRepository.findBookingForHandover(
          tx,
          bookingId,
        );
        if (!booking) {
          throw new AppError("ERR-USR-004");
        }

        requireOwnership({ ownerId: booking.item.ownerId }, session);

        const existingReturn = booking.conditionReports.some(
          (report) => report.phase === "RETURN",
        );
        if (booking.status !== "PICKED_UP" || existingReturn) {
          throw new AppError("ERR-USR-017");
        }

        const parsed = parseConditionReportInput(
          rawInput,
          booking.item.category.checklistItems,
          options?.now,
        );

        // Không gán returnedAt từ code ứng dụng — trigger Booking_check_links tự ghi UTC một lần.
        const updated = await bookingRepository.transitionBookingStatus(tx, {
          bookingId: booking.id,
          fromStatus: "PICKED_UP",
          toStatus: "RETURNED",
        });
        if (updated !== 1) {
          throw new AppError("ERR-SYS-002");
        }

        const createdReport =
          await conditionReportRepository.createConditionReport(tx, {
            bookingId: booking.id,
            phase: "RETURN",
            reporterId: owner.id,
            note: parsed.note,
            entries: parsed.entries,
          });

        await attachConditionPhotosToReport(tx, {
          actorId: owner.id,
          bookingId: booking.id,
          phase: "RETURN",
          reportId: createdReport.id,
          photoUrls: parsed.entries.map((entry) => entry.photoUrl),
          now: options?.now ?? new Date(),
        });

        const [detail, policy] = await Promise.all([
          conditionReportRepository.findBookingForHandover(tx, booking.id),
          bookingRepository.findPolicyValue(tx, "claim_window_hours"),
        ]);
        if (!detail || !detail.returnedAt) {
          throw new AppError("ERR-SYS-001");
        }
        const claimWindowHours = getClaimWindowHours(policy?.value);

        await bookingRepository.createAuditLog(tx, {
          actorId: owner.id,
          action: "booking.return",
          entity: "Booking",
          entityId: String(booking.id),
          detail: {
            itemId: booking.itemId,
            reportId: createdReport.id,
            capturedAt: parsed.capturedAt,
            returnedAt: detail.returnedAt.toISOString(),
            claimWindowHours,
            previousStatus: "PICKED_UP",
            status: "RETURNED",
            entryCount: parsed.entries.length,
            notOkCount: parsed.notOkCount,
            photoCount: parsed.photoCount,
          },
        });

        await emitNotification(tx, {
          userId: booking.renterId,
          code: "NTF-008",
          bookingId: booking.id,
          itemId: booking.itemId,
        });

        const auditLogs = await conditionReportRepository.findHandoverAuditLogs(
          tx,
          booking.id,
        );
        const capturedAtByPhase = extractCapturedAtByPhase(auditLogs);
        return formatHandoverDetailView(detail, owner, claimWindowHours, {
          ...capturedAtByPhase,
          RETURN: capturedAtByPhase.RETURN ?? parsed.capturedAt,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isHandoverConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}
