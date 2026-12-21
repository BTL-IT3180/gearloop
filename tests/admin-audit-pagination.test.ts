import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { listAdminAuditLogs } from "../src/server/services/admin-audit.service";
import { exportAdminAuditLogs } from "../src/server/services/admin-audit-export.service";
import { parseAuditLogCursor, parseExportAuditLogQuery } from "../src/lib/validation/admin-audit";
import { withDepositBooking } from "./helpers/deposit-booking";

describe("audit filters and pagination (#443)", () => {
  it("rejects invalid dates, inverted ranges and incomplete cursors", () => {
    for (const query of ["from=2026-02-30", "from=2026-12-02&to=2026-12-01", "scope=invalid"]) {
      expect(() => parseExportAuditLogQuery(new URLSearchParams(query))).toThrow();
    }
    for (const query of ["beforeId=1", "beforeDate=invalid&beforeId=1", "beforeDate=2026-12-01T00:00:00.000Z&beforeId=0"]) {
      expect(() => parseAuditLogCursor(new URLSearchParams(query))).toThrow();
    }
  });

  it("finds older than 100 rows, keeps equal-time rows once, and matches CSV", async () => {
    await withDepositBooking(async (tx) => {
      const actor = await tx.user.findUniqueOrThrow({ where: { email: "admin@gearloop.local" } });
      const entity = `Audit443-${randomUUID()}`;
      await tx.auditLog.createMany({ data: Array.from({ length: 105 }, (_, i) => ({
        actorId: actor.id, action: "user.lock", entity, entityId: String(i),
        detail: { reason: "VI PHẠM kiểm thử" }, createdAt: new Date("2026-12-18T12:00:00.000Z"),
      })) });
      await tx.auditLog.createMany({ data: [
        { action: "user.lock", entity, createdAt: new Date("2026-12-17T23:59:59.999Z") },
        { action: "user.unlock", entity, createdAt: new Date("2026-12-18T12:00:00.000Z") },
        { action: "user.lock", entity, createdAt: new Date("2026-12-19T00:00:00.000Z") },
      ] });
      const filters = parseExportAuditLogQuery(new URLSearchParams({
        from: "2026-12-18", to: "2026-12-18", action: "user.lock",
        entityType: entity, scope: "moderation", q: "vi phạm",
      }));
      const first = await listAdminAuditLogs(actor, { ...filters, limit: 101 }, { tx });
      expect(first).toHaveLength(101);
      const page = first.slice(0, 100);
      const last = page[99];
      const second = await listAdminAuditLogs(actor, {
        ...filters, limit: 101, cursor: { id: last.id, createdAt: new Date(last.createdAt) },
      }, { tx });
      expect(second).toHaveLength(5);
      const ids = [...page, ...second].map((row) => row.id);
      expect(new Set(ids).size).toBe(105);
      const { stream } = await exportAdminAuditLogs(actor, filters, { db: tx, batchSize: 37 });
      const csv = await new Response(stream).text();
      const csvIds = csv.trim().split("\r\n").slice(1).map((row) => Number(row.split(",")[0]));
      expect(csvIds).toEqual(ids);
      const byLabel = await listAdminAuditLogs(actor, { entityType: entity, q: "Khóa tài khoản", limit: 200 }, { tx });
      expect(byLabel.length).toBeGreaterThan(100);
    });
  });

  it("keeps active-admin authorization for filtered and paginated reads", async () => {
    await withDepositBooking(async (tx, { ownerId, renterId }) => {
      for (const actor of [null, { id: ownerId, role: "OWNER" as const }, { id: renterId, role: "RENTER" as const }]) {
        await expect(listAdminAuditLogs(actor, { action: "user.lock", limit: 101 }, { tx })).rejects.toMatchObject({ status: actor ? 403 : 401 });
      }
      const locked = await tx.user.create({ data: {
        email: `audit443-${randomUUID()}@test.local`, passwordHash: "unused", fullName: "Locked test admin", role: "ADMIN", isActive: false,
      } });
      await expect(listAdminAuditLogs(locked, { limit: 101 }, { tx })).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
    });
  });
});
