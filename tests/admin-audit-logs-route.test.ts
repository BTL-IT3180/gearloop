import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../src/server/errors";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listAdminAuditLogs: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/admin-audit.service", () => ({
  listAdminAuditLogs: mocks.listAdminAuditLogs,
}));

import { GET } from "../src/app/api/admin/audit-logs/route";

const okUser = { id: 1, email: "admin@gearloop.local", name: "Admin", role: "ADMIN" as const };

const paginatedResult = {
  logs: [],
  hasMore: false,
  nextCursor: null,
};

const emptyContext = () => ({ params: Promise.resolve({}) });

async function request(queryString = "") {
  return GET(new Request(`http://localhost/api/admin/audit-logs?${queryString}`), emptyContext());
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listAdminAuditLogs.mockResolvedValue(paginatedResult);
});

describe("GET /api/admin/audit-logs", () => {
  it("chưa đăng nhập → 401 ERR-SYS-003", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.listAdminAuditLogs.mockImplementation((actor: unknown) => {
      if (!actor) throw new AppError("ERR-SYS-003");
      return Promise.resolve(paginatedResult);
    });

    const res = await request();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: expect.any(String), code: "ERR-SYS-003" });
  });

  it("hợp lệ → chuyển bộ lọc và con trỏ phân trang xuống service", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);
    const cursor = { createdAt: "2026-12-10T10:00:00.000Z", id: 5 };

    const res = await request(
      "scope=moderation&entity=Booking&limit=20&from=2026-12-01&to=2026-12-02&action=booking.approve&cursor=" +
        encodeURIComponent(JSON.stringify(cursor)),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: paginatedResult });

    expect(mocks.listAdminAuditLogs).toHaveBeenCalledTimes(1);
    const [actor, query] = mocks.listAdminAuditLogs.mock.calls[0];
    expect(actor).toEqual(okUser);
    expect(query.scope).toBe("moderation");
    expect(query.entity).toBe("Booking");
    expect(query.limit).toBe(20);
    expect(query.fromDate).toBe("2026-12-01");
    expect(query.toDate).toBe("2026-12-02");
    expect(query.action).toBe("booking.approve");
    expect(query.cursor).toEqual({
      createdAt: new Date("2026-12-10T10:00:00.000Z"),
      id: 5,
    });
  });

  it("không có bộ lọc vẫn lấy được trang đầu", async () => {
    mocks.getCurrentUser.mockResolvedValue(okUser);

    const res = await request("");
    expect(res.status).toBe(200);
    const [, query] = mocks.listAdminAuditLogs.mock.calls[0];
    expect(query.fromDate).toBeUndefined();
    expect(query.toDate).toBeUndefined();
    expect(query.action).toBeUndefined();
    expect(query.cursor).toBeUndefined();
  });
});
