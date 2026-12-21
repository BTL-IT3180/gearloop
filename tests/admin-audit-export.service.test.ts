import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../src/server/errors";
import type { AdminActor } from "../src/server/services/admin-user.service";
import { exportAdminAuditLogs } from "../src/server/services/admin-audit-export.service";
import { buildCsvRow, buildCsvHeader, escapeCsvCell, isFormulaTrigger } from "../src/server/utils/csv";

const authMocks = vi.hoisted(() => ({
  assertActiveAdmin: vi.fn(),
}));

const repoMocks = vi.hoisted(() => ({
  listAuditLogsBatch: vi.fn(),
}));

vi.mock("../src/server/services/admin-user.service", () => ({
  assertActiveAdmin: authMocks.assertActiveAdmin,
}));

vi.mock("../src/server/repositories/admin-audit.repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/server/repositories/admin-audit.repository")>(),
  adminAuditRepository: {
    listAuditLogsBatch: repoMocks.listAuditLogsBatch,
  },
}));

const actor: AdminActor = { id: 1, role: "ADMIN" };

let nextId = 100;
function makeRecord(createdAt: string, overrides: { actorId?: number | null; entityId?: string | null; reason?: string | null } = {}) {
  return {
    id: nextId++,
    actorId: overrides.actorId ?? null,
    action: "booking.approve",
    entity: "Booking",
    entityId: overrides.entityId ?? String(nextId),
    detail: overrides.reason === undefined ? { reason: "ok" } : { reason: overrides.reason },
    createdAt: new Date(createdAt),
  };
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<string> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

function rowText(record: { id: number; createdAt: Date; actorId: number | null; action: string; entity: string; entityId: string | null; reason: string }): string {
  return buildCsvRow([
    String(record.id),
    record.createdAt.toISOString(),
    record.action,
    record.entity,
    record.entityId ?? "",
    record.actorId != null ? String(record.actorId) : "SYSTEM",
    record.reason,
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  nextId = 100;
  authMocks.assertActiveAdmin.mockResolvedValue(actor);
});

describe("exportAdminAuditLogs", () => {
  it("từ chối quyền trước khi tạo stream", async () => {
    authMocks.assertActiveAdmin.mockRejectedValue(new AppError("ERR-USR-008"));

    await expect(exportAdminAuditLogs({ id: 2, role: "OWNER" } as AdminActor, {})).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    expect(repoMocks.listAuditLogsBatch).not.toHaveBeenCalled();
  });

  it("từ chối tài khoản bị khóa", async () => {
    authMocks.assertActiveAdmin.mockRejectedValue(new AppError("ERR-USR-011"));

    await expect(exportAdminAuditLogs(actor, {})).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
  });

  it("chưa đăng nhập → ERR-SYS-003 (401)", async () => {
    authMocks.assertActiveAdmin.mockRejectedValue(new AppError("ERR-SYS-003"));

    await expect(exportAdminAuditLogs(null as unknown as AdminActor, {})).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });
  });

  it("không có kết quả → chỉ xuất dòng tiêu đề", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValue([]);

    const { stream } = await exportAdminAuditLogs(actor, {}, { now: new Date("2026-12-19T12:00:00.000Z") });
    const text = await collect(stream);

    expect(text).toBe(buildCsvHeader());
    expect(repoMocks.listAuditLogsBatch).toHaveBeenCalledTimes(1);
  });

  it("đọc nhiều đợt, con trỏ từ dòng cuối đợt trước, kích thước có thể cấu hình", async () => {
    const first = [makeRecord("2026-12-19T12:00:00.000Z"), makeRecord("2026-12-19T12:00:00.000Z")];
    const second = [makeRecord("2026-12-19T11:00:00.000Z")];
    repoMocks.listAuditLogsBatch.mockResolvedValueOnce(first).mockResolvedValueOnce(second);

    const now = new Date("2026-12-19T12:30:00.000Z");
    const { stream } = await exportAdminAuditLogs(actor, {}, { now, batchSize: 2 });
    const text = await collect(stream);

    expect(repoMocks.listAuditLogsBatch).toHaveBeenCalledTimes(3);
    const [firstCall, secondCall] = repoMocks.listAuditLogsBatch.mock.calls;
    expect(firstCall[0].limit).toBe(2);
    expect(firstCall[0].cursor).toBeUndefined();
    expect(secondCall[0].cursor).toEqual({ createdAt: first[1].createdAt, id: first[1].id });
    expect(text.split("\r\n").filter(Boolean)).toEqual([
      buildCsvHeader().replace(/\r\n$/, ""),
      ...first.map((r) => rowText({ ...r, reason: "ok" }).replace(/\r\n$/, "")),
      ...second.map((r) => rowText({ ...r, reason: "ok" }).replace(/\r\n$/, "")),
    ]);
  });

  it("cố định mốc cutoff: chỉ đọc createdAt <= cutoff", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValue([]);

    const now = new Date("2026-12-19T12:30:00.000Z");
    const { stream } = await exportAdminAuditLogs(actor, {}, { now });
    await collect(stream);
    const where = repoMocks.listAuditLogsBatch.mock.calls[0][0].where;
    expect(where.AND).toContainEqual({ createdAt: { lte: now } });
  });

  it("giữ bộ lọc ở mọi đợt", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValue([]);

    const { stream } = await exportAdminAuditLogs(
      actor,
      { action: "claim.resolve", entityType: "DamageClaim", actorId: 3 },
      { now: new Date("2026-12-19T12:00:00.000Z") },
    );
    await collect(stream);
    const where = repoMocks.listAuditLogsBatch.mock.calls[0][0].where;
    expect(where.AND[0].AND).toEqual(expect.arrayContaining([
      { action: "claim.resolve" }, { entity: "DamageClaim" }, { actorId: 3 },
    ]));
  });

  it("ngừng đọc ngay khi client ngắt kết nối", async () => {
    const rows = [makeRecord("2026-12-19T12:00:00.000Z", { actorId: null })];
    repoMocks.listAuditLogsBatch.mockResolvedValueOnce([rows[0]]).mockResolvedValue([]);

    let aborted = false;
    const signal = { get aborted() { return aborted; }, addEventListener() { } } as unknown as AbortSignal;

    const { stream } = await exportAdminAuditLogs(actor, {}, { signal });
    const reader = stream.getReader();

    const first = await reader.read(); // tiêu đề (đã enqueue trong start)
    expect(first.done).toBe(false);

    aborted = true; // client ngắt kết nối trước đợt tiếp theo

    const second = await reader.read(); // dòng dữ liệu duy nhất còn trong hàng đợi
    expect(second.done).toBe(false);

    const third = await reader.read(); // pull kế tiếp → đã abort → đóng
    expect(third.done).toBe(true);

    expect(repoMocks.listAuditLogsBatch).toHaveBeenCalledTimes(1);
  });

  it("actorId null xuất là SYSTEM", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValueOnce([
      { id: 1, actorId: null, action: "ledger.auto_release", entity: "Booking", entityId: null, detail: null, createdAt: new Date("2026-12-19T12:00:00.000Z") },
    ]).mockResolvedValue([]);

    const { stream } = await exportAdminAuditLogs(actor, {});
    const text = await collect(stream);

    expect(text).toBe(buildCsvHeader() + "1,2026-12-19T12:00:00.000Z,ledger.auto_release,Booking,,SYSTEM,\r\n");
  });

  it("không xuất detail thô và PII", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValueOnce([
      { id: 1, actorId: 2, action: "user.lock", entity: "User", entityId: "2", detail: { reason: "vi phạm", email: "secret@x.com", passwordHash: "hash", token: "t" }, createdAt: new Date("2026-12-19T12:00:00.000Z") },
    ]).mockResolvedValue([]);

    const { stream } = await exportAdminAuditLogs(actor, {});
    const text = await collect(stream);

    expect(text).toBe(buildCsvHeader() + "1,2026-12-19T12:00:00.000Z,user.lock,User,2,2,vi phạm\r\n");
    expect(text).not.toContain("secret@x.com");
    expect(text).not.toContain("hash");
    expect(text).not.toContain("token");
    expect(text).not.toMatch(/{/);
  });

  it("loại bỏ xuống dòng trong reason", async () => {
    repoMocks.listAuditLogsBatch.mockResolvedValueOnce([
      { id: 1, actorId: null, action: "x", entity: "Y", entityId: "1", detail: { reason: "dòng 1\r\ndòng 2" }, createdAt: new Date("2026-12-19T12:00:00.000Z") },
    ]).mockResolvedValue([]);

    const { stream } = await exportAdminAuditLogs(actor, {});
    const text = await collect(stream);

    expect(text).toBe(buildCsvHeader() + "1,2026-12-19T12:00:00.000Z,x,Y,1,SYSTEM,dòng 1dòng 2\r\n");
  });
});

describe("CSV an toàn", () => {
  it.each([
    ["=1+1", "'=1+1"],
    ["  =SUM(A1:A2)", "'  =SUM(A1:A2)"],
    ["+cmd", "'+cmd"],
    ["-1", "'-1"],
    ["@HYPERLINK(\"x\")", "\"'@HYPERLINK(\"\"x\"\")\""],
    ["an toàn", "an toàn"],
  ])("chống công thức", (value, expected) => {
    const formulaValues = new Set([
      "=1+1",
      "  =SUM(A1:A2)",
      "+cmd",
      "-1",
      "@HYPERLINK(\"x\")",
    ]);
    expect(formulaValues.has(value)).toBe(isFormulaTrigger(value));
    expect(escapeCsvCell(value)).toBe(expected);
  });

  it("escape RFC 4180: dấu phẩy, nháy kép, xuống dòng", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("x\ny")).toBe('"x\ny"');
  });

  it("tiêu đề 7 cột", () => {
    expect(buildCsvHeader()).toBe("id,created_at,action,entity_type,entity_id,actor_id,reason\r\n");
  });
});
