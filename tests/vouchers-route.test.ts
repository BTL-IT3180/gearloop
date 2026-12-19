import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { parseCreateBookingInput } from "../src/lib/validation/booking";
import { AppError } from "../src/server/errors";
import type { VoucherWalletItem } from "../src/server/services/voucher.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listMyVouchers: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("../src/server/services/voucher.service", () => ({
  listMyVouchers: mocks.listMyVouchers,
}));

import { GET } from "../src/app/api/vouchers/route";

const context = () => ({ params: Promise.resolve({}) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/vouchers", () => {
  it("trả 401 ERR-SYS-003 khi chưa đăng nhập", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.listMyVouchers.mockRejectedValue(new AppError("ERR-SYS-003"));

    const res = await GET(new Request("http://localhost/api/vouchers"), context());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });
  });

  it("trả 403 ERR-USR-008 cho Owner hoặc Admin", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.listMyVouchers.mockRejectedValue(new AppError("ERR-USR-008"));

    const res = await GET(new Request("http://localhost/api/vouchers"), context());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("trả 403 ERR-USR-011 khi Renter bị khóa tài khoản", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.listMyVouchers.mockRejectedValue(new AppError("ERR-USR-011"));

    const res = await GET(new Request("http://localhost/api/vouchers"), context());
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-011"),
      code: "ERR-USR-011",
    });
  });

  it("trả 200 envelope { data } cho Renter hợp lệ", async () => {
    const sample: VoucherWalletItem[] = [
      {
        id: 12,
        code: "GL-SAMPLE12",
        discountPercent: 10,
        status: "AVAILABLE",
        createdAt: "2026-12-18T03:00:00.000Z",
        source: { bookingId: 107, itemTitle: "Sony FX3" },
        redeemed: null,
      },
    ];
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.listMyVouchers.mockResolvedValue(sample);

    const res = await GET(new Request("http://localhost/api/vouchers"), context());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: sample });
    expect(mocks.listMyVouchers).toHaveBeenCalledWith({ id: 4, role: "RENTER" });
  });
});

describe("parseCreateBookingInput voucherId validation (#315)", () => {
  const base = {
    itemId: 5,
    startDate: "2030-05-15",
    endDate: "2030-05-16",
  };

  it("mặc định không gắn voucherId khi không gửi hoặc gửi null", () => {
    expect(parseCreateBookingInput(base, "2030-05-01").voucherId).toBeUndefined();
    expect(
      parseCreateBookingInput({ ...base, voucherId: null }, "2030-05-01").voucherId,
    ).toBeUndefined();
  });

  it("chấp nhận voucherId số nguyên dương hoặc chuỗi chữ số hợp lệ", () => {
    expect(
      parseCreateBookingInput({ ...base, voucherId: 7 }, "2030-05-01").voucherId,
    ).toBe(7);
    expect(
      parseCreateBookingInput({ ...base, voucherId: "12" }, "2030-05-01").voucherId,
    ).toBe(12);
  });

  it.each([
    [1],
    0,
    -3,
    1.5,
    "",
    "abc",
    true,
    { id: 1 },
  ])("từ chối voucherId không hợp lệ %j bằng ERR-USR-005 (400)", (badVoucherId) => {
    expect(() =>
      parseCreateBookingInput({ ...base, voucherId: badVoucherId }, "2030-05-01"),
    ).toThrowError(AppError);

    try {
      parseCreateBookingInput({ ...base, voucherId: badVoucherId }, "2030-05-01");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });
});
