import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  getPendingClaim, listPendingClaims, startClaimReview,
} from "../src/server/services/claim-review.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { withDepositBooking } from "./helpers/deposit-booking";

function getAdmin(tx: Prisma.TransactionClient) {
  return tx.user.findUniqueOrThrow({
    where: { email: "admin@gearloop.local" },
    select: { id: true, role: true },
  });
}

describe("Admin claim review", () => {
  it("lists pending claims, compares stored reports and starts review once without changing the deposit", async () => {
    await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
      const admin = await getAdmin(tx);
      const { item } = await tx.booking.update({
        where: { id: bookingId },
        data: { status: "RETURNED" },
        select: { item: { select: { categoryId: true } } },
      });
      const template = await tx.checklistTemplateItem.findFirstOrThrow({ where: { categoryId: item.categoryId } });
      for (const phase of ["PICKUP", "RETURN"] as const) {
        const report = await tx.conditionReport.create({
          data: { phase, bookingId, reporterId: phase === "PICKUP" ? renterId : ownerId, note: phase },
        });
        await tx.conditionReportEntry.create({
          data: {
            reportId: report.id,
            checklistItemId: template.id,
            labelSnapshot: template.label,
            requiredSnapshot: template.required,
            state: phase === "PICKUP" ? "OK" : "NOT_OK",
            note: phase === "PICKUP" ? "Nguyên vẹn" : "Trầy xước",
            photoUrl: `https://example.test/${phase}.jpg`,
          },
        });
      }
      const data = { bookingId, openedById: ownerId, reason: "Thiết bị bị trầy", amountRequestedVnd: 300 };
      const open = await tx.damageClaim.create({ data });
      const resolved = await tx.damageClaim.create({ data: { ...data, status: "RESOLVED" } });
      await appendDepositEntry(tx, {
        bookingId, type: "DEPOSIT_HELD", amountVnd: 1_000, eventKey: "hold", reason: "Giữ cọc",
      });

      const queue = await listPendingClaims(admin, tx);
      expect(queue).toEqual(expect.arrayContaining([expect.objectContaining({ id: open.id, status: "OPEN" })]));
      expect(queue.some(({ id }) => id === resolved.id)).toBe(false);
      const detail = await getPendingClaim(admin, String(open.id), tx);
      expect(detail?.status).toBe("OPEN");
      expect(detail?.booking.conditionReports).toEqual(expect.arrayContaining([
        expect.objectContaining({ phase: "PICKUP", note: "PICKUP", entries: [expect.objectContaining({
          state: "OK", note: "Nguyên vẹn", photoUrl: "https://example.test/PICKUP.jpg",
        })] }),
        expect.objectContaining({ phase: "RETURN", note: "RETURN", entries: [expect.objectContaining({
          state: "NOT_OK", note: "Trầy xước", photoUrl: "https://example.test/RETURN.jpg",
        })] }),
      ]));

      const review = { id: open.id, status: "UNDER_REVIEW" };
      expect(await startClaimReview(admin, String(open.id), tx)).toEqual(review);
      expect(await startClaimReview(admin, String(open.id), tx)).toEqual(review);
      expect(await listPendingClaims(admin, tx)).toContainEqual(expect.objectContaining(review));
      expect(await tx.auditLog.findMany({
        where: { entity: "DamageClaim", entityId: String(open.id), action: "claim.start_review" },
      })).toMatchObject([{ actorId: admin.id, detail: { fromStatus: "OPEN", toStatus: "UNDER_REVIEW" } }]);
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "RETURNED" });
      expect(await tx.depositLedger.findMany({ where: { bookingId } }))
        .toMatchObject([{ type: "DEPOSIT_HELD", amountVnd: 1_000 }]);
      await expect(startClaimReview(admin, String(resolved.id), tx)).rejects.toMatchObject({ code: "ERR-USR-018" });
    });
  });

  it("rejects unauthenticated and non-admin actors and validates claim ids", async () => {
    expect(() => listPendingClaims(null)).toThrow(expect.objectContaining({ code: "ERR-SYS-003" }));
    const owner = { id: 1, role: "OWNER" } as const;
    expect(() => listPendingClaims(owner)).toThrow(expect.objectContaining({ code: "ERR-USR-008" }));
    expect(() => getPendingClaim(owner, "1")).toThrow(expect.objectContaining({ code: "ERR-USR-008" }));
    await expect(startClaimReview(owner, "1")).rejects.toMatchObject({ code: "ERR-USR-008" });
    await expect(startClaimReview({ id: 1, role: "ADMIN" }, "2147483648"))
      .rejects.toMatchObject({ code: "ERR-USR-005" });
  });
});
