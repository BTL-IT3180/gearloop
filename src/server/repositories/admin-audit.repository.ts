import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";
import { AUDIT_ACTION_LABELS, MODERATION_AUDIT_ACTIONS } from "../../lib/admin-audit";
import type { ExportAuditLogQuery } from "../../lib/validation/admin-audit";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AuditLogQueryParams = ExportAuditLogQuery & {
  actions?: readonly string[];
  entity?: string;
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

// Cùng một bộ điều kiện cho danh sách và CSV; phân trang chỉ áp dụng danh sách.
export function buildAuditLogWhere(query: ExportAuditLogQuery): Prisma.AuditLogWhereInput {
  const conditions: Prisma.AuditLogWhereInput[] = [];
  if (query.fromDate || query.toDate) {
    conditions.push({ createdAt: { gte: query.fromDate, lte: query.toDate } });
  }
  if (query.action) conditions.push({ action: query.action });
  if (query.entityType) conditions.push({ entity: query.entityType });
  if (query.entityId) conditions.push({ entityId: query.entityId });
  if (query.actorId !== undefined) conditions.push({ actorId: query.actorId });
  if (query.scope === "moderation") {
    conditions.push({ action: { in: [...MODERATION_AUDIT_ACTIONS] } });
  }
  const q = query.q?.trim();
  if (q) {
    const contains = { contains: q, mode: "insensitive" as const };
    conditions.push({ OR: [
      { action: contains }, { entity: contains }, { entityId: contains },
      { actor: { fullName: contains } },
      { detail: { path: ["reason"], string_contains: q, mode: "insensitive" } },
      { action: { in: Object.entries(AUDIT_ACTION_LABELS)
        .filter(([, label]) => label.toLowerCase().includes(q.toLowerCase()))
        .map(([action]) => action) } },
    ] });
  }
  return { AND: conditions };
}

export const adminAuditRepository = {
  async listAuditLogs(
    params: AuditLogQueryParams,
    db: DbClient = prisma,
  ) {
    const conditions: Prisma.AuditLogWhereInput[] = [buildAuditLogWhere(params)];
    if (params.actions && params.actions.length > 0) {
      conditions.push({ action: { in: [...params.actions] } });
    }
    if (params.entity) {
      conditions.push({ entity: params.entity });
    }
    if (params.cursor) {
      conditions.push({ OR: [
        { createdAt: { lt: params.cursor.createdAt } },
        { createdAt: params.cursor.createdAt, id: { lt: params.cursor.id } },
      ] });
    }

    return db.auditLog.findMany({
      where: { AND: conditions },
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
