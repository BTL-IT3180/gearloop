import type { Prisma, PrismaClient, Role } from "@prisma/client";
import { prisma } from "../db/client";
import { adminAuditRepository } from "../repositories/admin-audit.repository";
import { assertActiveAdmin, type AdminActor } from "./admin-user.service";
import { MODERATION_AUDIT_ACTIONS } from "../../lib/admin-audit";
import type { ExportAuditLogQuery } from "../../lib/validation/admin-audit";
import type { AuditLogCursor } from "../repositories/admin-audit.repository";

type DbClient = PrismaClient | Prisma.TransactionClient;

export { MODERATION_AUDIT_ACTIONS };

export type AdminAuditScope = "all" | "moderation";

export type ListAdminAuditLogsQuery = ExportAuditLogQuery & {
  scope?: AdminAuditScope;
  entity?: string;
  limit?: number;
  cursor?: AuditLogCursor;
};

export type AdminAuditLogView = {
  id: number;
  action: string;
  entity: string;
  entityId: string | null;
  actorId: number | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: Role | null;
  reason: string | null;
  previousStatus: string | null;
  nextStatus: string | null;
  createdAt: string;
};

const DEFAULT_AUDIT_LIMIT = 50;
const MAX_AUDIT_LIMIT = 200;

function normalizeLimit(rawLimit: number | undefined): number {
  if (rawLimit === undefined || !Number.isFinite(rawLimit)) {
    return DEFAULT_AUDIT_LIMIT;
  }
  const intLimit = Math.trunc(rawLimit);
  if (intLimit < 1) return 1;
  if (intLimit > MAX_AUDIT_LIMIT) return MAX_AUDIT_LIMIT;
  return intLimit;
}

function readDetailString(
  detail: Prisma.JsonValue | null,
  key: string,
): string | null {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return null;
  }
  const value = (detail as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * E3-F4-T3 (AC-013-05, AC-013-08, BR-013-03/06):
 * Trả danh sách vết kiểm toán chỉ đọc (append-only) cho quản trị viên.
 */
export async function listAdminAuditLogs(
  actor: AdminActor | null | undefined,
  query: ListAdminAuditLogsQuery = {},
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<AdminAuditLogView[]> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const entity = query.entity?.trim() ? query.entity.trim() : undefined;
  const limit = normalizeLimit(query.limit);
  const actions =
    query.scope === "moderation" ? MODERATION_AUDIT_ACTIONS : undefined;

  const records = await adminAuditRepository.listAuditLogs(
    { ...query, actions, entity, limit },
    db,
  );

  return records.map((record) => ({
    id: record.id,
    action: record.action,
    entity: record.entity,
    entityId: record.entityId,
    actorId: record.actorId,
    actorName: record.actor?.fullName ?? null,
    actorEmail: record.actor?.email ?? null,
    actorRole: record.actor?.role ?? null,
    reason: readDetailString(record.detail, "reason"),
    previousStatus: readDetailString(record.detail, "previousStatus"),
    nextStatus: readDetailString(record.detail, "nextStatus"),
    createdAt: record.createdAt.toISOString(),
  }));
}
