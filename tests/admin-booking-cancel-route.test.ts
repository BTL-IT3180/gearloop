import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { AppError } from "../src/server/errors";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  emergencyCancelBookingByAdmin: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("../src/server/services/booking.service", () => ({
  emergencyCancelBookingByAdmin: mocks.emergencyCancelBookingByAdmin,
}));

import { POST } from "../src/app/api/admin/bookings/[id]/cancel/route";

const context = (id = "42") => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/admin/bookings/[id]/cancel", () => {
  it("trả 401 ERR-SYS-003 khi chưa đăng nhập", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.emergencyCancelBookingByAdmin.mockRejectedValue(
      new AppError("ERR-SYS-003"),
    );

    const res = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Thiết bị lỗi nguồn điện nguy hiểm" }),
      }),
      context(),
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });
  });

  it("trả 403 ERR-USR-008 khi không phải ADMIN", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.emergencyCancelBookingByAdmin.mockRejectedValue(
      new AppError("ERR-USR-008"),
    );

    const res = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Thiết bị lỗi nguồn điện nguy hiểm" }),
      }),
      context(),
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("trả 400 ERR-USR-023 khi JSON không hợp lệ hoặc thiếu lý do", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });

    const invalidJsonRes = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      }),
      context(),
    );
    expect(invalidJsonRes.status).toBe(400);
    expect(await invalidJsonRes.json()).toEqual({
      error: errorMessage("ERR-USR-023"),
      code: "ERR-USR-023",
    });
    expect(mocks.emergencyCancelBookingByAdmin).not.toHaveBeenCalled();

    mocks.emergencyCancelBookingByAdmin.mockRejectedValue(
      new AppError("ERR-USR-023"),
    );
    const shortReasonRes = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "ngắn" }),
      }),
      context(),
    );
    expect(shortReasonRes.status).toBe(400);
    expect(await shortReasonRes.json()).toEqual({
      error: errorMessage("ERR-USR-023"),
      code: "ERR-USR-023",
    });
  });

  it("trả 409 ERR-USR-007 khi đơn đã PICKED_UP", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.emergencyCancelBookingByAdmin.mockRejectedValue(
      new AppError("ERR-USR-007"),
    );

    const res = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Thiết bị lỗi nguồn điện nguy hiểm" }),
      }),
      context(),
    );

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-007"),
      code: "ERR-USR-007",
    });
  });

  it("trả 200 envelope { data } khi Admin hủy khẩn cấp thành công", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    const mockResult = {
      booking: { id: 42, status: "CANCELLED" },
      within48h: false,
      warning: null,
      ownerStrikeRecorded: false,
      rentalRefundPolicyVnd: 1_000_000,
      voucherIssued: false,
      suspensionReviewRequired: false,
      recentOwnerStrikeCount: 0,
    };
    mocks.emergencyCancelBookingByAdmin.mockResolvedValue(mockResult);

    const payload = {
      reason: "Thiết bị bị báo lỗi điện nguy hiểm, đã xác minh",
      safetyCategory: "DANGEROUS_ITEM",
      faultParty: "NONE",
    };
    const res = await POST(
      new Request("http://localhost/api/admin/bookings/42/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      context(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: mockResult });
    expect(mocks.emergencyCancelBookingByAdmin).toHaveBeenCalledWith(
      { id: 1, role: "ADMIN" },
      "42",
      payload,
    );
  });
});
