import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AuditLogQueryParams = {
  actions?: readonly string[];
  entity?: string;
  limit: number;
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
    const where: Prisma.AuditLogWhereInput = {};
    if (params.actions && params.actions.length > 0) {
      where.action = { in: [...params.actions] };
    }
    if (params.entity) {
      where.entity = params.entity;
    }

    return db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: params.limit,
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
