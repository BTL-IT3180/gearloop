import { describe, expect, it } from "vitest";
import {
  countInclusiveDays,
  parseCreateBookingInput,
  resolveBookingPricing,
} from "../src/lib/validation/booking";
import { AppError } from "../src/server/errors";

const TODAY = "2030-05-10";

describe("US-005 validation (parseCreateBookingInput)", () => {
  it("chấp nhận thuê nhiều ngày và thuê trong cùng một ngày (startDate === endDate)", () => {
    expect(
      parseCreateBookingInput(
        { itemId: "12", startDate: "2030-05-11", endDate: "2030-05-13" },
        TODAY,
      ),
    ).toEqual({
      itemId: 12,
      startDate: "2030-05-11",
      endDate: "2030-05-13",
    });

    expect(
      parseCreateBookingInput(
        { itemId: 12, startDate: TODAY, endDate: TODAY },
        TODAY,
      ),
    ).toEqual({
      itemId: 12,
      startDate: TODAY,
      endDate: TODAY,
    });
  });

  it("bỏ qua các trường giá/cọc/trạng thái do client tự gửi", () => {
    const parsed = parseCreateBookingInput(
      {
        itemId: 5,
        startDate: "2030-05-10",
        endDate: "2030-05-12",
        totalVnd: 1,
        depositVnd: 0,
        status: "APPROVED",
        renterId: 999,
      },
      TODAY,
    );

    expect(parsed).toEqual({
      itemId: 5,
      startDate: "2030-05-10",
      endDate: "2030-05-12",
    });
  });

  it.each([
    null,
    [],
    {},
    { itemId: 1, startDate: "2030-05-11" },
    { itemId: "abc", startDate: "2030-05-11", endDate: "2030-05-12" },
    { itemId: 0, startDate: "2030-05-11", endDate: "2030-05-12" },
  ])("thiếu trường hoặc itemId không hợp lệ (%j) trả ERR-USR-005 (400)", (input) => {
    try {
      parseCreateBookingInput(input, TODAY);
      expect.unreachable("Phải ném ERR-USR-005");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it("AC-005-03: ngày bắt đầu trong quá khứ trả ERR-USR-002 (400)", () => {
    try {
      parseCreateBookingInput(
        { itemId: 1, startDate: "2030-05-09", endDate: "2030-05-11" },
        TODAY,
      );
      expect.unreachable("Phải ném ERR-USR-002");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-002");
      expect((error as AppError).status).toBe(400);
    }
  });

  it.each([
    { itemId: 1, startDate: "2030-05-12", endDate: "2030-05-11" },
    { itemId: 1, startDate: "2030-02-30", endDate: "2030-05-11" },
    { itemId: 1, startDate: "2030-05-11", endDate: "2030-04-31" },
  ])("AC-005-04: endDate < startDate hoặc ngày sai định dạng trả ERR-USR-003 (400)", (input) => {
    try {
      parseCreateBookingInput(input, TODAY);
      expect.unreachable("Phải ném ERR-USR-003");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-003");
      expect((error as AppError).status).toBe(400);
    }
  });
});

describe("US-005 pricing helpers", () => {
  it("đếm đúng số ngày thuê bao gồm cả ngày đầu và ngày cuối", () => {
    expect(countInclusiveDays("2030-05-10", "2030-05-10")).toBe(1);
    expect(countInclusiveDays("2030-05-10", "2030-05-12")).toBe(3);
  });

  it("chọn đúng bậc giá theo số ngày và tính cọc theo % giá trị thay thế có trần cap", () => {
    const tiers = [
      { minDays: 1, maxDays: 3, pricePerDayVnd: 500_000 },
      { minDays: 4, maxDays: null, pricePerDayVnd: 400_000 },
    ];

    expect(
      resolveBookingPricing({
        days: 2,
        rateTiers: tiers,
        replacementValueVnd: 20_000_000,
        depositPolicyPercent: 30,
        depositCapPercent: 50,
      }),
    ).toEqual({
      days: 2,
      pricePerDayVnd: 500_000,
      totalVnd: 1_000_000,
      depositPercent: 30,
      depositVnd: 6_000_000,
    });

    expect(
      resolveBookingPricing({
        days: 5,
        rateTiers: tiers,
        replacementValueVnd: 20_000_000,
        depositPolicyPercent: 70,
        depositCapPercent: 50,
      }),
    ).toEqual({
      days: 5,
      pricePerDayVnd: 400_000,
      totalVnd: 2_000_000,
      depositPercent: 50,
      depositVnd: 10_000_000,
    });
  });

  it("trả cọc 0 khi không có DepositPolicy và trả null khi không khớp RateTier", () => {
    expect(
      resolveBookingPricing({
        days: 2,
        rateTiers: [{ minDays: 1, maxDays: null, pricePerDayVnd: 300_000 }],
        replacementValueVnd: 10_000_000,
        depositPolicyPercent: null,
        depositCapPercent: 50,
      }),
    ).toEqual({
      days: 2,
      pricePerDayVnd: 300_000,
      totalVnd: 600_000,
      depositPercent: 0,
      depositVnd: 0,
    });

    expect(
      resolveBookingPricing({
        days: 10,
        rateTiers: [{ minDays: 1, maxDays: 5, pricePerDayVnd: 300_000 }],
        replacementValueVnd: 10_000_000,
        depositPolicyPercent: 30,
        depositCapPercent: 50,
      }),
    ).toBeNull();
  });
});
