import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { parseAdminItemId } from "../src/lib/validation/admin-item";
import { AppError } from "../src/server/errors";
import type { AdminAuditLogView } from "../src/server/services/admin-audit.service";
import type { AdminItemView } from "../src/server/services/admin-item.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listAdminItems: vi.fn(),
  suspendItemListing: vi.fn(),
  restoreItemListing: vi.fn(),
  listAdminAuditLogs: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/admin-item.service", () => ({
  listAdminItems: mocks.listAdminItems,
  suspendItemListing: mocks.suspendItemListing,
  restoreItemListing: mocks.restoreItemListing,
}));

vi.mock("@/server/services/admin-audit.service", () => ({
  listAdminAuditLogs: mocks.listAdminAuditLogs,
}));

import { GET as auditLogsGET } from "../src/app/api/admin/audit-logs/route";
import { POST as restorePOST } from "../src/app/api/admin/items/[id]/restore/route";
import { POST as suspendPOST } from "../src/app/api/admin/items/[id]/suspend/route";
import { GET as itemsGET } from "../src/app/api/admin/items/route";

const emptyContext = () => ({ params: Promise.resolve({}) });
const itemContext = (id = "1") => ({ params: Promise.resolve({ id }) });

const sampleItem: AdminItemView = {
  id: 1,
  title: "Sony A7 III",
  status: "SUSPENDED",
  replacementValueVnd: 35_000_000,
  createdAt: "2026-11-01T00:00:00.000Z",
  category: { id: 1, name: "Máy ảnh & Quay phim" },
  owner: {
    id: 2,
    fullName: "Mai — máy ảnh",
    email: "mai@gearloop.local",
    isActive: true,
  },
  activeBookings: [],
  lastModeration: {
    action: "item.suspend",
    reason: "Tin đăng chứa mô tả sai lệch thông số",
    actorId: 1,
    actorName: "Quản trị viên",
    createdAt: "2026-12-14T12:00:00.000Z",
  },
};

const sampleAudit: AdminAuditLogView = {
  id: 99,
  action: "item.suspend",
  entity: "Item",
  entityId: "1",
  actorId: 1,
  actorName: "Quản trị viên",
  actorEmail: "admin@gearloop.local",
  actorRole: "ADMIN",
  reason: "Tin đăng chứa mô tả sai lệch thông số",
  previousStatus: "ACTIVE",
  nextStatus: "SUSPENDED",
  createdAt: "2026-12-14T12:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("admin item id validation", () => {
  it("parses valid positive integer item ids and rejects invalid values", () => {
    expect(parseAdminItemId(1)).toBe(1);
    expect(parseAdminItemId(" 25 ")).toBe(25);

    for (const badId of ["0", "-3", "abc", "2147483648", 0, 1.2, null]) {
      expect(() => parseAdminItemId(badId)).toThrow(
        expect.objectContaining({ code: "ERR-USR-005", status: 400 }),
      );
    }
  });
});

describe("/api/admin/items and /api/admin/audit-logs routes", () => {
  it("GET /api/admin/items returns { data } for admin and forwards RBAC error", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.listAdminItems.mockResolvedValue([sampleItem]);

    const okRes = await itemsGET(
      new Request("http://localhost/api/admin/items"),
      emptyContext(),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: [sampleItem] });

    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.listAdminItems.mockRejectedValue(new AppError("ERR-USR-008"));

    const forbiddenRes = await itemsGET(
      new Request("http://localhost/api/admin/items"),
      emptyContext(),
    );
    expect(forbiddenRes.status).toBe(403);
    expect(await forbiddenRes.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("POST /suspend rejects malformed JSON with ERR-USR-023 and forwards ERR-USR-020", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });

    const badRes = await suspendPOST(
      new Request("http://localhost/api/admin/items/1/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
      itemContext("1"),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({
      error: errorMessage("ERR-USR-023"),
      code: "ERR-USR-023",
    });
    expect(mocks.suspendItemListing).not.toHaveBeenCalled();

    mocks.suspendItemListing.mockRejectedValue(new AppError("ERR-USR-020"));
    const payload = { reason: "Vi phạm chính sách niêm yết thiết bị" };
    const blockedRes = await suspendPOST(
      new Request("http://localhost/api/admin/items/1/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      itemContext("1"),
    );
    expect(blockedRes.status).toBe(409);
    expect(await blockedRes.json()).toEqual({
      error: errorMessage("ERR-USR-020"),
      code: "ERR-USR-020",
    });

    mocks.suspendItemListing.mockResolvedValue(sampleItem);
    const okRes = await suspendPOST(
      new Request("http://localhost/api/admin/items/1/suspend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      itemContext("1"),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: sampleItem });
  });

  it("POST /restore rejects malformed JSON and returns { data } on success", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });

    const badRes = await restorePOST(
      new Request("http://localhost/api/admin/items/1/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
      itemContext("1"),
    );
    expect(badRes.status).toBe(400);
    expect(mocks.restoreItemListing).not.toHaveBeenCalled();

    const restoredItem: AdminItemView = { ...sampleItem, status: "ACTIVE" };
    mocks.restoreItemListing.mockResolvedValue(restoredItem);

    const payload = { reason: "Chủ thiết bị đã cập nhật đúng mô tả" };
    const okRes = await restorePOST(
      new Request("http://localhost/api/admin/items/1/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      itemContext("1"),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: restoredItem });
    expect(mocks.restoreItemListing).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" },
      "1",
      payload,
    );
  });

  it("GET /api/admin/audit-logs forwards query params and returns { data }", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.listAdminAuditLogs.mockResolvedValue([sampleAudit]);

    const res = await auditLogsGET(
      new Request(
        "http://localhost/api/admin/audit-logs?scope=moderation&entity=Item&limit=25",
      ),
      emptyContext(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [sampleAudit] });
    expect(mocks.listAdminAuditLogs).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" },
      { scope: "moderation", entity: "Item", limit: 25 },
    );
  });

  it("forwards shared date/action filters and a validated page cursor", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.listAdminAuditLogs.mockResolvedValue([sampleAudit]);
    const res = await auditLogsGET(new Request(
      "http://localhost/api/admin/audit-logs?from=2026-12-14&to=2026-12-14&action=item.suspend&entityType=Item&q=vi%20phạm&limit=101&beforeDate=2026-12-14T12:00:00.000Z&beforeId=99",
    ), emptyContext());
    expect(res.status).toBe(200);
    expect(mocks.listAdminAuditLogs).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" }, expect.objectContaining({
        fromDate: new Date("2026-12-14T00:00:00.000Z"),
        toDate: new Date("2026-12-14T23:59:59.999Z"), action: "item.suspend",
        entityType: "Item", q: "vi phạm", limit: 101,
        cursor: { createdAt: new Date("2026-12-14T12:00:00.000Z"), id: 99 },
      }),
    );
  });

  it("rejects malformed filters before reading audit records", async () => {
    for (const query of ["from=invalid", "from=2026-12-02&to=2026-12-01", "beforeId=99"]) {
      const res = await auditLogsGET(new Request(`http://localhost/api/admin/audit-logs?${query}`), emptyContext());
      expect(res.status).toBe(400);
    }
    expect(mocks.listAdminAuditLogs).not.toHaveBeenCalled();
  });
});
