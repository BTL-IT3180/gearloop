import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { bookingRepository } from "../repositories/booking.repository";
import { claimRepository } from "../repositories/claim.repository";
import { claimIdSchema } from "../utils/claim-validation";
import { parseInput } from "../utils/validation";
import type { ServiceActor } from "./item.service";

function requireAdmin(actor: ServiceActor | null | undefined) {
  if (!actor) throw unauthorized();
  requireRole({ user: { id: String(actor.id), role: actor.role } }, "ADMIN");
  return actor.id;
}

export function listPendingClaims(actor: ServiceActor | null, tx?: Prisma.TransactionClient) {
  requireAdmin(actor);
  return claimRepository.listPending(tx);
}

export function getPendingClaim(actor: ServiceActor | null, rawId: string, tx?: Prisma.TransactionClient) {
  requireAdmin(actor);
  const id = claimIdSchema.safeParse(rawId);
  return id.success ? claimRepository.findPending(id.data, tx) : null;
}

export async function startClaimReview(
  actor: ServiceActor | null,
  rawId: string,
  tx?: Prisma.TransactionClient,
) {
  const actorId = requireAdmin(actor);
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
