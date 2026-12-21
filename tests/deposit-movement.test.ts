import { describe, expect, it } from "vitest";
import { describeDepositMovement } from "@/features/deposits/presentation";

describe("deposit ledger movement as displayed in /deposits", () => {
  it("shows held money entering the deposit", () => {
    expect(describeDepositMovement({ type: "DEPOSIT_HELD", amountVnd: 15000 })).toEqual({
      direction: "in",
      label: "Vào cọc",
      amount: "+15.000 ₫",
    });
  });

  it.each(["RELEASE", "DEDUCT", "VOID"] as const)(
    "shows %s taking money out of the deposit",
    (type) => {
      expect(describeDepositMovement({ type, amountVnd: 15000 })).toEqual({
        direction: "out",
        label: "Ra khỏi cọc",
        amount: "−15.000 ₫",
      });
    },
  );
});
