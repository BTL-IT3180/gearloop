import { Prisma, type PrismaClient } from "@prisma/client";
import { calculateDeductionVnd, summarizeDeposit } from "../../features/deposits/rules";
import { requireOwnership } from "../../lib/rbac";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { bookingRepository } from "../repositories/booking.repository";
import { claimRepository } from "../repositories/claim.repository";
import { conditionReportRepository } from "../repositories/condition-report.repository";
import { listLedgerAmounts } from "../repositories/deposit-ledger.repository";
import { rowLockRepository } from "../repositories/row-lock.repository";
import { toRbacSession, type ServiceActor } from "../utils/actor";
import { claimDecisionSchema, claimIdSchema, openClaimSchema } from "../utils/claim-validation";
import { getClaimWindowHours, HOUR_MS } from "../utils/claim-window";
import { runTransactionWithRetry } from "../utils/transaction";
import { parseInput, parseValidatedInput } from "../utils/validation";
import { assertActiveAccount } from "./active-account.service";
import { extractCapturedAtByPhase } from "./condition-report.service";
import { appendDepositEntry } from "./deposit-ledger.service";
import { emitNotifications } from "./notification.service";

export function requireClaimAdmin(actor: ServiceActor | null | undefined) {
  if (!actor) throw unauthorized();
  requireRole(toRbacSession(actor), "ADMIN");
  return actor.id;
}

function extractDetailString(
  detail: Prisma.JsonValue | null | undefined,
  key: string,
): string | null {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return null;
  }
  const value = (detail as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

// Xem và phân xử khiếu nại đối chiếu lại admin trong PostgreSQL (còn hoạt động, đúng
// vai trò), không chỉ tin vai trò trong phiên — kể cả khi service được gọi trực tiếp.
export async function listPendingClaims(actor: ServiceActor | null, tx?: Prisma.TransactionClient) {
  await assertActiveAccount(actor, tx ?? prisma, "ADMIN");
  return claimRepository.listPending(tx);
}

export async function listResolvedClaims(actor: ServiceActor | null, tx?: Prisma.TransactionClient) {
  await assertActiveAccount(actor, tx ?? prisma, "ADMIN");
  const claims = await claimRepository.listResolved(tx);
  const audits = await claimRepository.findResolutionAudits(
    claims.map(({ id }) => id),
    tx,
  );
  const reasonByClaimId = new Map<string, string>();
  for (const audit of audits) {
    if (!audit.entityId || reasonByClaimId.has(audit.entityId)) continue;
    const reason = extractDetailString(audit.detail, "reason");
    if (reason) reasonByClaimId.set(audit.entityId, reason);
  }
  return claims.map((claim) => {
    const ledgerReason = claim.booking.ledgerEntries.find(
      (entry) => entry.eventKey === `claim:${claim.id}:resolve` && entry.reason.trim().length > 0,
    )?.reason.trim() ?? null;
    return {
      id: claim.id,
      status: claim.status,
      reason: claim.reason,
      resolutionReason: reasonByClaimId.get(String(claim.id)) ?? ledgerReason,
      amountRequestedVnd: claim.amountRequestedVnd,
      createdAt: claim.createdAt,
      openedBy: claim.openedBy,
      amountAwardedVnd: claim.amountAwardedVnd,
      resolvedAt: claim.resolvedAt,
      booking: {
        id: claim.booking.id,
        startDate: claim.booking.startDate,
        endDate: claim.booking.endDate,
        renterId: claim.booking.renterId,
        depositVnd: claim.booking.depositVnd,
        item: claim.booking.item,
      },
    };
  });
}

export async function getClaimDetail(actor: ServiceActor | null, rawId: string, tx?: Prisma.TransactionClient) {
  await assertActiveAccount(actor, tx ?? prisma, "ADMIN");
  const id = claimIdSchema.safeParse(rawId);
  if (!id.success) return null;
  const claim = await claimRepository.findDetail(id.data, tx);
  if (!claim) return null;
  const [logs, opening, resolution] = await Promise.all([
    conditionReportRepository.findHandoverAuditLogs(tx, claim.booking.id),
    claimRepository.findOpeningAudit(claim.id, tx),
    claimRepository.findResolutionAudit(claim.id, tx),
  ]);
  const reportedEntryLabel = extractDetailString(opening?.detail, "label");
  const ledgerResolutionReason = claim.booking.ledgerEntries[0]?.reason.trim() || null;
  const resolutionReason = extractDetailString(resolution?.detail, "reason") ?? ledgerResolutionReason;
  return {
    ...claim,
    capturedAtByPhase: extractCapturedAtByPhase(logs),
    reportedEntryLabel,
    resolutionReason,
  };
}

export async function startClaimReview(
  actor: ServiceActor | null,
  rawId: string,
  tx?: Prisma.TransactionClient,
  dbClient: PrismaClient = prisma,
) {
  const actorId = requireClaimAdmin(actor);
  const id = parseInput(claimIdSchema, rawId, "ERR-USR-005", ["Mã khiếu nại"]);
  await assertActiveAccount(actor, tx ?? dbClient, "ADMIN");

  async function startReview(db: Prisma.TransactionClient) {
    const scope = await rowLockRepository.findClaimLockScope(db, id);
    if (!scope) throw new AppError("ERR-USR-018");
    const { booking } = await rowLockRepository.lockBookingHierarchy(
      db,
      scope,
      "NO_KEY_UPDATE",
    );
    if (!booking) throw new AppError("ERR-USR-018");
    await rowLockRepository.lockClaimsByIds(db, [id], "NO_KEY_UPDATE");

    const { count } = await claimRepository.startReview(db, id);
    if (count === 1) {
      await bookingRepository.createAuditLog(db, {
        actorId,
        action: "claim.start_review",
        entity: "DamageClaim",
        entityId: String(id),
        detail: { fromStatus: "OPEN", toStatus: "UNDER_REVIEW" },
      });
    } else if ((await claimRepository.findStatus(db, id))?.status !== "UNDER_REVIEW") {
      throw new AppError("ERR-USR-018");
    }
    return { id, status: "UNDER_REVIEW" as const };
  }

  return tx
    ? startReview(tx)
    : runTransactionWithRetry(dbClient, startReview, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
}

export function requireClaimParticipant(actor: ServiceActor | null) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "OWNER", "RENTER");
  return actor;
}

export async function openClaim(
  actor: ServiceActor | null,
  input: unknown,
  tx?: Prisma.TransactionClient,
  now?: Date,
  dbClient: PrismaClient = prisma,
) {
  const participant = requireClaimParticipant(actor);
  const { bookingId, conditionReportEntryId, amountRequestedVnd, reason } = parseValidatedInput(
    openClaimSchema,
    input,
    {
      defaultCode: "ERR-USR-005",
      fieldLabels: {
        "": "Lượt thuê, hạng mục hư hỏng, số tiền và lý do",
        bookingId: "Lượt thuê",
        conditionReportEntryId: "Hạng mục hư hỏng",
        amountRequestedVnd: "Số tiền yêu cầu",
        reason: "Lý do mở khiếu nại",
      },
    },
  );
  const effectiveNow = now ?? new Date();
  if (Number.isNaN(effectiveNow.getTime())) {
    throw new AppError("ERR-SYS-001");
  }

  async function open(db: Prisma.TransactionClient) {
    // Luôn kiểm tra tài khoản còn hoạt động và vai trò thật từ DB, không tin role/userId phía client.
    const actorRecord = await bookingRepository.findUserById(participant.id, db);
    if (!actorRecord) throw new AppError("ERR-SYS-003");
    if (!actorRecord.isActive) throw new AppError("ERR-USR-011");
    if (actorRecord.role !== "OWNER" && actorRecord.role !== "RENTER") {
      throw new AppError("ERR-USR-008");
    }

    // Khóa theo thứ tự chuẩn: Rank 1 User -> Rank 2 Item -> Rank 3 Booking (chia sẻ với quyết toán & kiểm duyệt).
    const scope = await rowLockRepository.findBookingLockScope(db, bookingId);
    if (!scope) throw new AppError("ERR-USR-004");
    const { users, booking: locked } = await rowLockRepository.lockBookingHierarchy(
      db,
      scope,
      "NO_KEY_UPDATE",
    );
    const lockedParticipant = users.find((user) => user.id === actorRecord.id);
    if (lockedParticipant) {
      if (!lockedParticipant.isActive) {
        throw new AppError("ERR-USR-011");
      }
      if (lockedParticipant.role !== "OWNER" && lockedParticipant.role !== "RENTER") {
        throw new AppError("ERR-USR-008");
      }
    }
    if (!locked) throw new AppError("ERR-USR-004");
    const verifiedRole = lockedParticipant?.role ?? actorRecord.role;

    const booking = await claimRepository.findBookingForOpening(db, bookingId, conditionReportEntryId);
    if (!booking) throw new AppError("ERR-USR-004");
    const { renterId, itemId, item, returnedAt, conditionReports } = booking;
    requireOwnership({ ownerId: verifiedRole === "OWNER" ? item.ownerId : renterId }, {
      user: { id: String(actorRecord.id), role: verifiedRole },
    });

    if (locked.status !== "RETURNED" || booking._count.claims > 0 || !returnedAt) {
      throw new AppError("ERR-USR-018");
    }
    const policy = await bookingRepository.findPolicyValue(db, "claim_window_hours");
    const windowMs = getClaimWindowHours(policy?.value) * HOUR_MS;
    if (effectiveNow.getTime() - returnedAt.getTime() >= windowMs) {
      throw new AppError("ERR-USR-012");
    }

    const pickupReport = conditionReports.find(({ phase }) => phase === "PICKUP");
    const returnReport = conditionReports.find(({ phase }) => phase === "RETURN");
    const evidence = returnReport?.entries[0];
    if (!pickupReport || !returnReport || !evidence) {
      throw new AppError("ERR-USR-013");
    }

    const { heldVnd, balanceVnd } = summarizeDeposit(await listLedgerAmounts(db, bookingId));
    if (heldVnd !== locked.depositVnd || balanceVnd !== heldVnd) {
      throw new AppError("ERR-USR-018");
    }
    if (amountRequestedVnd <= 0 || amountRequestedVnd > locked.depositVnd) {
      throw new AppError("ERR-USR-005", ["Số tiền yêu cầu"], 400);
    }

    const claim = await claimRepository.open(db, {
      bookingId,
      openedById: actorRecord.id,
      amountRequestedVnd,
      reason,
    });
    await bookingRepository.createAuditLog(db, {
      actorId: actorRecord.id,
      action: "claim.open",
      entity: "DamageClaim",
      entityId: String(claim.id),
      detail: { bookingId, conditionReportEntryId, label: evidence.labelSnapshot, amountRequestedVnd, reason },
    });
    if (claim.status === "OPEN") {
      const otherPartyId = verifiedRole === "OWNER" ? renterId : item.ownerId;
      const admins = await claimRepository.listActiveAdminIds(db);
      const recipients = new Set([otherPartyId, ...admins.map(({ id }) => id)]);
      recipients.delete(actorRecord.id);
      if (recipients.size > 0) {
        await emitNotifications(
          db,
          [...recipients].map((userId) => ({ userId, code: "NTF-010", bookingId, itemId })),
        );
      }
    }
    return claim;
  }

  return tx
    ? open(tx)
    : runTransactionWithRetry(dbClient, open, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
}

export async function resolveClaim(
  actor: ServiceActor | null,
  rawId: string,
  input: unknown,
  tx?: Prisma.TransactionClient,
  dbClient: PrismaClient = prisma,
) {
  requireClaimAdmin(actor);
  const id = parseInput(claimIdSchema, rawId, "ERR-USR-005", ["Mã khiếu nại"]);
  const { amountAwardedVnd, deductPercent, reason } = parseValidatedInput(claimDecisionSchema, input, {
    defaultCode: "ERR-USR-019",
    codeByPath: { reason: "ERR-USR-023" },
  });
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 10) {
    throw new AppError("ERR-USR-023");
  }
  if (!Number.isInteger(amountAwardedVnd) || amountAwardedVnd < 0) {
    throw new AppError("ERR-USR-019");
  }

  async function settle(db: Prisma.TransactionClient) {
    // Luôn kiểm tra tài khoản còn hoạt động và vai trò ADMIN thật từ DB, không tin phiên/client.
    const { id: actorId } = await assertActiveAccount(actor, db, "ADMIN");

    const scope = await rowLockRepository.findClaimLockScope(db, id);
    if (!scope) throw new AppError("ERR-USR-018");
    const { bookingId } = scope;
    // Khóa theo thứ tự chuẩn: Rank 1 User -> Rank 2 Item -> Rank 3 Booking (khóa sổ cọc) -> Rank 4 DamageClaim
    const { booking } = await rowLockRepository.lockBookingHierarchy(db, scope, "NO_KEY_UPDATE");
    const [lockedClaim] = await rowLockRepository.lockClaimsByIds(db, [id], "NO_KEY_UPDATE");
    if (!booking || (booking.status !== "RETURNED" && booking.status !== "DISPUTED")) {
      throw new AppError("ERR-USR-018");
    }
    if (!lockedClaim || (lockedClaim.status !== "OPEN" && lockedClaim.status !== "UNDER_REVIEW")) {
      throw new AppError("ERR-USR-018");
    }
    const claim = await claimRepository.findSettlementTarget(db, id);
    if (claim?.status !== "OPEN" && claim?.status !== "UNDER_REVIEW") throw new AppError("ERR-USR-018");
    const { renterId, itemId, item, conditionReports } = claim.booking;
    if (conditionReports.length !== 2) throw new AppError("ERR-USR-013");

    const { heldVnd, balanceVnd } = summarizeDeposit(await listLedgerAmounts(db, bookingId));
    if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) throw new AppError("ERR-USR-018");
    if (
      !Number.isInteger(amountAwardedVnd) ||
      amountAwardedVnd < 0 ||
      amountAwardedVnd > heldVnd ||
      (deductPercent !== undefined && amountAwardedVnd !== calculateDeductionVnd(heldVnd, deductPercent))
    ) {
      throw new AppError("ERR-USR-019");
    }

    const resolvedAt = new Date();
    const claimUpdate = await claimRepository.resolve(db, id, {
      amountAwardedVnd, resolvedById: actorId, resolvedAt,
    });
    if (claimUpdate.count !== 1) throw new AppError("ERR-USR-018");

    const amountReleasedVnd = heldVnd - amountAwardedVnd;
    const entry = { bookingId, eventKey: `claim:${id}:resolve`, reason: trimmedReason, createdById: actorId };
    if (amountAwardedVnd > 0) {
      await appendDepositEntry(db, { ...entry, type: "DEDUCT", amountVnd: amountAwardedVnd });
    }
    if (amountReleasedVnd > 0) {
      await appendDepositEntry(db, { ...entry, type: "RELEASE", amountVnd: amountReleasedVnd });
    }
    // Finish both ledger entries before the booking reaches a terminal status.
    const transitioned = await bookingRepository.transitionBookingStatus(db, {
      bookingId, fromStatus: booking.status, toStatus: "RESOLVED",
    });
    if (transitioned !== 1) throw new AppError("ERR-SYS-002");
    await bookingRepository.createAuditLog(db, {
      actorId,
      action: "claim.resolve",
      entity: "DamageClaim",
      entityId: String(id),
      detail: {
        bookingId,
        fromStatus: claim.status,
        toStatus: "RESOLVED",
        reason: trimmedReason,
        outcome: amountAwardedVnd > 0 ? "RESOLVED_DEDUCT" : "RESOLVED_RELEASE",
        ...(deductPercent !== undefined ? { deductPercent } : {}),
        amountAwardedVnd,
        amountReleasedVnd,
        resolvedAt: resolvedAt.toISOString(),
      },
    });
    await emitNotifications(db, [item.ownerId, renterId].map((userId) => ({
      userId, code: "NTF-011", bookingId, itemId,
    })));
    return { id, status: "RESOLVED" as const, amountAwardedVnd, amountReleasedVnd };
  }

  return tx
    ? settle(tx)
    : runTransactionWithRetry(dbClient, settle, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
}
