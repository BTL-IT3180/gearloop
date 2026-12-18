import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { withDepositBooking } from "./helpers/deposit-booking";

async function returnBookingWithHold(tx: Prisma.TransactionClient, bookingId: number) {
  await appendDepositEntry(tx, {
    bookingId,
    type: "DEPOSIT_HELD",
    amountVnd: 1_000,
    eventKey: "hold",
    reason: "Deposit history test",
  });
  const { returnedAt } = await tx.booking.update({
    where: { id: bookingId },
    data: { status: "RETURNED" },
    select: { returnedAt: true },
  });
  if (!returnedAt) throw new Error("Expected database return timestamp");
  return returnedAt;
}

const CLAIM_WINDOW_MS = 48 * 60 * 60 * 1_000;

describe("deposit history", () => {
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
        status: "REQUESTED",
        balanceVnd: 500,
        entries: [
          { id: release.id, type: "RELEASE", amountVnd: 300, reason: entry.reason, createdAt: release.createdAt },
          { id: deduction.id, type: "DEDUCT", amountVnd: 200, reason: entry.reason, createdAt: deduction.createdAt },
          { id: hold.id, type: "DEPOSIT_HELD", amountVnd: 1_000, reason: entry.reason, createdAt: hold.createdAt },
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

  it("releases the full hold at the 48-hour boundary and records one settlement across repeated reads", async () => {
    await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
      const returnedAt = await returnBookingWithHold(tx, bookingId);
      const dueAt = new Date(returnedAt.getTime() + CLAIM_WINDOW_MS);
      const renter = { id: renterId, role: "RENTER" } as const;

      const before = await listUserDepositHistory(renter, tx);
      expect(before.find((booking) => booking.bookingId === bookingId)?.balanceVnd).toBe(1_000);
      expect(await settleDueDeposits({ now: new Date(dueAt.getTime() - 1), tx }))
        .toEqual({ examinedCount: 0, settledCount: 0 });
      await listUserDepositHistory({ id: ownerId, role: "RENTER" }, tx);
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }))
        .toMatchObject({ status: "RETURNED" });

      expect(await settleDueDeposits({ now: dueAt, tx }))
        .toEqual({ examinedCount: 1, settledCount: 1 });
      expect(await settleDueDeposits({ now: dueAt, tx }))
        .toEqual({ examinedCount: 0, settledCount: 0 });

      const atDeadline = await listUserDepositHistory(renter, tx);
      const ownerRead = await listUserDepositHistory({ id: ownerId, role: "OWNER" }, tx);
      const view = atDeadline.find((booking) => booking.bookingId === bookingId);
      expect(view).toEqual(ownerRead.find((booking) => booking.bookingId === bookingId));
      expect(view).toMatchObject({
        status: "CLOSED",
        balanceVnd: 0,
        entries: [
          { type: "RELEASE", amountVnd: 1_000, reason: "Hết hạn khiếu nại sau khi trả đồ" },
          { type: "DEPOSIT_HELD", amountVnd: 1_000 },
        ],
      });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }))
        .toMatchObject({ status: "CLOSED", returnedAt });
      expect(await tx.depositLedger.findMany({ where: { bookingId, type: "RELEASE" } }))
        .toMatchObject([{ amountVnd: 1_000, createdById: null }]);
      expect(await tx.auditLog.findMany({
        where: { action: "ledger.auto_release", entity: "Booking", entityId: String(bookingId) },
      })).toMatchObject([{
        actorId: null,
        detail: { amountVnd: 1_000, dueAt: dueAt.toISOString() },
      }]);
      expect(await tx.notification.findMany({
        where: { bookingId },
        select: { userId: true, code: true },
        orderBy: { userId: "asc" },
      })).toEqual([ownerId, renterId].sort((a, b) => a - b).map((userId) => ({
        userId, code: "NTF-009",
      })));
    });
  });

  it.each(["OPEN", "UNDER_REVIEW", "RESOLVED"] as const)(
    "leaves the held deposit intact if a %s claim exists",
    async (status) => {
      await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
        const returnedAt = await returnBookingWithHold(tx, bookingId);
        await tx.damageClaim.create({
          data: { bookingId, openedById: ownerId, status, reason: "Damaged item", amountRequestedVnd: 300 },
        });

        const history = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
        const settlement = await settleDueDeposits({
          now: new Date(returnedAt.getTime() + CLAIM_WINDOW_MS + 1),
          tx,
        });
        expect(settlement).toEqual({ examinedCount: 0, settledCount: 0 });
        expect(history.find((booking) => booking.bookingId === bookingId)?.balanceVnd).toBe(1_000);
        expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }))
          .toMatchObject({ status: "RETURNED" });
        expect(await tx.notification.count({ where: { bookingId } })).toBe(0);
      });
    },
  );
});
