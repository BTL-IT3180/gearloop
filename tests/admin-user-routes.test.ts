import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { AppError } from "../src/server/errors";
import type { AdminUserView } from "../src/server/services/admin-user.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listAdminUsers: vi.fn(),
  lockUserAccount: vi.fn(),
  unlockUserAccount: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/admin-user.service", () => ({
  listAdminUsers: mocks.listAdminUsers,
  lockUserAccount: mocks.lockUserAccount,
  unlockUserAccount: mocks.unlockUserAccount,
}));

import { POST as lockPOST } from "../src/app/api/admin/users/[id]/lock/route";
import { POST as unlockPOST } from "../src/app/api/admin/users/[id]/unlock/route";
import { GET as listGET } from "../src/app/api/admin/users/route";

const listContext = () => ({ params: Promise.resolve({}) });
const userContext = (id = "6") => ({ params: Promise.resolve({ id }) });

const sampleUser: AdminUserView = {
  id: 6,
  email: "huy@gearloop.local",
  fullName: "Lê Văn Huy",
  role: "RENTER",
  isActive: false,
  status: "LOCKED",
  createdAt: "2026-11-01T00:00:00.000Z",
  activeBookings: [],
  lastModeration: {
    action: "user.lock",
    reason: "Vi phạm điều khoản thuê thiết bị nhiều lần",
    actorId: 1,
    actorName: "Quản trị viên",
    createdAt: "2026-12-14T10:00:00.000Z",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("/api/admin/users routes", () => {
  it("GET returns { data } for admin and forwards AppError status/code", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.listAdminUsers.mockResolvedValue([sampleUser]);

    const okRes = await listGET(
      new Request("http://localhost/api/admin/users"),
      listContext(),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: [sampleUser] });

    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.listAdminUsers.mockRejectedValue(new AppError("ERR-USR-008"));

    const forbiddenRes = await listGET(
      new Request("http://localhost/api/admin/users"),
      listContext(),
    );
    expect(forbiddenRes.status).toBe(403);
    expect(await forbiddenRes.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("POST /lock rejects malformed JSON with 400 ERR-USR-023 without calling service", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });

    const res = await lockPOST(
      new Request("http://localhost/api/admin/users/6/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      }),
      userContext("6"),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-023"),
      code: "ERR-USR-023",
    });
    expect(mocks.lockUserAccount).not.toHaveBeenCalled();
  });

  it("POST /lock returns { data } on success and propagates ERR-USR-024 (409)", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.lockUserAccount.mockResolvedValue(sampleUser);

    const payload = { reason: "Vi phạm quy định trả thiết bị đúng hạn" };
    const okRes = await lockPOST(
      new Request("http://localhost/api/admin/users/6/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      userContext("6"),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: sampleUser });
    expect(mocks.lockUserAccount).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" },
      "6",
      payload,
    );

    mocks.lockUserAccount.mockRejectedValue(new AppError("ERR-USR-024"));
    const blockedRes = await lockPOST(
      new Request("http://localhost/api/admin/users/6/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      userContext("6"),
    );
    expect(blockedRes.status).toBe(409);
    expect(await blockedRes.json()).toEqual({
      error: errorMessage("ERR-USR-024"),
      code: "ERR-USR-024",
    });
  });

  it("POST /unlock rejects malformed JSON with ERR-USR-023 and returns { data } on success", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });

    const badRes = await unlockPOST(
      new Request("http://localhost/api/admin/users/6/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
      userContext("6"),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({
      error: errorMessage("ERR-USR-023"),
      code: "ERR-USR-023",
    });
    expect(mocks.unlockUserAccount).not.toHaveBeenCalled();

    const unlockedUser: AdminUserView = {
      ...sampleUser,
      isActive: true,
      status: "ACTIVE",
      lastModeration: {
        action: "user.unlock",
        reason: "Đã xác minh khắc phục vi phạm",
        actorId: 1,
        actorName: "Quản trị viên",
        createdAt: "2026-12-14T11:00:00.000Z",
      },
    };
    mocks.unlockUserAccount.mockResolvedValue(unlockedUser);

    const payload = { reason: "Đã xác minh khắc phục vi phạm" };
    const okRes = await unlockPOST(
      new Request("http://localhost/api/admin/users/6/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      userContext("6"),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ data: unlockedUser });
    expect(mocks.unlockUserAccount).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" },
      "6",
      payload,
    );
  });
});
