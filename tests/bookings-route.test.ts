import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import { AppError } from "../src/server/errors";
import type { BookingView } from "../src/server/services/booking.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  createBookingRequest: vi.fn(),
  listRenterBookings: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("../src/server/services/booking.service", () => ({
  createBookingRequest: mocks.createBookingRequest,
  listRenterBookings: mocks.listRenterBookings,
}));

import { GET, POST } from "../src/app/api/bookings/route";

const context = () => ({ params: Promise.resolve({}) });

const sampleBooking: BookingView = {
  id: 101,
  itemId: 5,
  itemTitle: "Sony A7 III",
  categoryName: "Máy ảnh & Quay phim",
  ownerName: "Mai — máy ảnh",
  renterId: 4,
  renterName: "Nguyễn Văn An",
  startDate: "2030-05-15",
  endDate: "2030-05-16",
  days: 2,
  status: "DEPOSIT_HELD",
  totalVnd: 900_000,
  depositVnd: 6_000_000,
  heldDepositVnd: 6_000_000,
  refundedDepositVnd: 0,
  rentalRefundPolicyVnd: 0,
  voucherDiscountVnd: 0,
  appliedVoucherCode: null,
  issuedVoucher: null,
  pickupPoint: null,
  createdAt: "2030-05-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("/api/bookings route", () => {
  it("POST trả 401 ERR-SYS-003 khi chưa đăng nhập", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.createBookingRequest.mockRejectedValue(new AppError("ERR-SYS-003"));

    const res = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: 5, startDate: "2030-05-15", endDate: "2030-05-16" }),
      }),
      context(),
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });
  });

  it("POST trả 403 ERR-USR-008 khi không phải RENTER", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.createBookingRequest.mockRejectedValue(new AppError("ERR-USR-008"));

    const res = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: 5, startDate: "2030-05-15", endDate: "2030-05-16" }),
      }),
      context(),
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("POST trả 400 ERR-USR-005 khi JSON không hợp lệ và không gọi service", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });

    const res = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      }),
      context(),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-005", ["Thông tin đặt thuê"]),
      code: "ERR-USR-005",
    });
    expect(mocks.createBookingRequest).not.toHaveBeenCalled();
  });

  it("POST trả envelope { data } khi đặt thuê thành công", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.createBookingRequest.mockResolvedValue(sampleBooking);

    const payload = { itemId: 5, startDate: "2030-05-15", endDate: "2030-05-16" };
    const res = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      context(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: sampleBooking });
    expect(mocks.createBookingRequest).toHaveBeenCalledWith(
      { id: 4, role: "RENTER" },
      payload,
      { requirePickupPoint: true },
    );
  });

  it.each([
    ["ERR-USR-001", 409],
    ["ERR-USR-002", 400],
    ["ERR-USR-003", 400],
    ["ERR-USR-004", 404],
    ["ERR-USR-022", 400],
    ["ERR-SYS-002", 409],
  ] as const)("POST ánh xạ đúng %s -> HTTP %s", async (code, status) => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.createBookingRequest.mockRejectedValue(new AppError(code));

    const res = await POST(
      new Request("http://localhost/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: 5, startDate: "2030-05-15", endDate: "2030-05-16" }),
      }),
      context(),
    );

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({
      error: errorMessage(code),
      code,
    });
  });

  it("GET trả danh sách đơn thuê của Renter trong envelope { data }", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.listRenterBookings.mockResolvedValue([sampleBooking]);

    const res = await GET(new Request("http://localhost/api/bookings"), context());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [sampleBooking] });
    expect(mocks.listRenterBookings).toHaveBeenCalledWith({
      id: 4,
      role: "RENTER",
    });
  });

  it("GET trả 403 khi Owner hoặc Admin gọi endpoint của Renter", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    mocks.listRenterBookings.mockRejectedValue(new AppError("ERR-USR-008"));

    const res = await GET(new Request("http://localhost/api/bookings"), context());

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });
});
