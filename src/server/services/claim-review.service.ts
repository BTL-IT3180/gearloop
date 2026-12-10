import type { Prisma } from "@prisma/client";
import { calculateDeductionVnd, summarizeDeposit } from "../../features/deposits/rules";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { bookingRepository } from "../repositories/booking.repository";
import { claimRepository } from "../repositories/claim.repository";
import { listLedgerAmounts, lockDepositBooking } from "../repositories/deposit-ledger.repository";
import { claimDecisionSchema, claimIdSchema } from "../utils/claim-validation";
import { parseInput, parseValidatedInput } from "../utils/validation";
import { appendDepositEntry } from "./deposit-ledger.service";
import type { ServiceActor } from "./item.service";
import { emitNotifications } from "./notification.service";

export function requireClaimAdmin(actor: ServiceActor | null | undefined) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "ADMIN");
  return actor.id;
}

export function listPendingClaims(actor: ServiceActor | null, tx?: Prisma.TransactionClient) {
  requireClaimAdmin(actor);
  return claimRepository.listPending(tx);
}

export function getClaimDetail(actor: ServiceActor | null, rawId: string, tx?: Prisma.TransactionClient) {
  requireClaimAdmin(actor);
  const id = claimIdSchema.safeParse(rawId);
  return id.success ? claimRepository.findDetail(id.data, tx) : null;
}

export async function startClaimReview(
  actor: ServiceActor | null,
  rawId: string,
  tx?: Prisma.TransactionClient,
) {
  const actorId = requireClaimAdmin(actor);
  const id = parseInput(claimIdSchema, rawId, "ERR-USR-005", ["Mã khiếu nại"]);

  async function startReview(db: Prisma.TransactionClient) {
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

  return tx ? startReview(tx) : prisma.$transaction(startReview);
}

export async function resolveClaim(
  actor: ServiceActor | null,
  rawId: string,
  input: unknown,
  tx?: Prisma.TransactionClient,
) {
  const actorId = requireClaimAdmin(actor);
  const id = parseInput(claimIdSchema, rawId, "ERR-USR-005", ["Mã khiếu nại"]);
  const { amountAwardedVnd, deductPercent, reason } = parseValidatedInput(claimDecisionSchema, input, {
    defaultCode: "ERR-USR-019",
    codeByPath: { reason: "ERR-USR-023" },
  });

  async function settle(db: Prisma.TransactionClient) {
    const claim = await claimRepository.findSettlementTarget(db, id);
    if (claim?.status !== "UNDER_REVIEW") throw new AppError("ERR-USR-018");
    const { id: bookingId, renterId, itemId, item, conditionReports } = claim.booking;
    const booking = await lockDepositBooking(db, bookingId);
    if (!booking || (booking.status !== "RETURNED" && booking.status !== "DISPUTED")) {
      throw new AppError("ERR-USR-018");
    }
    if (conditionReports.length !== 2) throw new AppError("ERR-USR-013");

    const { heldVnd, balanceVnd } = summarizeDeposit(await listLedgerAmounts(db, bookingId));
    if (heldVnd !== booking.depositVnd || balanceVnd !== heldVnd) throw new AppError("ERR-USR-018");
    if (amountAwardedVnd > heldVnd || (deductPercent !== undefined
      && amountAwardedVnd !== calculateDeductionVnd(heldVnd, deductPercent))) {
      throw new AppError("ERR-USR-019");
    }

    const resolvedAt = new Date();
    const claimUpdate = await claimRepository.resolve(db, id, {
      amountAwardedVnd, resolvedById: actorId, resolvedAt,
    });
    if (claimUpdate.count !== 1) throw new AppError("ERR-USR-018");

    // Claims already attached to RETURNED bookings use the same state transitions.
    if (booking.status === "RETURNED") {
      await bookingRepository.transitionBookingStatus(db, {
        bookingId, fromStatus: "RETURNED", toStatus: "DISPUTED",
      });
    }
    const transitioned = await bookingRepository.transitionBookingStatus(db, {
      bookingId, fromStatus: "DISPUTED", toStatus: "RESOLVED",
    });
    if (transitioned !== 1) throw new AppError("ERR-SYS-002");

    const amountReleasedVnd = heldVnd - amountAwardedVnd;
    const entry = { bookingId, eventKey: `claim:${id}:resolve`, reason, createdById: actorId };
    if (amountAwardedVnd > 0) {
      await appendDepositEntry(db, { ...entry, type: "DEDUCT", amountVnd: amountAwardedVnd });
    }
    if (amountReleasedVnd > 0) {
      await appendDepositEntry(db, { ...entry, type: "RELEASE", amountVnd: amountReleasedVnd });
    }
    await bookingRepository.createAuditLog(db, {
      actorId, action: "claim.resolve", entity: "DamageClaim", entityId: String(id),
      detail: {
        bookingId, fromStatus: "UNDER_REVIEW", toStatus: "RESOLVED", reason,
        deductPercent: deductPercent ?? (heldVnd > 0 ? amountAwardedVnd / heldVnd * 100 : 0),
        amountAwardedVnd, amountReleasedVnd, resolvedAt: resolvedAt.toISOString(),
      },
    });
    await emitNotifications(db, [item.ownerId, renterId].map((userId) => ({
      userId, code: "NTF-011", bookingId, itemId,
    })));
    return { id, status: "RESOLVED" as const, amountAwardedVnd, amountReleasedVnd };
  }

  return tx ? settle(tx) : prisma.$transaction(settle, { isolationLevel: "ReadCommitted" });
}
