import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db/client";
import { adminAuditRepository } from "../repositories/admin-audit.repository";
import { assertActiveAdmin, type AdminActor } from "./admin-user.service";
import { buildCsvHeader, buildCsvRow } from "../utils/csv";
import type { ExportAuditLogQuery } from "../../lib/validation/admin-audit";

const DEFAULT_BATCH_SIZE = 500;

type DbClient = PrismaClient | Prisma.TransactionClient;
export type ExportAuditLogOptions = {
  db?: DbClient;
  now?: Date;
  batchSize?: number;
  signal?: AbortSignal;
};

export type ExportAuditLogResult = {
  stream: ReadableStream<Uint8Array>;
  filename: string;
};

function buildWhere(query: ExportAuditLogQuery, cutoff: Date): Prisma.AuditLogWhereInput {
  const createdAt: Prisma.DateTimeFilter = { lte: cutoff };
  if (query.fromDate) {
    createdAt.gte = query.fromDate;
  }
  if (query.toDate) {
    createdAt.lte = new Date(Math.min(query.toDate.getTime(), cutoff.getTime()));
  }
  const where: Prisma.AuditLogWhereInput = { createdAt };
  if (query.action) {
    where.action = query.action;
  }
  if (query.entityType) {
    where.entity = query.entityType;
  }
  if (query.entityId) {
    where.entityId = query.entityId;
  }
  if (query.actorId !== undefined) {
    where.actorId = query.actorId;
  }
  return where;
}

function formatAuditRow(record: {
  id: number;
  createdAt: Date;
  action: string;
  entity: string;
  entityId: string | null;
  actorId: number | null;
  detail: unknown;
}): string[] {
  let reason = "";
  const detail = record.detail as Record<string, unknown> | null | undefined;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const reasonValue = detail["reason"];
    if (typeof reasonValue === "string") {
      reason = reasonValue.replace(/[\r\n]+/g, "").trim();
    }
  }
  return [
    String(record.id),
    record.createdAt.toISOString(),
    record.action,
    record.entity,
    record.entityId ?? "",
    record.actorId != null ? String(record.actorId) : "SYSTEM",
    reason,
  ];
}

function formatFilenameStamp(date: Date): string {
  const iso = date.toISOString();
  return (
    iso.slice(0, 4) +
    iso.slice(5, 7) +
    iso.slice(8, 10) +
    "-" +
    iso.slice(11, 13) +
    iso.slice(14, 16) +
    iso.slice(17, 19)
  );
}

/**
 * E4-F12-T2 (#321): phát luồng tệp CSV nhật ký kiểm toán theo từng đợt
 * với mốc chốt cố định và phân trang khóa (createdAt, id), không bỏ sót
 * hay lặp bản ghi khi nhật ký tiếp tục phát sinh trong lúc xuất.
 */
export async function exportAdminAuditLogs(
  actor: AdminActor | null | undefined,
  query: ExportAuditLogQuery,
  options: ExportAuditLogOptions = {},
): Promise<ExportAuditLogResult> {
  const db: DbClient = options.db ?? prisma;
  await assertActiveAdmin(actor, db);

  const cutoff = options.now ?? new Date();
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const where = buildWhere(query, cutoff);

  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let cursor: { createdAt: Date; id: number } | undefined;
  let done = false;

  const release = () => {
    done = true;
    controller?.close();
  };
  options.signal?.addEventListener("abort", release, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      c.enqueue(encoder.encode(buildCsvHeader()));
    },
    pull: async (c) => {
      if (done || options.signal?.aborted) {
        c.close();
        return;
      }
      const batch = await adminAuditRepository.listAuditLogsBatch(
        { where, cursor, limit: batchSize },
        db,
      );
      if (done || options.signal?.aborted) {
        c.close();
        return;
      }
      if (batch.length === 0) {
        done = true;
        c.close();
        return;
      }
      for (const record of batch) {
        c.enqueue(encoder.encode(buildCsvRow(formatAuditRow(record))));
      }
      const last = batch[batch.length - 1];
      cursor = { createdAt: last.createdAt, id: last.id };
    },
    cancel: release,
  });

  return {
    stream,
    filename: `audit-logs-${formatFilenameStamp(cutoff)}.csv`,
  };
}
