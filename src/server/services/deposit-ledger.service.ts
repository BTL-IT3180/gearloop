import type { Prisma } from "@prisma/client";
import { summarizeDeposit } from "../../features/deposits/rules";
import { AppError } from "../errors";
import {
  insertDepositEntry,
  listLedgerAmounts,
  lockDepositBooking,
  type DepositEntryInput,
} from "../repositories/deposit-ledger.repository";

const MAX_VND = 2_147_483_647;

// Internal writer for booking workflows. Use the transaction that owns the
// booking change so the ledger and booking succeed or roll back together.
export async function appendDepositEntry(tx: Prisma.TransactionClient, entry: DepositEntryInput) {
  if (!Number.isInteger(entry.amountVnd) || entry.amountVnd < 1 || entry.amountVnd > MAX_VND
    || !entry.eventKey.trim()) {
    throw new AppError("ERR-SYS-001");
  }

  const booking = await lockDepositBooking(tx, entry.bookingId);
  if (!booking) throw new AppError("ERR-SYS-001");

  const entries = await listLedgerAmounts(tx, entry.bookingId);
  if (entries.some(({ eventKey, type }) => eventKey === entry.eventKey && type === entry.type)) {
    throw new AppError(entry.type === "RELEASE" || entry.type === "DEDUCT"
      ? "ERR-SYS-002"
      : "ERR-SYS-001");
  }

  if (entry.type === "RELEASE" || entry.type === "DEDUCT") {
    const outflows = entries.filter(({ type }) =>
      type === "RELEASE" || type === "DEDUCT" || type === "VOID");
    const completesSettlement = entry.type === "RELEASE"
      && booking.status !== "CANCELLED"
      && booking.status !== "CLOSED"
      && booking.status !== "RESOLVED"
      && outflows.length === 1
      && outflows[0]?.type === "DEDUCT"
      && outflows[0].eventKey === entry.eventKey;
    if (outflows.length > 0 && !completesSettlement) {
      throw new AppError("ERR-SYS-002");
    }
  }

  const { heldVnd, balanceVnd } = summarizeDeposit(entries);
  if (entry.type === "DEPOSIT_HELD") {
    if (heldVnd !== 0 || entry.amountVnd !== booking.depositVnd) {
      throw new AppError("ERR-SYS-001");
    }
  } else if (entry.amountVnd > balanceVnd
    || (entry.type === "VOID" && entry.amountVnd !== balanceVnd)) {
    throw new AppError("ERR-SYS-001");
  }

  return insertDepositEntry(tx, entry);
}
