import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { AppError } from "../src/server/errors";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  exportAdminAuditLogs: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/admin-audit-export.service", () => ({
  exportAdminAuditLogs: mocks.exportAdminAuditLogs,
}));

import { GET } from "../src/app/api/admin/audit-logs/export/route";

const encoder = new TextEncoder();
const mockStream = new ReadableStream<Uint8Array>({
  start(c) {
    c.enqueue(encoder.encode("id,created_at\n"));
    c.close();
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.exportAdminAuditLogs.mockResolvedValue({
    stream: mockStream,
    filename: "audit-logs-20261219-135654.csv",
  });
});

const okUser = { id: 1, email: "admin@gearloop.local", name: "Admin", role: "ADMIN" as const };
const ownerUser = { id: 2, role: "OWNER" as const };

async function request(queryString = "") {
  return GET(new Request(`http://localhost/api/admin/audit-logs/export?${queryString}`));
}

describe("GET /api/admin/audit-logs/export", () => {
  it("chưa đăng nhập → 401 ERR-SYS-003, không đọc nhật ký", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.exportAdminAuditLogs.mockImplementation((actor: unknown) => {
      if (!actor) throw new AppError("ERR-SYS-003");
      return Promise.resolve({ stream: mockStream, filename: "audit-logs-20261219-135654.csv" });
    });

    const res = await request("from=2026-12-01&to=2026-12-02");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });
    expect(mocks.exportAdminAuditLogs).toHaveBeenCalledTimes(1);
  });

  it("OWNER → 403 ERR-USR-008", async () => {
    mocks.getCurrentUser.mockResolvedValue(ownerUser);
    mocks.exportAdminAuditLogs.mockRejectedValue(new AppError("ERR-USR-008"));

    const res = await request("from=2026-12-01&to=2026-12-02");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("tài khoản bị khóa → 403 ERR-USR-011", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);
    mocks.exportAdminAuditLogs.mockRejectedValue(new AppError("ERR-USR-011"));

    const res = await request("from=2026-12-01&to=2026-12-02");
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-011"),
      code: "ERR-USR-011",
    });
  });

  it("from > to → 400 ERR-USR-003 trước khi mở luồng", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("from=2026-12-02&to=2026-12-01");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-003"),
      code: "ERR-USR-003",
    });
    expect(mocks.exportAdminAuditLogs).not.toHaveBeenCalled();
    expect(res.headers.get("Content-Type")).not.toContain("text/csv");
  });

  it("định dạng ngày sai → 400 ERR-USR-005", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("from=2026-13-01&to=2026-12-02");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("ERR-USR-005");
    expect(typeof body.error).toBe("string");
  });

  it("khoảng ngày quá 90 ngày → 400 ERR-USR-005", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("from=2026-01-01&to=2026-12-31");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("ERR-USR-005");
    expect(typeof body.error).toBe("string");
  });

  it("actorId không phải số nguyên dương → 400 ERR-USR-005", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("from=2026-12-01&to=2026-12-02&actorId=abc");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("ERR-USR-005");
    expect(typeof body.error).toBe("string");
  });

  it("hợp lệ → 200, header CSV, body là stream và service nhận bộ lọc đã parse", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request(
      "from=2026-12-01&to=2026-12-02&action=booking.approve&entityType=Booking&actorId=5",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="audit-logs-20261219-135654.csv"',
    );
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toBe(mockStream);

    expect(mocks.exportAdminAuditLogs).toHaveBeenCalledTimes(1);
    const [actor, query, options] = mocks.exportAdminAuditLogs.mock.calls[0];
    expect(actor).toEqual(okUser);
    expect(query.fromDate).toEqual(new Date("2026-12-01T00:00:00.000Z"));
    expect(query.toDate).toEqual(new Date("2026-12-02T23:59:59.999Z"));
    expect(query.action).toBe("booking.approve");
    expect(query.entityType).toBe("Booking");
    expect(query.actorId).toBe(5);
    expect(options.signal).toBeDefined();
  });

  it("không có bộ lọc ngày vẫn xuất được", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("");
    expect(res.status).toBe(200);
    const [, query] = mocks.exportAdminAuditLogs.mock.calls[0];
    expect(query.fromDate).toBeUndefined();
    expect(query.toDate).toBeUndefined();
  });
});
