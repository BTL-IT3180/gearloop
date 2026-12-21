import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../src/server/errors";
import type { AdminActor } from "../src/server/services/admin-user.service";
import { listAdminAuditLogs } from "../src/server/services/admin-audit.service";

const authMocks = vi.hoisted(() => ({
  assertActiveAdmin: vi.fn(),
}));

const repoMocks = vi.hoisted(() => ({
  listAuditLogs: vi.fn(),
}));

vi.mock("../src/server/services/admin-user.service", () => ({
  assertActiveAdmin: authMocks.assertActiveAdmin,
}));

vi.mock("../src/server/repositories/admin-audit.repository", () => ({
  adminAuditRepository: {
    listAuditLogs: repoMocks.listAuditLogs,
  },
}));

const actor: AdminActor = { id: 1, role: "ADMIN" };

const page = (overrides: Record<string, unknown> = {}): Record<string, unknown>[] => [
  {
    id: 1,
    actorId: 1,
    action: "booking.approve",
    entity: "Booking",
    entityId: "10",
    detail: { reason: "ok" },
    createdAt: new Date("2026-12-10T10:00:00.000Z"),
    actor: { id: 1, fullName: "Admin", email: "a@x.local", role: "ADMIN" },
    ...overrides,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.assertActiveAdmin.mockResolvedValue(undefined);
});

describe("listAdminAuditLogs", () => {
  it("from > to → ERR-USR-003, không gọi repository", async () => {
    repoMocks.listAuditLogs.mockResolvedValue([]);

    await expect(
      listAdminAuditLogs(actor, { fromDate: "2026-12-02", toDate: "2026-12-01" }),
    ).rejects.toMatchObject(new AppError("ERR-USR-003"));
    expect(repoMocks.listAuditLogs).not.toHaveBeenCalled();
  });

  it("định dạng ngày sai → ERR-USR-005", async () => {
    repoMocks.listAuditLogs.mockResolvedValue([]);

    await expect(
      listAdminAuditLogs(actor, { fromDate: "2026-13-01" }),
    ).rejects.toMatchObject(new AppError("ERR-USR-005", ["Từ ngày"], 400));
    expect(repoMocks.listAuditLogs).not.toHaveBeenCalled();
  });

  it("khoảng ngày quá 90 ngày → ERR-USR-005", async () => {
    repoMocks.listAuditLogs.mockResolvedValue([]);

    await expect(
      listAdminAuditLogs(actor, { fromDate: "2026-01-01", toDate: "2026-12-31" }),
    ).rejects.toMatchObject(new AppError("ERR-USR-005", ["Từ ngày", "Đến ngày"], 400));
    expect(repoMocks.listAuditLogs).not.toHaveBeenCalled();
  });

  it("lọc theo ngày và hành động, trả về trang + con trỏ", async () => {
    repoMocks.listAuditLogs.mockResolvedValue(page());

    const res = await listAdminAuditLogs(actor, {
      fromDate: "2026-12-01",
      toDate: "2026-12-10",
      action: "booking.approve",
      limit: 50,
    });

    expect(repoMocks.listAuditLogs).toHaveBeenCalledTimes(1);
    const [params] = repoMocks.listAuditLogs.mock.calls[0];
    expect(params.fromDate).toEqual(new Date("2026-12-01T00:00:00.000Z"));
    expect(params.toDate).toEqual(new Date("2026-12-10T23:59:59.999Z"));
    expect(params.action).toBe("booking.approve");
    expect(params.limit).toBe(51);
    expect(res.logs.length).toBe(1);
    expect(res.hasMore).toBe(false);
    expect(res.nextCursor).toBeNull();
  });

  it("có nhiều hơn limit → hasMore và nextCursor", async () => {
    repoMocks.listAuditLogs.mockResolvedValue([...page(), ...page({ id: 2 })]);

    const res = await listAdminAuditLogs(actor, { limit: 1 });

    expect(res.logs.length).toBe(1);
    expect(res.hasMore).toBe(true);
    expect(res.nextCursor).toEqual({
      createdAt: "2026-12-10T10:00:00.000Z",
      id: 1,
    });
  });

  it("scope moderation → actions chỉ lấy thao tác quản trị", async () => {
    repoMocks.listAuditLogs.mockResolvedValue([]);

    await listAdminAuditLogs(actor, { scope: "moderation", limit: 10 });

    const [params] = repoMocks.listAuditLogs.mock.calls[0];
    expect(params.actions).toEqual([
      "user.lock",
      "user.unlock",
      "item.suspend",
      "item.restore",
      "claim.start_review",
      "claim.resolve",
    ]);
  });
});
