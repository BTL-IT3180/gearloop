import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";

const pendingClaim = {
  status: { in: ["OPEN", "UNDER_REVIEW"] },
} satisfies Prisma.DamageClaimWhereInput;

const claimSummary = {
  id: true,
  status: true,
  reason: true,
  booking: { select: { id: true, item: { select: { title: true } } } },
} satisfies Prisma.DamageClaimSelect;

export const claimRepository = {
  listPending(db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findMany({
      where: pendingClaim,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: claimSummary,
    });
  },

  findPending(id: number, db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findFirst({
      where: { id, ...pendingClaim },
      select: {
        ...claimSummary,
        amountRequestedVnd: true,
        booking: {
          select: {
            ...claimSummary.booking.select,
            conditionReports: {
              select: {
                phase: true, note: true, createdAt: true,
                entries: {
                  orderBy: { checklistItemId: "asc" },
                  select: {
                    id: true, labelSnapshot: true, state: true, note: true, photoUrl: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  },

  startReview(tx: Prisma.TransactionClient, id: number) {
    return tx.damageClaim.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "UNDER_REVIEW" },
    });
  },

  findStatus(tx: Prisma.TransactionClient, id: number) {
    return tx.damageClaim.findUnique({ where: { id }, select: { status: true } });
  },
};
