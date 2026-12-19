import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeUtilizationMetrics,
  parseOwnerUtilizationQuery,
} from "../src/lib/validation/owner-utilization";
import { AppError, ForbiddenError, unauthorized } from "../src/server/errors";
import type { OwnerUtilizationAnalyticsResult } from "../src/server/services/owner-utilization.service";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getOwnerUtilizationAnalytics: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/server/services/owner-utilization.service", () => ({
  getOwnerUtilizationAnalytics: mocks.getOwnerUtilizationAnalytics,
}));

import { GET } from "../src/app/api/owner/analytics/utilization/route";

const context = () => ({ params: Promise.resolve({}) });
const TODAY = "2030-12-19";

const sampleResult: OwnerUtilizationAnalyticsResult = {
  range: { from: "2030-12-15", to: "2030-12-19" },
  pagination: { page: 1, limit: 20, totalItems: 2, totalPages: 1 },
  items: [
    {
      itemId: 10,
      title: "Sony A7 III",
      status: "ACTIVE",
      bookedDays: 2,
      freeDays: 2,
      blockedDays: 1,
      utilizationPercent: 50,
      utilizationLabel: "50%",
    },
    {
      itemId: 11,
      title: "Lều cắm trại 4 người",
      status: "ACTIVE",
      bookedDays: 0,
      freeDays: 0,
      blockedDays: 3,
      utilizationPercent: null,
      utilizationLabel: "N/A",
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("US-017 (#318): validation & formula", () => {
  it("tính đúng 2 BOOKED / 2 FREE = 50% và mẫu số 0 = N/A", () => {
    expect(computeUtilizationMetrics({ bookedDays: 2, freeDays: 2 })).toEqual({
      utilizationPercent: 50,
      utilizationLabel: "50%",
    });
    expect(computeUtilizationMetrics({ bookedDays: 0, freeDays: 0 })).toEqual({
      utilizationPercent: null,
      utilizationLabel: "N/A",
    });
    expect(computeUtilizationMetrics({ bookedDays: 3, freeDays: 0 })).toEqual({
      utilizationPercent: 100,
      utilizationLabel: "100%",
    });
  });

  it("chấp nhận đúng 90 ngày quá khứ (2030-09-21..2030-12-19) và tối đa 50 món/trang", () => {
    const parsed = parseOwnerUtilizationQuery(
      { from: "2030-09-21", to: TODAY, page: "2", limit: "50", itemId: "7" },
      TODAY,
    );
    expect(parsed).toEqual({
      from: "2030-09-21",
      to: TODAY,
      itemId: 7,
      page: 2,
      limit: 50,
    });
  });

  it("từ chối ngày nhập ngược (ERR-USR-003), vượt quá 90 ngày/tương lai và limit > 50 (ERR-USR-005)", () => {
    expect(() =>
      parseOwnerUtilizationQuery({ from: "2030-12-19", to: "2030-12-10" }, TODAY),
    ).toThrowError(AppError);
    try {
      parseOwnerUtilizationQuery({ from: "2030-12-19", to: "2030-12-10" }, TODAY);
    } catch (error) {
      expect((error as AppError).code).toBe("ERR-USR-003");
    }

    for (const bad of [
      { from: "2030-09-20", to: TODAY }, // 91 ngày
      { from: "2030-12-15", to: "2030-12-20" }, // vượt quá hôm nay
      { from: "2030-12-15", to: TODAY, limit: "51" }, // vượt 50 món/trang
      { from: "2030-12-15", to: TODAY, limit: "0" },
      { from: "2030-12-15", to: TODAY, page: "0" },
      { from: "2030-12-15", to: TODAY, itemId: "-1" },
    ]) {
      try {
        parseOwnerUtilizationQuery(bad, TODAY);
        expect.unreachable("Phải ném ERR-USR-005");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-005");
      }
    }
  });
});

describe("GET /api/owner/analytics/utilization route", () => {
  it("trả 200 { data } khi OWNER gọi hợp lệ", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 2, role: "OWNER" });
    mocks.getOwnerUtilizationAnalytics.mockResolvedValue(sampleResult);

    const res = await GET(
      new Request(
        "http://localhost/api/owner/analytics/utilization?from=2030-12-15&to=2030-12-19&limit=50",
      ),
      context(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: sampleResult });
    expect(mocks.getOwnerUtilizationAnalytics).toHaveBeenCalledTimes(1);
  });

  it("trả 401 khi chưa đăng nhập và 403 ERR-USR-008 khi sai vai trò", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    mocks.getOwnerUtilizationAnalytics.mockRejectedValue(unauthorized());
    const unauth = await GET(
      new Request("http://localhost/api/owner/analytics/utilization"),
      context(),
    );
    expect(unauth.status).toBe(401);

    mocks.getCurrentUser.mockResolvedValue({ id: 4, role: "RENTER" });
    mocks.getOwnerUtilizationAnalytics.mockRejectedValue(new ForbiddenError());
    const forbidden = await GET(
      new Request("http://localhost/api/owner/analytics/utilization"),
      context(),
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toMatchObject({ code: "ERR-USR-008" });
  });
});
