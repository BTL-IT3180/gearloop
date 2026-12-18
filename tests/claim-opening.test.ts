import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  getClaimDetail,
  openClaim,
  resolveClaim,
} from "../src/server/services/claim-review.service";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { withDepositBooking } from "./helpers/deposit-booking";

async function returnedWithDamage(
  tx: Prisma.TransactionClient,
  {
    bookingId,
    ownerId,
    renterId,
  }: { bookingId: number; ownerId: number; renterId: number },
  depositVnd = 1_000,
) {
  const booking = await tx.booking.update({
    where: { id: bookingId },
    data: { status: "RETURNED" },
    select: {
      returnedAt: true,
      itemId: true,
      item: {
        select: {
          category: { select: { checklistItems: { orderBy: { id: "asc" }, take: 2 } } },
        },
      },
    },
  });
  const [checklist, secondChecklist] = booking.item.category.checklistItems;
  const [pickup, returned] = await Promise.all([
    tx.conditionReport.create({ data: { bookingId, reporterId: renterId, phase: "PICKUP" } }),
    tx.conditionReport.create({ data: { bookingId, reporterId: ownerId, phase: "RETURN" } }),
  ]);
  const [pickupEntry, returnEntry] = await Promise.all(
    [pickup, returned].map(({ id, phase }) =>
      tx.conditionReportEntry.create({
        data: {
          reportId: id,
          checklistItemId: checklist.id,
          labelSnapshot: checklist.label,
          requiredSnapshot: checklist.required,
          state: phase === "RETURN" ? "NOT_OK" : "OK",
          note: phase === "RETURN" ? "Vết xước mới" : null,
        },
      }),
    ),
  );
  const returnOkEntry = secondChecklist
    ? await tx.conditionReportEntry.create({
        data: {
          reportId: returned.id,
          checklistItemId: secondChecklist.id,
          labelSnapshot: secondChecklist.label,
          requiredSnapshot: secondChecklist.required,
          state: "OK",
          note: null,
        },
      })
    : null;
  await appendDepositEntry(tx, {
    bookingId,
    type: "DEPOSIT_HELD",
    amountVnd: depositVnd,
    eventKey: "hold",
    reason: "Giữ cọc",
  });
  return {
    returnedAt: booking.returnedAt!,
    itemId: booking.itemId,
    pickupEntry,
    returnEntry,
    returnOkEntry,
  };
}

describe("opening a claim on a returned booking", () => {
  it.each(["OWNER", "RENTER"] as const)(
    "allows the booking's %s, logs trimmed reason, emits NTF-010 once and pauses automatic release",
    async (role) => {
      await withDepositBooking(async (tx, fixture) => {
        const { bookingId, ownerId, renterId } = fixture;
        const { returnedAt, returnEntry } = await returnedWithDamage(tx, fixture);
        const actor = { id: role === "OWNER" ? ownerId : renterId, role };
        const input = {
          bookingId,
          conditionReportEntryId: returnEntry.id,
          amountRequestedVnd: 400,
          reason: "  Vết xước mới  ",
        };
        const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);
        const claim = await openClaim(actor, input, tx, new Date(deadline.getTime() - 1));
        expect(claim.status).toBe("OPEN");

        // Mở trùng phải bị từ chối và không phát thêm NTF-010.
        await expect(openClaim(actor, input, tx, new Date(deadline.getTime() - 1))).rejects.toMatchObject({
          code: "ERR-USR-018",
        });

        const persisted = await tx.damageClaim.findUniqueOrThrow({ where: { id: claim.id } });
        expect(persisted.reason).toBe("Vết xước mới");
        expect(persisted.openedById).toBe(actor.id);
        expect(persisted.amountRequestedVnd).toBe(400);

        const admin = await tx.user.findFirstOrThrow({
          where: { role: "ADMIN", isActive: true },
          select: { id: true, role: true },
        });
        const detail = await getClaimDetail(admin, String(claim.id), tx);
        expect(detail?.reason).toBe("Vết xước mới");

        expect(
          await tx.auditLog.findMany({ where: { action: "claim.open", entityId: String(claim.id) } }),
        ).toMatchObject([
          { actorId: actor.id, detail: { ...input, reason: "Vết xước mới", label: returnEntry.labelSnapshot } },
        ]);
        const admins = await tx.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true } });
        const recipients = await tx.notification.findMany({
          where: { bookingId, code: "NTF-010" },
          select: { userId: true },
        });
        const expectedRecipients = [role === "OWNER" ? renterId : ownerId, ...admins.map(({ id }) => id)].sort(
          (a, b) => a - b,
        );
        expect(recipients.map(({ userId }) => userId).sort((a, b) => a - b)).toEqual(expectedRecipients);
        expect(recipients.some(({ userId }) => userId === actor.id)).toBe(false);

        expect(await settleDueDeposits({ now: deadline, tx })).toEqual({
          examinedCount: 0,
          settledCount: 0,
        });
        const history = await listUserDepositHistory({ id: renterId, role: "RENTER" }, tx);
        expect(history.find(({ bookingId: id }) => id === bookingId)).toMatchObject({
          balanceVnd: 1_000,
          entries: [{ type: "DEPOSIT_HELD", amountVnd: 1_000 }],
        });
        expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({
          status: "RETURNED",
        });
        expect(await tx.damageClaim.count({ where: { bookingId } })).toBe(1);

        // Phán quyết của Admin vẫn cho phép không trừ cọc (0 VND) và không gửi thêm NTF-010.
        const resolved = await resolveClaim(
          admin,
          String(claim.id),
          { amountAwardedVnd: 0, deductPercent: 0, reason: "Không đủ căn cứ khấu trừ cọc" },
          tx,
        );
        expect(resolved).toMatchObject({ status: "RESOLVED", amountAwardedVnd: 0, amountReleasedVnd: 1_000 });
        expect(await tx.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(
          expectedRecipients.length,
        );
        expect(await tx.notification.count({ where: { bookingId, code: "NTF-011" } })).toBe(2);
      });
    },
  );

  it("rejects outsiders, spoofed session roles, locked accounts, missing/wrong evidence and deadline", async () => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, ownerId, renterId } = fixture;
      const { returnedAt, itemId, pickupEntry, returnEntry, returnOkEntry } = await returnedWithDamage(
        tx,
        fixture,
      );
      const outsider = await tx.user.findUniqueOrThrow({
        where: { email: "linh@gearloop.local" },
        select: { id: true, role: true },
      });
      const admin = await tx.user.findFirstOrThrow({
        where: { role: "ADMIN", isActive: true },
        select: { id: true, role: true },
      });
      const actor = { id: renterId, role: "RENTER" } as const;
      const input = {
        bookingId,
        conditionReportEntryId: returnEntry.id,
        amountRequestedVnd: 400,
        reason: "Vết xước mới",
      };

      // Sai người thao tác, giả mạo vai trò từ client và tài khoản không tồn tại.
      await expect(openClaim(outsider, input, tx)).rejects.toMatchObject({ code: "ERR-USR-008" });
      await expect(openClaim({ id: outsider.id, role: "OWNER" }, input, tx)).rejects.toMatchObject({
        code: "ERR-USR-008",
      });
      await expect(openClaim({ id: admin.id, role: "OWNER" }, input, tx)).rejects.toMatchObject({
        code: "ERR-USR-008",
      });
      await expect(openClaim({ id: 999_999_999, role: "RENTER" }, input, tx)).rejects.toMatchObject({
        code: "ERR-SYS-003",
      });

      // Tài khoản bị khóa trong DB phải bị từ chối ERR-USR-011 dù phiên vẫn mang role cũ.
      await tx.user.update({ where: { id: renterId }, data: { isActive: false } });
      await expect(openClaim(actor, input, tx)).rejects.toMatchObject({ code: "ERR-USR-011" });
      await tx.user.update({ where: { id: renterId }, data: { isActive: true } });

      // Bằng chứng sai giai đoạn (PICKUP), sai trạng thái (OK) hoặc thuộc đơn thuê khác.
      await expect(
        openClaim(actor, { ...input, conditionReportEntryId: pickupEntry.id }, tx),
      ).rejects.toMatchObject({ code: "ERR-USR-013" });
      if (returnOkEntry) {
        await expect(
          openClaim(actor, { ...input, conditionReportEntryId: returnOkEntry.id }, tx),
        ).rejects.toMatchObject({ code: "ERR-USR-013" });
      }
      const otherBooking = await tx.booking.create({
        data: {
          itemId,
          renterId,
          startDate: new Date("2030-02-01"),
          endDate: new Date("2030-02-02"),
          totalVnd: 3_000,
          depositVnd: 1_000,
          status: "CLOSED",
        },
        select: { id: true },
      });
      const otherReturn = await tx.conditionReport.create({
        data: { bookingId: otherBooking.id, reporterId: ownerId, phase: "RETURN" },
      });
      const otherReturnNotOk = await tx.conditionReportEntry.create({
        data: {
          reportId: otherReturn.id,
          checklistItemId: returnEntry.checklistItemId,
          labelSnapshot: returnEntry.labelSnapshot,
          requiredSnapshot: returnEntry.requiredSnapshot,
          state: "NOT_OK",
          note: "Hư hại ở lượt thuê khác",
        },
      });
      await expect(
        openClaim(actor, { ...input, conditionReportEntryId: otherReturnNotOk.id }, tx),
      ).rejects.toMatchObject({ code: "ERR-USR-013" });

      // Lý do trống / toàn khoảng trắng phải bị từ chối.
      await expect(openClaim(actor, { ...input, reason: "   " }, tx)).rejects.toMatchObject({
        code: "ERR-USR-005",
        status: 400,
      });

      // Đúng mốc hết hạn 48h phải bị từ chối ERR-USR-012 và không gửi NTF-010.
      const deadline = new Date(returnedAt.getTime() + 48 * HOUR_MS);
      await expect(openClaim(actor, input, tx, deadline)).rejects.toMatchObject({ code: "ERR-USR-012" });
      expect(await tx.damageClaim.count({ where: { bookingId } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId } })).toBe(0);

      expect(await settleDueDeposits({ now: deadline, tx })).toEqual({
        examinedCount: 1,
        settledCount: 1,
      });
      const history = await listUserDepositHistory(actor, tx);
      expect(history.find(({ bookingId: id }) => id === bookingId)).toMatchObject({
        balanceVnd: 0,
        entries: [
          { type: "RELEASE", amountVnd: 1_000 },
          { type: "DEPOSIT_HELD", amountVnd: 1_000 },
        ],
      });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({
        status: "CLOSED",
      });
      // Sau khi đã CLOSED, mở khiếu nại bị từ chối ERR-USR-018.
      await expect(
        openClaim(actor, input, tx, new Date(deadline.getTime() - 1)),
      ).rejects.toMatchObject({ code: "ERR-USR-018" });
    });
  });

  it("enforces 0 < amountRequestedVnd <= depositVnd on a 19.250.000 VND deposit", async () => {
    await withDepositBooking(async (tx, { ownerId, renterId }) => {
      const item = await tx.item.findFirstOrThrow({
        where: { ownerId },
        select: { id: true },
      });
      const highDepositBooking = await tx.booking.create({
        data: {
          itemId: item.id,
          renterId,
          startDate: new Date("2030-03-01"),
          endDate: new Date("2030-03-02"),
          totalVnd: 2_000_000,
          depositVnd: 19_250_000,
        },
        select: { id: true },
      });
      const { returnedAt, returnEntry } = await returnedWithDamage(
        tx,
        { bookingId: highDepositBooking.id, ownerId, renterId },
        19_250_000,
      );
      const owner = { id: ownerId, role: "OWNER" } as const;
      const withinWindow = new Date(returnedAt.getTime() + HOUR_MS);

      for (const invalidAmount of [0, -1, 19_250_001]) {
        await expect(
          openClaim(
            owner,
            {
              bookingId: highDepositBooking.id,
              conditionReportEntryId: returnEntry.id,
              amountRequestedVnd: invalidAmount,
              reason: "Thân máy bị trầy xước khi trả",
            },
            tx,
            withinWindow,
          ),
        ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
      }

      expect(await tx.damageClaim.count({ where: { bookingId: highDepositBooking.id } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId: highDepositBooking.id, code: "NTF-010" } })).toBe(0);

      const validClaim = await openClaim(
        owner,
        {
          bookingId: highDepositBooking.id,
          conditionReportEntryId: returnEntry.id,
          amountRequestedVnd: 500_000,
          reason: "Thân máy bị trầy xước khi trả",
        },
        tx,
        withinWindow,
      );
      expect(validClaim.status).toBe("OPEN");
      const persisted = await tx.damageClaim.findUniqueOrThrow({ where: { id: validClaim.id } });
      expect(persisted.amountRequestedVnd).toBe(500_000);
      expect(persisted.reason).toBe("Thân máy bị trầy xước khi trả");
    });
  });
});
