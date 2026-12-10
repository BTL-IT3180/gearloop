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

  findDetail(id: number, db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findUnique({
      where: { id },
      select: {
        ...claimSummary,
        amountRequestedVnd: true,
        amountAwardedVnd: true,
        booking: {
          select: {
            ...claimSummary.booking.select,
            depositVnd: true,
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

  findSettlementTarget(tx: Prisma.TransactionClient, id: number) {
    return tx.damageClaim.findUnique({
      where: { id },
      select: {
        status: true,
        booking: {
          select: {
            id: true, renterId: true, itemId: true,
            item: { select: { ownerId: true } },
            conditionReports: { select: { phase: true } },
          },
        },
      },
    });
  },

  resolve(
    tx: Prisma.TransactionClient,
    id: number,
    data: { amountAwardedVnd: number; resolvedById: number; resolvedAt: Date },
  ) {
    return tx.damageClaim.updateMany({
      where: { id, status: "UNDER_REVIEW" },
      data: { ...data, status: "RESOLVED" },
    });
  },
};
