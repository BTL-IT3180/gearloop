import type { Prisma } from "@prisma/client";
import { prisma } from "../db/client";

const pendingClaim = {
  status: { in: ["OPEN", "UNDER_REVIEW"] },
} satisfies Prisma.DamageClaimWhereInput;

const claimSummary = {
  id: true,
  status: true,
  reason: true,
  createdAt: true,
  amountRequestedVnd: true,
  openedBy: { select: { id: true } },
  booking: {
    select: {
      id: true, startDate: true, endDate: true, renterId: true,
      item: { select: { title: true, ownerId: true } },
    },
  },
} satisfies Prisma.DamageClaimSelect;

export const claimRepository = {
  listPending(db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findMany({
      where: pendingClaim,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        ...claimSummary,
        booking: {
          select: {
            ...claimSummary.booking.select,
            conditionReports: { select: { phase: true } },
          },
        },
      },
    });
  },

  listResolved(db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findMany({
      where: { status: "RESOLVED" },
      orderBy: [{ resolvedAt: "desc" }, { id: "desc" }],
      select: {
        ...claimSummary,
        amountAwardedVnd: true,
        resolvedAt: true,
        booking: {
          select: {
            ...claimSummary.booking.select,
            depositVnd: true,
            ledgerEntries: {
              where: {
                eventKey: { startsWith: "claim:" },
                type: { in: ["DEDUCT", "RELEASE"] },
              },
              orderBy: { id: "desc" },
              select: { eventKey: true, reason: true },
            },
          },
        },
      },
    });
  },

  findDetail(id: number, db: Prisma.TransactionClient = prisma) {
    return db.damageClaim.findUnique({
      where: { id },
      select: {
        ...claimSummary,
        amountAwardedVnd: true,
        resolvedAt: true,
        booking: {
          select: {
            ...claimSummary.booking.select,
            depositVnd: true,
            ledgerEntries: {
              where: {
                eventKey: `claim:${id}:resolve`,
                type: { in: ["DEDUCT", "RELEASE"] },
              },
              orderBy: { id: "desc" },
              take: 1,
              select: { reason: true },
            },
            conditionReports: {
              orderBy: { phase: "asc" },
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

  findOpeningAudit(id: number, db: Prisma.TransactionClient = prisma) {
    return db.auditLog.findFirst({
      where: { entity: "DamageClaim", entityId: String(id), action: "claim.open" },
      select: { detail: true },
    });
  },

  findResolutionAudit(id: number, db: Prisma.TransactionClient = prisma) {
    return db.auditLog.findFirst({
      where: { entity: "DamageClaim", entityId: String(id), action: "claim.resolve" },
      orderBy: { id: "desc" },
      select: { detail: true },
    });
  },

  findResolutionAudits(ids: readonly number[], db: Prisma.TransactionClient = prisma) {
    if (ids.length === 0) return Promise.resolve([]);
    return db.auditLog.findMany({
      where: {
        entity: "DamageClaim",
        action: "claim.resolve",
        entityId: { in: ids.map(String) },
      },
      orderBy: { id: "desc" },
      select: { entityId: true, detail: true },
    });
  },

  startReview(tx: Prisma.TransactionClient, id: number) {
    return tx.damageClaim.updateMany({
      where: { id, status: "OPEN" },
      data: { status: "UNDER_REVIEW" },
    });
  },

  findBookingId(tx: Prisma.TransactionClient, id: number) {
    return tx.damageClaim.findUnique({ where: { id }, select: { bookingId: true } });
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
            renterId: true, itemId: true,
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
      where: { id, ...pendingClaim },
      data: { ...data, status: "RESOLVED" },
    });
  },

  findBookingForOpening(tx: Prisma.TransactionClient, bookingId: number, entryId: number) {
    return tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        itemId: true,
        renterId: true,
        item: { select: { ownerId: true } },
        returnedAt: true,
        _count: { select: { claims: true } },
        conditionReports: {
          select: {
            phase: true,
            entries: { where: { id: entryId, state: "NOT_OK" }, select: { labelSnapshot: true } },
          },
        },
      },
    });
  },

  open(
    tx: Prisma.TransactionClient,
    data: { bookingId: number; openedById: number; amountRequestedVnd: number; reason: string },
  ) {
    return tx.damageClaim.create({ data, select: { id: true, status: true } });
  },

  listActiveAdminIds(tx: Prisma.TransactionClient) {
    return tx.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
  },
};
