import type { DepositLedger } from "@prisma/client";

type DepositAmount = Pick<DepositLedger, "type" | "amountVnd">;

export function calculateDeductionVnd(depositVnd: number, percent: number) {
  // Use the decimal digits of the validated percentage to round half a đồng exactly.
  const [mantissa, exponent = "0"] = percent.toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const divisor = 10n ** BigInt(fraction.length - Number(exponent) + 2);
  const numerator = BigInt(depositVnd) * BigInt(whole + fraction);
  return Number((numerator + divisor / 2n) / divisor);
}

export function summarizeDeposit(entries: readonly DepositAmount[]) {
  let heldVnd = 0;
  let spentVnd = 0;

  for (const entry of entries) {
    if (entry.type === "DEPOSIT_HELD") {
      heldVnd += entry.amountVnd;
    } else {
      spentVnd += entry.amountVnd;
    }
  }

  return { heldVnd, balanceVnd: heldVnd - spentVnd };
}
