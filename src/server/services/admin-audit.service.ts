import type { Prisma, PrismaClient, Role } from "@prisma/client";
import { prisma } from "../db/client";
import { adminAuditRepository } from "../repositories/admin-audit.repository";
import { assertActiveAdmin, type AdminActor } from "./admin-user.service";
import { AppError } from "../errors";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const MODERATION_AUDIT_ACTIONS = [
  "user.lock",
  "user.unlock",
  "item.suspend",
  "item.restore",
  "claim.start_review",
  "claim.resolve",
] as const;

export type AdminAuditScope = "all" | "moderation";

export type ListAdminAuditLogsQuery = {
  scope?: AdminAuditScope;
  entity?: string;
  limit?: number;
  fromDate?: string;
  toDate?: string;
  action?: string;
  cursor?: { createdAt: Date; id: number };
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

export type ListAdminAuditLogsResult = {
  logs: AdminAuditLogView[];
  hasMore: boolean;
  nextCursor: { createdAt: string; id: number } | null;
};

const DEFAULT_AUDIT_LIMIT = 50;
const MAX_AUDIT_LIMIT = 200;
const MAX_WINDOW_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function normalizeLimit(rawLimit: number | undefined): number {
  if (rawLimit === undefined || !Number.isFinite(rawLimit)) {
    return DEFAULT_AUDIT_LIMIT;
  }
  const intLimit = Math.trunc(rawLimit);
  if (intLimit < 1) return 1;
  if (intLimit > MAX_AUDIT_LIMIT) return MAX_AUDIT_LIMIT;
  return intLimit;
}

function startOfDayUtc(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function endOfDayUtc(value: string): Date {
  return new Date(`${value}T23:59:59.999Z`);
}

function isValidCalendarDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function parseCalendarDate(value: string, label: string): Date {
  if (!isValidCalendarDate(value)) {
    throw new AppError("ERR-USR-005", [label], 400);
  }
  return startOfDayUtc(value);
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
 * Trả danh sách vết kiểm toán chỉ đọc (append-only) cho quản trị viên,
 * có phân trang theo con trỏ (createdAt, id) và lọc theo khoảng ngày /
 * hành động. Giữ dữ liệu ghi log không đổi.
 */
export async function listAdminAuditLogs(
  actor: AdminActor | null | undefined,
  query: ListAdminAuditLogsQuery = {},
  options?: { db?: PrismaClient; tx?: Prisma.TransactionClient },
): Promise<ListAdminAuditLogsResult> {
  const db: DbClient = options?.tx ?? options?.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const entity = query.entity?.trim() ? query.entity.trim() : undefined;
  const limit = normalizeLimit(query.limit);
  const fetchLimit = limit + 1;
  const actions =
    query.scope === "moderation" ? MODERATION_AUDIT_ACTIONS : undefined;

  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (query.fromDate !== undefined) {
    fromDate = parseCalendarDate(query.fromDate, "Từ ngày");
  }
  if (query.toDate !== undefined) {
    parseCalendarDate(query.toDate, "Đến ngày");
    toDate = endOfDayUtc(query.toDate);
  }

  if (fromDate && toDate && toDate < fromDate) {
    throw new AppError("ERR-USR-003");
  }

  if (fromDate && toDate) {
    const windowDays = (toDate.getTime() - fromDate.getTime()) / MS_PER_DAY;
    if (!Number.isFinite(windowDays) || windowDays > MAX_WINDOW_DAYS) {
      throw new AppError("ERR-USR-005", ["Từ ngày", "Đến ngày"], 400);
    }
  }

  const records = await adminAuditRepository.listAuditLogs(
    {
      actions,
      entity,
      fromDate,
      toDate,
      action: query.action?.trim() || undefined,
      limit: fetchLimit,
      cursor: query.cursor,
    },
    db,
  );

  const hasMore = records.length > limit;
  const page = hasMore ? records.slice(0, limit) : records;

  let nextCursor: { createdAt: string; id: number } | null = null;
  if (hasMore && page.length > 0) {
    const last = page[page.length - 1];
    nextCursor = { createdAt: last.createdAt.toISOString(), id: last.id };
  }

  return {
    logs: page.map((record) => ({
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
    })),
    hasMore,
    nextCursor,
  };
}
