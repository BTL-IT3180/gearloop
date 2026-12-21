import { formatVnd } from "@/lib/format";
import type { DepositAmount } from "./rules";

export function describeDepositMovement({ type, amountVnd }: DepositAmount) {
  const direction = type === "DEPOSIT_HELD" ? "in" : "out";
  return {
    direction,
    label: direction === "in" ? "Vào cọc" : "Ra khỏi cọc",
    amount: `${direction === "in" ? "+" : "−"}${formatVnd(amountVnd)}`,
  };
}
