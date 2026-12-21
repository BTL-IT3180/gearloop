import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { prisma } from "../src/server/db/client";
import { adminAuditRepository } from "../src/server/repositories/admin-audit.repository";

const LIMIT = 3;
const CUTOFF = new Date("2026-12-19T12:30:00.000Z");
const TEST_ENTITY = `TestExport-${randomUUID()}`;
const ROWS = [
  { action: "r1", createdAt: "2026-12-19T12:00:00.000Z" },
  { action: "r2", createdAt: "2026-12-19T12:00:00.000Z" },
  { action: "r3", createdAt: "2026-12-19T12:00:00.000Z" },
  { action: "r4", createdAt: "2026-12-19T11:00:00.000Z" },
  { action: "r5", createdAt: "2026-12-19T11:00:00.000Z" },
  { action: "r6", createdAt: "2026-12-18T10:00:00.000Z" },
  { action: "rfuture", createdAt: "2026-12-20T10:00:00.000Z" },
];

const baseWhere: Prisma.AuditLogWhereInput = {
  entity: TEST_ENTITY,
  createdAt: { lte: CUTOFF },
};

describe("adminAuditRepository.listAuditLogsBatch (keyset pagination)", () => {
  beforeAll(async () => {
    for (const row of ROWS) {
      await prisma.auditLog.create({
        data: {
          action: row.action,
          entity: TEST_ENTITY,
          entityId: "test-export",
          createdAt: row.createdAt,
        },
      });
    }
  });

  it("không bỏ sót, không trùng ở ranh giới cùng createdAt, và không đọc bản ghi sau cutoff", async () => {
    const batches: unknown[][] = [];
    let cursor: { createdAt: Date; id: number } | undefined;

    for (let i = 0; i < 10; i++) {
      const batch = await adminAuditRepository.listAuditLogsBatch(
        { where: baseWhere, cursor, limit: LIMIT },
        prisma,
      );
      if (batch.length === 0) break;
      batches.push(batch);
      const last = batch[batch.length - 1];
      cursor = { createdAt: last.createdAt, id: last.id };
    }

    const flat = batches.flat();
    const ids = flat.map((record) => (record as { id: number }).id);
    expect([...new Set(ids)].length).toBe(ids.length);
    expect(flat.length).toBe(6);
    expect(flat.some((record) => (record as { action: string }).action === "rfuture")).toBe(false);

    const ordered = flat.map((record) => {
      const r = record as { createdAt: Date; id: number };
      return [r.createdAt.getTime(), -r.id] as [number, number];
    });
    for (let i = 1; i < ordered.length; i++) {
      const [prevT, prevNegId] = ordered[i - 1];
      const [currT, currNegId] = ordered[i];
      expect(prevT > currT || (prevT === currT && prevNegId <= currNegId)).toBe(true);
    }

    expect(batches[0].length).toBe(LIMIT);
    for (const batch of batches) {
      const times = (batch as unknown[]).map((r) => (r as { createdAt: Date }).createdAt.getTime());
      expect(times.every((t) => t <= CUTOFF.getTime())).toBe(true);
    }
  });

  it("đầu tiên là bản ghi mới nhất nhất (createdAt DESC, id DESC)", async () => {
    const batch = await adminAuditRepository.listAuditLogsBatch(
      { where: baseWhere, limit: LIMIT },
      prisma,
    );
    expect(batch.length).toBe(LIMIT);
    expect((batch[0] as { action: string }).action).toBe("r3");
    expect((batch[1] as { action: string }).action).toBe("r2");
    expect((batch[2] as { action: string }).action).toBe("r1");
  });
});
