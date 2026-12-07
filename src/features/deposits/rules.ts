import type { DepositLedger } from "@prisma/client";

type DepositAmount = Pick<DepositLedger, "type" | "amountVnd">;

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
