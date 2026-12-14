import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AuditLogQueryParams = {
  actions?: readonly string[];
  entity?: string;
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
};
