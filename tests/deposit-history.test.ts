import { describe, expect, it } from "vitest";
import { listUserDepositHistory } from "../src/server/services/deposit-history.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { withDepositBooking } from "./helpers/deposit-booking";

describe("read-only deposit history", () => {
  it("shows the participants the same balance and latest entries first", async () => {
    await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
      const entry = { bookingId, reason: "Deposit history test" };
      const hold = await appendDepositEntry(tx, {
        ...entry, amountVnd: 1_000, type: "DEPOSIT_HELD", eventKey: "hold",
      });
      const deduction = await appendDepositEntry(tx, {
        ...entry, amountVnd: 200, type: "DEDUCT", eventKey: "settlement",
      });
      const release = await appendDepositEntry(tx, {
        ...entry, amountVnd: 300, type: "RELEASE", eventKey: "settlement",
      });

      const ownerHistory = await listUserDepositHistory({ id: ownerId, role: "OWNER" }, tx);
      const renterHistory = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
      const view = ownerHistory.find((booking) => booking.bookingId === bookingId);
      expect(view).toEqual(renterHistory.find((booking) => booking.bookingId === bookingId));
      expect(view).toMatchObject({
        bookingId,
        balanceVnd: 500,
        entries: [
          { id: release.id, type: "RELEASE", amountVnd: 300, createdAt: release.createdAt },
          { id: deduction.id, type: "DEDUCT", amountVnd: 200, createdAt: deduction.createdAt },
          { id: hold.id, type: "DEPOSIT_HELD", amountVnd: 1_000, createdAt: hold.createdAt },
        ],
      });
      expect(await tx.depositLedger.count({ where: { bookingId } })).toBe(3);
    });
  });

  it("shows zero for a booking without entries and scopes reads by role and participant", async () => {
    await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
      const ownHistory = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
      expect(ownHistory.find((booking) => booking.bookingId === bookingId)).toMatchObject({
        balanceVnd: 0,
        entries: [],
      });

      const otherActors = await tx.user.findMany({
        where: { email: { in: ["lan@gearloop.local", "linh@gearloop.local"] } },
        select: { id: true, role: true },
      });
      expect(otherActors).toHaveLength(2);
      for (const actor of [...otherActors, { id: renterId, role: "OWNER" as const },
        { id: ownerId, role: "RENTER" as const }]) {
        const history = await listUserDepositHistory(actor, tx);
        expect(history.map((booking) => booking.bookingId)).not.toContain(bookingId);
      }

      await expect(listUserDepositHistory(null, tx)).rejects.toMatchObject({ code: "ERR-SYS-003" });
      await expect(listUserDepositHistory({ id: ownerId, role: "ADMIN" }, tx))
        .rejects.toMatchObject({ code: "ERR-USR-008" });
    });
  });
});
