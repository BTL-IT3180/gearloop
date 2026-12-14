import type { LedgerEntryType } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { withDepositBooking } from "./helpers/deposit-booking";

function entry(bookingId: number, type: LedgerEntryType, amountVnd: number, eventKey: string = type) {
  return { bookingId, type, amountVnd, eventKey, reason: "Deposit integration test" };
}

describe("append-only deposit service", () => {
  it("records a full settlement with a deduction and release sharing an event key", async () => {
    await withDepositBooking(async (tx, { bookingId }) => {
      await appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 1_000));
      await appendDepositEntry(tx, entry(bookingId, "DEDUCT", 300, "settlement"));
      await appendDepositEntry(tx, entry(bookingId, "RELEASE", 700, "settlement"));

      expect(await tx.depositLedger.findMany({ where: { bookingId }, orderBy: { id: "asc" } }))
        .toMatchObject([
          { type: "DEPOSIT_HELD", amountVnd: 1_000 },
          { type: "DEDUCT", amountVnd: 300 },
          { type: "RELEASE", amountVnd: 700 },
        ]);
    });
  });

  it("rejects an outflow before a hold, an incorrect hold, and repeated holds", async () => {
    await withDepositBooking(async (tx, { bookingId }) => {
      await expect(appendDepositEntry(tx, entry(bookingId, "RELEASE", 1)))
        .rejects.toMatchObject({ code: "ERR-SYS-001" });
      await expect(appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 900)))
        .rejects.toMatchObject({ code: "ERR-SYS-001" });
      await appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 1_000));
      await expect(appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 1_000, "second")))
        .rejects.toMatchObject({ code: "ERR-SYS-001" });

      expect(await tx.depositLedger.count({ where: { bookingId } })).toBe(1);
    });
  });

  it("rejects a same-event release after an adjudication has already resolved the booking", async () => {
    await withDepositBooking(async (tx, { bookingId }) => {
      await appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 1_000));
      await tx.booking.update({ where: { id: bookingId }, data: { status: "RETURNED" } });
      await appendDepositEntry(tx, entry(bookingId, "DEDUCT", 1_000, "settlement"));
      await tx.booking.update({ where: { id: bookingId }, data: { status: "RESOLVED" } });

      await expect(appendDepositEntry(tx, entry(bookingId, "RELEASE", 1, "settlement")))
        .rejects.toMatchObject({ code: "ERR-SYS-002" });
      expect(await tx.depositLedger.count({ where: { bookingId } })).toBe(2);
    });
  });

  it("rejects overspending, a duplicate event, and a partial void before inserting", async () => {
    await withDepositBooking(async (tx, { bookingId }) => {
      await appendDepositEntry(tx, entry(bookingId, "DEPOSIT_HELD", 1_000));
      await appendDepositEntry(tx, entry(bookingId, "DEDUCT", 300, "settlement"));
      await expect(appendDepositEntry(tx, entry(bookingId, "DEDUCT", 300, "settlement")))
        .rejects.toMatchObject({ code: "ERR-SYS-002" });
      await expect(appendDepositEntry(tx, entry(bookingId, "RELEASE", 1, "another-settlement")))
        .rejects.toMatchObject({ code: "ERR-SYS-002" });

      for (const invalid of [
        entry(bookingId, "RELEASE", 701, "settlement"),
        entry(bookingId, "VOID", 699),
        entry(bookingId, "RELEASE", 0),
      ]) {
        await expect(appendDepositEntry(tx, invalid)).rejects.toMatchObject({ code: "ERR-SYS-001" });
      }
      const remaining = await appendDepositEntry(tx, entry(bookingId, "VOID", 700));
      expect(remaining.amountVnd).toBe(700);
      expect(await tx.depositLedger.count({ where: { bookingId } })).toBe(3);
    });
  });
});
