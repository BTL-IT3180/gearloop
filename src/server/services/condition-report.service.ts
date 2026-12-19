import type {
  BookingStatus,
  ClaimStatus,
  Prisma,
  PrismaClient,
  ReportItemState,
  ReportPhase,
} from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { requireOwnership } from "../../lib/rbac";
import { countInclusiveDays, parseBookingId } from "../../lib/validation/booking";
import {
  normalizeHandoverOtcCode,
  parseConditionReportInput,
  parseHandoverIdempotencyKey,
} from "../../lib/validation/condition-report";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { bookingRepository } from "../repositories/booking.repository";
import {
  conditionReportRepository,
  type BookingHandoverRecord,
} from "../repositories/condition-report.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { toRbacSession, type ServiceActor } from "../utils/actor";
import { getClaimWindowHours, HOUR_MS } from "../utils/claim-window";
import {
  buildHandoverOtcIssueDetail,
  computeHandoverRequestFingerprint,
  extractHandoverAuditMetadata,
  HANDOVER_OTC_ISSUE_ACTION,
  hashHandoverOtcCode,
  verifyHandoverOtcHash,
  type HandoverAuditMetadata,
  type HandoverPhaseConfirmationLog,
} from "../utils/handover-otc";
import {
  isUniqueOrConcurrencyConflict,
  runSerializableTransaction,
} from "../utils/transaction";
import { assertActiveActor } from "./active-account.service";
import { emitNotification } from "./notification.service";
import { attachConditionPhotosToReport } from "./upload.service";

/**
 * Trạng thái nguồn bắt buộc của từng giai đoạn bàn giao (E4-F4-T4 #290):
 * - Nhận đồ (PICKUP): chỉ bắt đầu khi booking đang APPROVED, do RENTER xác nhận.
 * - Trả đồ (RETURN): chỉ bắt đầu khi booking đang PICKED_UP, do OWNER xác nhận.
 * Không thêm trạng thái hết hạn sau 24 giờ và không phát NTF-004.
 */
export const PICKUP_ALLOWED_SOURCE_STATUS: BookingStatus = "APPROVED";
export const RETURN_ALLOWED_SOURCE_STATUS: BookingStatus = "PICKED_UP";

export type ChecklistTemplateItemView = {
  id: number;
  label: string;
  required: boolean;
};

export type BookingPickupPointSnapshotView = {
  id: number;
  name: string;
  address: string;
  area: string;
};

export type HandoverOtcPhaseView = {
  issuedAt: string | null;
  usedAt: string | null;
  /**
   * Mã OTC chỉ hiển thị cho bên đối diện trên phiên đăng nhập của chính họ:
   * - Giai đoạn PICKUP: hiển thị cho OWNER khi đơn đang APPROVED và mã chưa dùng.
   * - Giai đoạn RETURN: hiển thị cho RENTER khi đơn đang PICKED_UP và mã chưa dùng.
   * Bên còn lại và ADMIN luôn nhận null.
   */
  counterpartyCode: string | null;
};

export type HandoverOtcView = {
  pickup: HandoverOtcPhaseView;
  return: HandoverOtcPhaseView;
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
  confirmedAt: string | null;
  otcUsedAt: string | null;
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
    pickupPoint: BookingPickupPointSnapshotView | null;
    returnedAt: string | null;
    claimWindowHours: number;
    autoReleaseDeadlineAt: string | null;
    pickupPoint: {
      name: string;
      address: string;
      area: string;
    } | null;
    createdAt: string;
  };
  checklistTemplate: ChecklistTemplateItemView[];
  pickupReport: ConditionReportView | null;
  returnReport: ConditionReportView | null;
  handoverOtc: HandoverOtcView;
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

function readRawField(rawInput: unknown, key: string): unknown {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    return undefined;
  }
  return (rawInput as Record<string, unknown>)[key];
}

function resolveIdempotencyKey(
  rawInput: unknown,
  optionKey?: string | null,
): string | null {
  const fromBody = parseHandoverIdempotencyKey(
    readRawField(rawInput, "idempotencyKey"),
  );
  if (fromBody) {
    return fromBody;
  }
  return parseHandoverIdempotencyKey(optionKey);
}

function verifyHandoverOtcForPhase(params: {
  bookingId: number;
  phase: ReportPhase;
  rawOtcCode: unknown;
  metadata: HandoverAuditMetadata;
}): { normalizedCode: string; codeHash: string } {
  const normalizedCode = normalizeHandoverOtcCode(params.rawOtcCode);
  if (!normalizedCode) {
    throw new AppError("ERR-USR-005", ["Mã xác thực bàn giao (OTC)"], 400);
  }

  const issued = params.metadata.issuedOtc;
  if (!issued) {
    throw new AppError("ERR-USR-005", ["Mã OTC không hợp lệ cho lượt thuê này"], 400);
  }

  const expectedRecord =
    params.phase === "PICKUP" ? issued.pickup : issued.return;
  const oppositePhase: ReportPhase =
    params.phase === "PICKUP" ? "RETURN" : "PICKUP";
  const oppositeRecord =
    params.phase === "PICKUP" ? issued.return : issued.pickup;

  const candidateHash = hashHandoverOtcCode(
    params.bookingId,
    params.phase,
    normalizedCode,
  );
  if (verifyHandoverOtcHash(expectedRecord.codeHash, candidateHash)) {
    const phaseLog =
      params.phase === "PICKUP" ? params.metadata.pickup : params.metadata.return;
    if (phaseLog?.otcUsedAt) {
      throw new AppError(
        params.phase === "PICKUP" ? "ERR-USR-016" : "ERR-USR-017",
      );
    }
    return { normalizedCode, codeHash: candidateHash };
  }

  const oppositeHash = hashHandoverOtcCode(
    params.bookingId,
    oppositePhase,
    normalizedCode,
  );
  if (verifyHandoverOtcHash(oppositeRecord.codeHash, oppositeHash)) {
    throw new AppError(
      "ERR-USR-005",
      ["Mã OTC không đúng giai đoạn bàn giao"],
      400,
    );
  }

  throw new AppError(
    "ERR-USR-005",
    ["Mã OTC không hợp lệ cho lượt thuê này"],
    400,
  );
}

function isMatchingIdempotentRetry(params: {
  booking: BookingHandoverRecord;
  phase: ReportPhase;
  rawInput: unknown;
  idempotencyKey: string | null;
  phaseLog: HandoverPhaseConfirmationLog | null;
  now?: Date;
}): boolean {
  if (!params.idempotencyKey || !params.phaseLog) {
    return false;
  }
  if (
    !params.phaseLog.idempotencyKey ||
    params.phaseLog.idempotencyKey !== params.idempotencyKey
  ) {
    return false;
  }
  if (!params.phaseLog.otcCodeHash || !params.phaseLog.requestFingerprint) {
    return false;
  }

  const normalizedOtc = normalizeHandoverOtcCode(
    readRawField(params.rawInput, "otcCode"),
  );
  if (!normalizedOtc) {
    return false;
  }

  const candidateOtcHash = hashHandoverOtcCode(
    params.booking.id,
    params.phase,
    normalizedOtc,
  );
  if (!verifyHandoverOtcHash(params.phaseLog.otcCodeHash, candidateOtcHash)) {
    return false;
  }

  try {
    const parsed = parseConditionReportInput(
      params.rawInput,
      params.booking.item.category.checklistItems,
      params.now,
    );
    const candidateFingerprint = computeHandoverRequestFingerprint({
      bookingId: params.booking.id,
      phase: params.phase,
      otcCodeHash: candidateOtcHash,
      capturedAt: parsed.capturedAt,
      note: parsed.note,
      entries: parsed.entries,
    });
    return verifyHandoverOtcHash(
      params.phaseLog.requestFingerprint,
      candidateFingerprint,
    );
  } catch {
    return false;
  }
}

async function ensureHandoverOtcIssued(
  db: PrismaClient,
  bookingId: number,
  actorId: number,
): Promise<void> {
  await runSerializableTransaction(db, async (tx) => {
    const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
    if (!scope) {
      return;
    }
    await rowLockRepository.lockBookingHierarchy(tx, scope, "NO_KEY_UPDATE");

    const existingLogs = await conditionReportRepository.findHandoverAuditLogs(
      tx,
      bookingId,
    );
    const metadata = extractHandoverAuditMetadata(existingLogs);
    if (metadata.issuedOtc) {
      return;
    }

    await bookingRepository.createAuditLog(tx, {
      actorId,
      action: HANDOVER_OTC_ISSUE_ACTION,
      entity: "Booking",
      entityId: String(bookingId),
      detail: buildHandoverOtcIssueDetail({
        bookingId,
        itemId: scope.itemId,
        issuedAt: new Date(),
      }),
    });
  });
}

function formatConditionReport(
  report: BookingHandoverRecord["conditionReports"][number],
  phaseLog: HandoverPhaseConfirmationLog | null = null,
): ConditionReportView {
  return {
    id: report.id,
    phase: report.phase,
    note: report.note,
    capturedAt: phaseLog?.capturedAt ?? null,
    confirmedAt: phaseLog?.confirmedAt ?? report.createdAt.toISOString(),
    otcUsedAt: phaseLog?.otcUsedAt ?? null,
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

function formatHandoverOtcView(
  record: BookingHandoverRecord,
  actor: ServiceActor,
  metadata: HandoverAuditMetadata,
  hasPickupReport: boolean,
  hasReturnReport: boolean,
): HandoverOtcView {
  const pickupUsedAt = metadata.pickup?.otcUsedAt ?? null;
  const returnUsedAt = metadata.return?.otcUsedAt ?? null;

  const showPickupCodeToOwner =
    actor.role === "OWNER" &&
    record.item.ownerId === actor.id &&
    record.status === PICKUP_ALLOWED_SOURCE_STATUS &&
    !hasPickupReport &&
    !pickupUsedAt;

  const showReturnCodeToRenter =
    actor.role === "RENTER" &&
    record.renterId === actor.id &&
    record.status === RETURN_ALLOWED_SOURCE_STATUS &&
    !hasReturnReport &&
    !returnUsedAt;

  return {
    pickup: {
      issuedAt: metadata.issuedOtc?.pickup.issuedAt ?? null,
      usedAt: pickupUsedAt,
      counterpartyCode: showPickupCodeToOwner
        ? (metadata.issuedOtc?.pickup.code ?? null)
        : null,
    },
    return: {
      issuedAt: metadata.issuedOtc?.return.issuedAt ?? null,
      usedAt: returnUsedAt,
      counterpartyCode: showReturnCodeToRenter
        ? (metadata.issuedOtc?.return.code ?? null)
        : null,
    },
  };
}

function formatHandoverDetailView(
  record: BookingHandoverRecord,
  actor: ServiceActor,
  claimWindowHours: number,
  metadata: HandoverAuditMetadata = {
    issuedOtc: null,
    pickup: null,
    return: null,
  },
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
    ? formatConditionReport(pickupRaw, metadata.pickup)
    : null;
  const returnReport = returnRaw
    ? formatConditionReport(returnRaw, metadata.return)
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

  const pickupPoint: BookingPickupPointSnapshotView | null =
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
      pickupPoint,
      returnedAt: record.returnedAt ? record.returnedAt.toISOString() : null,
      claimWindowHours,
      autoReleaseDeadlineAt,
      pickupPoint:
        record.pickupPointName !== null &&
        record.pickupPointAddress !== null &&
        record.pickupPointArea !== null
          ? {
              name: record.pickupPointName,
              address: record.pickupPointAddress,
              area: record.pickupPointArea,
            }
          : null,
      createdAt: record.createdAt.toISOString(),
    },
    checklistTemplate: record.item.category.checklistItems.map((item) => ({
      id: item.id,
      label: item.label,
      required: item.required,
    })),
    pickupReport,
    returnReport,
    handoverOtc: formatHandoverOtcView(
      record,
      actor,
      metadata,
      Boolean(pickupReport),
      Boolean(returnReport),
    ),
    canSubmitPickup:
      actor.role === "RENTER" &&
      record.renterId === actor.id &&
      record.status === PICKUP_ALLOWED_SOURCE_STATUS &&
      !pickupReport,
    canSubmitReturn:
      actor.role === "OWNER" &&
      record.item.ownerId === actor.id &&
      record.status === RETURN_ALLOWED_SOURCE_STATUS &&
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
 * Lấy thông tin giao nhận, bản sao điểm nhận đồ, trạng thái OTC theo vai trò,
 * checklist danh mục và biên bản PICKUP/RETURN (nếu có) của một đơn thuê.
 * Chỉ RENTER của đơn, OWNER của thiết bị hoặc ADMIN (chỉ đọc) được phép truy cập.
 */
export async function getBookingHandoverDetail(
  actor: ServiceActor | null | undefined,
  rawBookingId: unknown,
  options?: { db?: PrismaClient },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const current = await assertActiveActor(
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

  const [policy, initialAuditLogs] = await Promise.all([
    bookingRepository.findPolicyValue(db, "claim_window_hours"),
    conditionReportRepository.findHandoverAuditLogs(db, bookingId),
  ]);
  let metadata = extractHandoverAuditMetadata(initialAuditLogs);

  // Hỗ trợ các booking APPROVED/PICKED_UP được tạo trực tiếp (ví dụ seed/test) chưa có cặp mã OTC.
  if (
    !metadata.issuedOtc &&
    (record.status === PICKUP_ALLOWED_SOURCE_STATUS ||
      record.status === RETURN_ALLOWED_SOURCE_STATUS)
  ) {
    await ensureHandoverOtcIssued(db, record.id, record.item.ownerId);
    const refreshedAuditLogs =
      await conditionReportRepository.findHandoverAuditLogs(db, bookingId);
    metadata = extractHandoverAuditMetadata(refreshedAuditLogs);
  }

  const claimWindowHours = getClaimWindowHours(policy?.value);

  return formatHandoverDetailView(
    record,
    current,
    claimWindowHours,
    metadata,
  );
}

/**
 * E3-F1 & E4-F4-T4 (US-010, #290): Renter xác thực mã OTC nhận đồ một lần,
 * hoàn thành ConditionReport PICKUP và xác nhận nhận đồ.
 * Chuyển Booking APPROVED → PICKED_UP trong cùng transaction, ghi AuditLog (UTC)
 * và phát đúng 1 thông báo NTF-007 cho Owner (idempotent khi retry cùng idempotencyKey).
 */
export async function confirmBookingPickup(
  actor: ServiceActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; now?: Date; idempotencyKey?: string | null },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const renter = await assertActiveActor(actor, db, "RENTER");
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(renter);
  const idempotencyKey = resolveIdempotencyKey(rawInput, options?.idempotencyKey);

  try {
    return await runSerializableTransaction(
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

        const existingAuditLogs =
          await conditionReportRepository.findHandoverAuditLogs(tx, booking.id);
        const existingMetadata = extractHandoverAuditMetadata(existingAuditLogs);

        const existingPickup = booking.conditionReports.some(
          (report) => report.phase === "PICKUP",
        );
        if (existingPickup) {
          if (
            isMatchingIdempotentRetry({
              booking,
              phase: "PICKUP",
              rawInput,
              idempotencyKey,
              phaseLog: existingMetadata.pickup,
              now: options?.now,
            })
          ) {
            const policy = await bookingRepository.findPolicyValue(
              tx,
              "claim_window_hours",
            );
            return formatHandoverDetailView(
              booking,
              renter,
              getClaimWindowHours(policy?.value),
              existingMetadata,
            );
          }
          throw new AppError("ERR-USR-016");
        }

        if (booking.status !== PICKUP_ALLOWED_SOURCE_STATUS) {
          throw new AppError("ERR-USR-016");
        }

        const verifiedOtc = verifyHandoverOtcForPhase({
          bookingId: booking.id,
          phase: "PICKUP",
          rawOtcCode: readRawField(rawInput, "otcCode"),
          metadata: existingMetadata,
        });

        const parsed = parseConditionReportInput(
          rawInput,
          booking.item.category.checklistItems,
          options?.now,
        );

        const confirmedAt = options?.now ?? new Date();
        const confirmedAtIso = confirmedAt.toISOString();
        const requestFingerprint = computeHandoverRequestFingerprint({
          bookingId: booking.id,
          phase: "PICKUP",
          otcCodeHash: verifiedOtc.codeHash,
          capturedAt: parsed.capturedAt,
          note: parsed.note,
          entries: parsed.entries,
        });

        const updated = await bookingRepository.transitionBookingStatus(tx, {
          bookingId: booking.id,
          fromStatus: PICKUP_ALLOWED_SOURCE_STATUS,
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
          now: confirmedAt,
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
            confirmedAt: confirmedAtIso,
            otcCodeHash: verifiedOtc.codeHash,
            otcUsedAt: confirmedAtIso,
            idempotencyKey,
            requestFingerprint,
            pickupPointId: booking.pickupPointId,
            pickupPointName: booking.pickupPointName,
            previousStatus: PICKUP_ALLOWED_SOURCE_STATUS,
            status: "PICKED_UP",
            entryCount: parsed.entries.length,
            notOkCount: parsed.notOkCount,
            photoCount: parsed.photoCount,
          },
        });

        const alreadyNotified =
          await conditionReportRepository.hasHandoverNotification(tx, {
            bookingId: booking.id,
            userId: booking.item.ownerId,
            code: "NTF-007",
          });
        if (!alreadyNotified) {
          await emitNotification(tx, {
            userId: booking.item.ownerId,
            code: "NTF-007",
            bookingId: booking.id,
            itemId: booking.itemId,
          });
        }

        const [detail, policy, auditLogs] = await Promise.all([
          conditionReportRepository.findBookingForHandover(tx, booking.id),
          bookingRepository.findPolicyValue(tx, "claim_window_hours"),
          conditionReportRepository.findHandoverAuditLogs(tx, booking.id),
        ]);
        if (!detail) {
          throw new AppError("ERR-SYS-001");
        }

        const metadata = extractHandoverAuditMetadata(auditLogs);
        return formatHandoverDetailView(
          detail,
          renter,
          getClaimWindowHours(policy?.value),
          metadata,
        );
      },
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isUniqueOrConcurrencyConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}

/**
 * E3-F2 & E4-F4-T4 (US-011, #290): Owner xác thực mã OTC trả đồ một lần,
 * hoàn thành ConditionReport RETURN và xác nhận đã nhận lại đồ.
 * Chuyển Booking PICKED_UP → RETURNED (DB trigger tự ghi returnedAt UTC),
 * ghi AuditLog (UTC) và phát đúng 1 thông báo NTF-008 cho Renter (idempotent khi retry).
 */
export async function confirmBookingReturn(
  actor: ServiceActor | null | undefined,
  rawBookingId: unknown,
  rawInput: unknown,
  options?: { db?: PrismaClient; now?: Date; idempotencyKey?: string | null },
): Promise<BookingHandoverDetailView> {
  const db = options?.db ?? prisma;
  const owner = await assertActiveActor(actor, db, "OWNER");
  const bookingId = parseBookingId(rawBookingId);
  const session = toRbacSession(owner);
  const idempotencyKey = resolveIdempotencyKey(rawInput, options?.idempotencyKey);

  try {
    return await runSerializableTransaction(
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

        const existingAuditLogs =
          await conditionReportRepository.findHandoverAuditLogs(tx, booking.id);
        const existingMetadata = extractHandoverAuditMetadata(existingAuditLogs);

        const existingReturn = booking.conditionReports.some(
          (report) => report.phase === "RETURN",
        );
        if (existingReturn) {
          if (
            isMatchingIdempotentRetry({
              booking,
              phase: "RETURN",
              rawInput,
              idempotencyKey,
              phaseLog: existingMetadata.return,
              now: options?.now,
            })
          ) {
            const policy = await bookingRepository.findPolicyValue(
              tx,
              "claim_window_hours",
            );
            return formatHandoverDetailView(
              booking,
              owner,
              getClaimWindowHours(policy?.value),
              existingMetadata,
            );
          }
          throw new AppError("ERR-USR-017");
        }

        const hasPickupReport = booking.conditionReports.some(
          (report) => report.phase === "PICKUP",
        );
        if (booking.status !== RETURN_ALLOWED_SOURCE_STATUS || !hasPickupReport) {
          throw new AppError("ERR-USR-017");
        }

        const verifiedOtc = verifyHandoverOtcForPhase({
          bookingId: booking.id,
          phase: "RETURN",
          rawOtcCode: readRawField(rawInput, "otcCode"),
          metadata: existingMetadata,
        });

        const parsed = parseConditionReportInput(
          rawInput,
          booking.item.category.checklistItems,
          options?.now,
        );

        const confirmedAt = options?.now ?? new Date();
        const confirmedAtIso = confirmedAt.toISOString();
        const requestFingerprint = computeHandoverRequestFingerprint({
          bookingId: booking.id,
          phase: "RETURN",
          otcCodeHash: verifiedOtc.codeHash,
          capturedAt: parsed.capturedAt,
          note: parsed.note,
          entries: parsed.entries,
        });

        // Không gán returnedAt từ code ứng dụng — trigger Booking_check_links tự ghi UTC một lần.
        const updated = await bookingRepository.transitionBookingStatus(tx, {
          bookingId: booking.id,
          fromStatus: RETURN_ALLOWED_SOURCE_STATUS,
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
          now: confirmedAt,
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
            confirmedAt: confirmedAtIso,
            otcCodeHash: verifiedOtc.codeHash,
            otcUsedAt: confirmedAtIso,
            idempotencyKey,
            requestFingerprint,
            pickupPointId: booking.pickupPointId,
            pickupPointName: booking.pickupPointName,
            returnedAt: detail.returnedAt.toISOString(),
            claimWindowHours,
            previousStatus: RETURN_ALLOWED_SOURCE_STATUS,
            status: "RETURNED",
            entryCount: parsed.entries.length,
            notOkCount: parsed.notOkCount,
            photoCount: parsed.photoCount,
          },
        });

        const alreadyNotified =
          await conditionReportRepository.hasHandoverNotification(tx, {
            bookingId: booking.id,
            userId: booking.renterId,
            code: "NTF-008",
          });
        if (!alreadyNotified) {
          await emitNotification(tx, {
            userId: booking.renterId,
            code: "NTF-008",
            bookingId: booking.id,
            itemId: booking.itemId,
          });
        }

        const auditLogs = await conditionReportRepository.findHandoverAuditLogs(
          tx,
          booking.id,
        );
        const metadata = extractHandoverAuditMetadata(auditLogs);
        return formatHandoverDetailView(detail, owner, claimWindowHours, metadata);
      },
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (isUniqueOrConcurrencyConflict(error)) {
      throw new AppError("ERR-SYS-002");
    }
    throw error;
  }
}
