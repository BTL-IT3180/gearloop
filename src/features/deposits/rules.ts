import type { DepositLedger } from "@prisma/client";
import { DEPOSIT_MAX_PERCENT } from "../../lib/validation/item";

export type DepositAmount = Pick<DepositLedger, "type" | "amountVnd">;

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

export function summarizeRefundedDeposit(entries: readonly DepositAmount[]) {
  let refundedVnd = 0;

  for (const entry of entries) {
    if (entry.type === "RELEASE" || entry.type === "VOID") {
      refundedVnd += entry.amountVnd;
    }
  }

  return refundedVnd;
}

export function resolveDepositCapPercent(
  rawValue: string | null | undefined,
  fallback = DEPOSIT_MAX_PERCENT,
): number {
  const parsed = rawValue != null ? Number(rawValue) : fallback;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function checkFullDepositHeld(
  entries: readonly DepositAmount[],
  expectedDepositVnd: number,
) {
  const { heldVnd, balanceVnd } = summarizeDeposit(entries);
  return {
    heldVnd,
    balanceVnd,
    isConsistent: heldVnd === expectedDepositVnd && balanceVnd === heldVnd,
  };
}
