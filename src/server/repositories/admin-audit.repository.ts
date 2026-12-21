import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AuditLogQueryParams = {
  actions?: readonly string[];
  entity?: string;
  fromDate?: Date;
  toDate?: Date;
  action?: string;
  limit: number;
  cursor?: AuditLogCursor;
};

export type AuditLogCursor = {
  createdAt: Date;
  id: number;
};

export type AuditLogBatchParams = {
  where: Prisma.AuditLogWhereInput;
  cursor?: AuditLogCursor;
  limit: number;
};

export const adminAuditRepository = {
  async listAuditLogs(
    params: AuditLogQueryParams,
    db: DbClient = prisma,
  ) {
    const {
      actions,
      entity,
      fromDate,
      toDate,
      action,
      limit,
      cursor,
    } = params;

    const where: Prisma.AuditLogWhereInput = {};
    if (actions && actions.length > 0) {
      where.action = { in: [...actions] };
    }
    if (action) {
      where.action = action;
    }
    if (entity) {
      where.entity = entity;
    }
    if (fromDate || toDate) {
      where.createdAt = {};
      if (fromDate) where.createdAt.gte = fromDate;
      if (toDate) where.createdAt.lte = toDate;
    }

    const conditions: Prisma.AuditLogWhereInput[] = [where];
    if (cursor) {
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: { equals: cursor.createdAt }, id: { lt: cursor.id } },
        ],
      });
    }

    return db.auditLog.findMany({
      where: { AND: conditions },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        actorId: true,
        action: true,
        entity: true,
        entityId: true,
        detail: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
    });
  },

  async listAuditLogsBatch(
    params: AuditLogBatchParams,
    db: DbClient = prisma,
  ) {
    const { where, cursor, limit } = params;
    const conditions: Prisma.AuditLogWhereInput[] = [where];
    if (cursor) {
      conditions.push({
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: { equals: cursor.createdAt }, id: { lt: cursor.id } },
        ],
      });
    }

    return db.auditLog.findMany({
      where: { AND: conditions },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: {
        id: true,
        actorId: true,
        action: true,
        entity: true,
        entityId: true,
        detail: true,
        createdAt: true,
      },
    });
  },
};
