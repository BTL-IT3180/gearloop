import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { openClaim } from "../src/server/services/claim-review.service";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { withDepositBooking } from "./helpers/deposit-booking";

async function returnedWithDamage(
  tx: Prisma.TransactionClient,
  { bookingId, ownerId, renterId }: { bookingId: number; ownerId: number; renterId: number },
) {
  const booking = await tx.booking.update({ where: { id: bookingId }, data: { status: "RETURNED" },
    select: { returnedAt: true, item: { select: { category: { select: { checklistItems: { take: 1 } } } } } },
  });
  const [checklist] = booking.item.category.checklistItems;
  const [pickup, returned] = await Promise.all([
    tx.conditionReport.create({ data: { bookingId, reporterId: renterId, phase: "PICKUP" } }),
    tx.conditionReport.create({ data: { bookingId, reporterId: ownerId, phase: "RETURN" } }),
  ]);
  const [pickupEntry, returnEntry] = await Promise.all([pickup, returned].map(({ id, phase }) =>
    tx.conditionReportEntry.create({ data: {
      reportId: id, checklistItemId: checklist.id, labelSnapshot: checklist.label,
      requiredSnapshot: checklist.required, state: phase === "RETURN" ? "NOT_OK" : "OK",
      note: phase === "RETURN" ? "Vết xước mới" : null,
    } }),
  ));
  await appendDepositEntry(tx, {
    bookingId, type: "DEPOSIT_HELD", amountVnd: 1_000, eventKey: "hold", reason: "Giữ cọc",
  });
  return { returnedAt: booking.returnedAt!, pickupEntry, returnEntry };
}

describe("opening a claim on a returned booking", () => {
  it.each(["OWNER", "RENTER"] as const)("allows the booking's %s, logs evidence and pauses automatic release", async (role) => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, ownerId, renterId } = fixture;
      const { returnedAt, returnEntry } = await returnedWithDamage(tx, fixture);
      const actor = { id: role === "OWNER" ? ownerId : renterId, role };
      const input = { bookingId, conditionReportEntryId: returnEntry.id, amountRequestedVnd: 400, reason: "  Vết xước mới  " };
      const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);
      const claim = await openClaim(actor, input, tx, new Date(deadline.getTime() - 1));
      expect(claim.status).toBe("OPEN");
      await expect(openClaim(actor, input, tx)).rejects.toMatchObject({ code: "ERR-USR-018" });

      expect(await tx.auditLog.findMany({ where: { action: "claim.open", entityId: String(claim.id) } }))
        .toMatchObject([{ actorId: actor.id, detail: { ...input, reason: "Vết xước mới", label: returnEntry.labelSnapshot } }]);
      const admins = await tx.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
      const recipients = await tx.notification.findMany({ where: { bookingId, code: "NTF-010" }, select: { userId: true } });
      expect(recipients.map(({ userId }) => userId).sort()).toEqual([
        role === "OWNER" ? renterId : ownerId, ...admins.map(({ id }) => id),
      ].sort());

      expect(await settleDueDeposits({ now: deadline, tx }))
        .toEqual({ examinedCount: 0, settledCount: 0 });
      const history = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
      expect(history.find(({ bookingId: id }) => id === bookingId)).toMatchObject({
        balanceVnd: 1_000, entries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000 }],
      });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "RETURNED" });
      expect(await tx.damageClaim.count({ where: { bookingId } })).toBe(1);
    });
  });

  it("rejects outsiders, other evidence and the deadline before writing a claim", async () => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, renterId } = fixture;
      const { returnedAt, pickupEntry, returnEntry } = await returnedWithDamage(tx, fixture);
      const outsider = await tx.user.findUniqueOrThrow({ where: { email: "linh@gearloop.local" }, select: { id: true, role: true } });
      const actor = { id: renterId, role: "RENTER" } as const;
      const input = { bookingId, conditionReportEntryId: returnEntry.id, amountRequestedVnd: 400, reason: "Vết xước mới" };
      await expect(openClaim(outsider, input, tx)).rejects.toMatchObject({ code: "ERR-USR-008" });
      await expect(openClaim(actor, { ...input, conditionReportEntryId: pickupEntry.id }, tx))
        .rejects.toMatchObject({ code: "ERR-USR-013" });
      const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);
      await expect(openClaim(actor, input, tx, deadline)).rejects.toMatchObject({ code: "ERR-USR-012" });
      expect(await tx.damageClaim.count({ where: { bookingId } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId } })).toBe(0);

      expect(await settleDueDeposits({ now: deadline, tx }))
        .toEqual({ examinedCount: 1, settledCount: 1 });
      const history = await listUserDepositHistory(actor, tx);
      expect(history.find(({ bookingId: id }) => id === bookingId)).toMatchObject({
        balanceVnd: 0, entries: [{ type: "RELEASE", amountVnd: 1_000 }, { type: "DEPOSIT_HELD", amountVnd: 1_000 }],
      });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "CLOSED" });
    });
  });
});
