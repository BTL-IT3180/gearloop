import type { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { calculateDeductionVnd } from "../src/features/deposits/rules";
import { formatNotification } from "../src/lib/notifications";
import { notificationRepository } from "../src/server/repositories/notification.repository";
import {
  getClaimDetail,
  listResolvedClaims,
  resolveClaim,
} from "../src/server/services/claim-review.service";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { withDepositBooking } from "./helpers/deposit-booking";

const reason = "Đã đối chiếu tình trạng thiết bị trong hai biên bản";

async function settlementFixture(
  tx: Prisma.TransactionClient,
  { bookingId, ownerId, renterId }: { bookingId: number; ownerId: number; renterId: number },
  bookingStatus: "RETURNED" | "DISPUTED" = "DISPUTED",
  claimStatus: "OPEN" | "UNDER_REVIEW" = "UNDER_REVIEW",
) {
  const admin = await tx.user.findUniqueOrThrow({
    where: { email: "admin@gearloop.local" }, select: { id: true, role: true },
  });
  await tx.booking.update({ where: { id: bookingId }, data: { status: "RETURNED" } });
  if (bookingStatus === "DISPUTED") {
    await tx.booking.update({ where: { id: bookingId }, data: { status: "DISPUTED" } });
  }
  await tx.conditionReport.createMany({ data: [
    { bookingId, reporterId: renterId, phase: "PICKUP" },
    { bookingId, reporterId: ownerId, phase: "RETURN" },
  ] });
  const claim = await tx.damageClaim.create({ data: {
    bookingId, openedById: ownerId, status: claimStatus, reason, amountRequestedVnd: 800,
  } });
  await appendDepositEntry(tx, {
    bookingId, type: "DEPOSIT_HELD", amountVnd: 1_000, eventKey: "hold", reason: "Giữ cọc",
  });
  return { admin, id: claim.id };
}

describe("Admin claim settlement", () => {
  it("rounds half a đồng up for decimal percentages", () => {
    expect(calculateDeductionVnd(85_000, 0.35)).toBe(298);
    expect(calculateDeductionVnd(360_000, 40)).toBe(144_000);
  });

  it.each([
    { deductPercent: 40, amountAwardedVnd: 400, amountReleasedVnd: 600, bookingStatus: "RETURNED", claimStatus: "OPEN" },
    { deductPercent: 0, amountAwardedVnd: 0, amountReleasedVnd: 1_000, bookingStatus: "RETURNED", claimStatus: "UNDER_REVIEW" },
    { deductPercent: 100, amountAwardedVnd: 1_000, amountReleasedVnd: 0, bookingStatus: "DISPUTED", claimStatus: "UNDER_REVIEW" },
    { deductPercent: 16.15, amountAwardedVnd: 162, amountReleasedVnd: 838, bookingStatus: "RETURNED", claimStatus: "OPEN" },
  ] as const)("settles $deductPercent% once from $bookingStatus/$claimStatus", async (decision) => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, ownerId, renterId } = fixture;
      const { admin, id } = await settlementFixture(tx, fixture, decision.bookingStatus, decision.claimStatus);
      const { deductPercent, amountAwardedVnd, amountReleasedVnd } = decision;
      const input = { deductPercent, amountAwardedVnd, reason: `  ${reason}  ` };
      expect(await resolveClaim(admin, String(id), input, tx))
        .toEqual({ id, status: "RESOLVED", amountAwardedVnd, amountReleasedVnd });
      await expect(resolveClaim(admin, String(id), input, tx)).rejects.toMatchObject({ code: "ERR-USR-018" });

      const claim = await tx.damageClaim.findUniqueOrThrow({ where: { id } });
      expect(claim).toMatchObject({ status: "RESOLVED", amountAwardedVnd, resolvedById: admin.id });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }))
        .toMatchObject({ status: "RESOLVED" });
      const ledger = await tx.depositLedger.findMany({
        where: { bookingId, type: { not: "DEPOSIT_HELD" } }, orderBy: { id: "asc" },
      });
      expect(ledger).toMatchObject([
        ...(amountAwardedVnd ? [{ type: "DEDUCT", amountVnd: amountAwardedVnd }] : []),
        ...(amountReleasedVnd ? [{ type: "RELEASE", amountVnd: amountReleasedVnd }] : []),
      ].map((entry) => ({ ...entry, eventKey: `claim:${id}:resolve`, createdById: admin.id })));
      expect(await tx.auditLog.findMany({ where: { action: "claim.resolve", entityId: String(id) } }))
        .toMatchObject([{ actorId: admin.id, detail: {
          reason, deductPercent, amountAwardedVnd, amountReleasedVnd, resolvedAt: claim.resolvedAt?.toISOString(),
          fromStatus: decision.claimStatus,
        } }]);
      expect(await tx.notification.findMany({
        where: { bookingId, code: "NTF-011" }, orderBy: { userId: "asc" }, select: { userId: true },
      })).toEqual([ownerId, renterId].sort((a, b) => a - b).map((userId) => ({ userId })));
      expect(await tx.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(0);
      const notices = await notificationRepository.listByUser(renterId, { limit: 20, unreadOnly: false }, tx);
      expect(notices.map(formatNotification)).toContainEqual(expect.objectContaining({
        bookingId,
        code: "NTF-011",
        message: expect.stringContaining(
          `Trừ cọc ${amountAwardedVnd.toLocaleString("vi-VN")} ₫, hoàn lại tiền cọc ${amountReleasedVnd.toLocaleString("vi-VN")} ₫. Lý do phân xử: ${reason}.`,
        ),
      }));
    });
  });

  it("E4-F3-T6 (#286): phán quyết chính xác 500.000 VND trên cọc 19.250.000 VND, giữ đủ 2 lý do và chỉ gửi NTF-011", async () => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, ownerId, renterId } = fixture;
      const openingReason = "Màn hình LCD bị trầy xước sâu so với biên bản nhận đồ";
      const resolutionReason = "Đối chiếu ảnh trả đồ xác nhận vết trầy nhẹ, khấu trừ 500.000 VND chi phí đánh bóng";
      const admin = await tx.user.findUniqueOrThrow({
        where: { email: "admin@gearloop.local" },
        select: { id: true, role: true },
      });
      await tx.booking.update({
        where: { id: bookingId },
        data: { status: "RETURNED" },
      });
      await tx.conditionReport.createMany({
        data: [
          { bookingId, reporterId: renterId, phase: "PICKUP" },
          { bookingId, reporterId: ownerId, phase: "RETURN" },
        ],
      });
      const claim = await tx.damageClaim.create({
        data: {
          bookingId,
          openedById: ownerId,
          status: "UNDER_REVIEW",
          reason: openingReason,
          amountRequestedVnd: 1_500_000,
        },
      });
      await appendDepositEntry(tx, {
        bookingId,
        type: "DEPOSIT_HELD",
        amountVnd: 19_250_000,
        eventKey: "hold",
        reason: "Giữ cọc",
      });

      const result = await resolveClaim(
        admin,
        String(claim.id),
        { amountAwardedVnd: 500_000, reason: `  ${resolutionReason}  ` },
        tx,
      );
      expect(result).toEqual({
        id: claim.id,
        status: "RESOLVED",
        amountAwardedVnd: 500_000,
        amountReleasedVnd: 18_750_000,
      });

      // Không cho phán quyết lần 2 trên khiếu nại đã RESOLVED.
      await expect(
        resolveClaim(admin, String(claim.id), { amountAwardedVnd: 0, reason: resolutionReason }, tx),
      ).rejects.toMatchObject({ code: "ERR-USR-018" });

      const savedClaim = await tx.damageClaim.findUniqueOrThrow({ where: { id: claim.id } });
      expect(savedClaim).toMatchObject({
        status: "RESOLVED",
        reason: openingReason,
        amountAwardedVnd: 500_000,
        resolvedById: admin.id,
      });

      const ledger = await tx.depositLedger.findMany({
        where: { bookingId, type: { not: "DEPOSIT_HELD" } },
        orderBy: { id: "asc" },
      });
      expect(ledger).toMatchObject([
        { type: "DEDUCT", amountVnd: 500_000, eventKey: `claim:${claim.id}:resolve`, reason: resolutionReason },
        { type: "RELEASE", amountVnd: 18_750_000, eventKey: `claim:${claim.id}:resolve`, reason: resolutionReason },
      ]);

      const audits = await tx.auditLog.findMany({
        where: { entity: "DamageClaim", entityId: String(claim.id), action: "claim.resolve" },
      });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorId: admin.id,
        detail: {
          bookingId,
          fromStatus: "UNDER_REVIEW",
          toStatus: "RESOLVED",
          reason: resolutionReason,
          outcome: "RESOLVED_DEDUCT",
          amountAwardedVnd: 500_000,
          amountReleasedVnd: 18_750_000,
        },
      });

      // Chỉ gửi NTF-011 kèm đúng lý do phân xử, không gửi NTF-010.
      expect(await tx.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId, code: "NTF-011" } })).toBe(2);
      for (const userId of [ownerId, renterId]) {
        const notices = await notificationRepository.listByUser(userId, { limit: 20, unreadOnly: false }, tx);
        expect(notices.map(formatNotification)).toContainEqual(
          expect.objectContaining({
            bookingId,
            code: "NTF-011",
            message: expect.stringContaining(
              `Trừ cọc 500.000 ₫, hoàn lại tiền cọc 18.750.000 ₫. Lý do phân xử: ${resolutionReason}.`,
            ),
          }),
        );
      }

      // Admin thấy đầy đủ cả lý do mở khiếu nại và lý do phán quyết ở chi tiết và lịch sử đã giải quyết.
      const detail = await getClaimDetail(admin, String(claim.id), tx);
      expect(detail).toMatchObject({
        reason: openingReason,
        resolutionReason,
        amountAwardedVnd: 500_000,
      });
      const resolvedHistory = await listResolvedClaims(admin, tx);
      expect(resolvedHistory).toContainEqual(
        expect.objectContaining({
          id: claim.id,
          reason: openingReason,
          resolutionReason,
          amountAwardedVnd: 500_000,
        }),
      );
    }, { depositVnd: 19_250_000 });
  });

  it("E4-F3-T6 (#286): cho phép phán quyết 0 VND (không trừ cọc) không cần deductPercent", async () => {
    await withDepositBooking(async (tx, fixture) => {
      const { bookingId, ownerId, renterId } = fixture;
      const zeroReason = "Ảnh đối chiếu không có hư hỏng mới nên hoàn toàn bộ cọc cho người thuê";
      const { admin, id } = await settlementFixture(tx, fixture, "RETURNED", "OPEN");

      const result = await resolveClaim(
        admin,
        String(id),
        { amountAwardedVnd: 0, reason: `   ${zeroReason}   ` },
        tx,
      );
      expect(result).toEqual({
        id,
        status: "RESOLVED",
        amountAwardedVnd: 0,
        amountReleasedVnd: 1_000,
      });
      const ledger = await tx.depositLedger.findMany({
        where: { bookingId, type: { not: "DEPOSIT_HELD" } },
      });
      expect(ledger).toMatchObject([
        { type: "RELEASE", amountVnd: 1_000, eventKey: `claim:${id}:resolve`, reason: zeroReason },
      ]);
      expect(await tx.auditLog.count({ where: { action: "claim.resolve", entityId: String(id) } })).toBe(1);
      expect(await tx.notification.count({ where: { bookingId, code: "NTF-010" } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId, code: "NTF-011" } })).toBe(2);
      for (const userId of [ownerId, renterId]) {
        const notices = await notificationRepository.listByUser(userId, { limit: 20, unreadOnly: false }, tx);
        expect(notices.map(formatNotification)).toContainEqual(
          expect.objectContaining({
            bookingId,
            code: "NTF-011",
            message: expect.stringContaining(`Lý do phân xử: ${zeroReason}.`),
          }),
        );
      }
    });
  });

  it("rejects invalid decisions and non-admins without recording any settlement", async () => {
    await withDepositBooking(async (tx, fixture) => {
      const { admin, id } = await settlementFixture(tx, fixture);
      const { bookingId, ownerId, renterId } = fixture;
      const input = { amountAwardedVnd: 400, deductPercent: 40, reason };
      await expect(resolveClaim({ id: ownerId, role: "OWNER" }, String(id), input, tx))
        .rejects.toMatchObject({ code: "ERR-USR-008" });
      await expect(resolveClaim({ id: renterId, role: "RENTER" }, String(id), input, tx))
        .rejects.toMatchObject({ code: "ERR-USR-008" });
      // Giả mạo role ADMIN trong session với tài khoản OWNER thật trong DB phải bị chặn 403.
      await expect(resolveClaim({ id: ownerId, role: "ADMIN" }, String(id), { amountAwardedVnd: 400, reason }, tx))
        .rejects.toMatchObject({ code: "ERR-USR-008" });
      // Lý do < 10 ký tự sau trim() trả đúng ERR-USR-023.
      for (const badReason of ["  quá ngắn ", "   123456789   ", "          ", ""]) {
        await expect(resolveClaim(admin, String(id), { amountAwardedVnd: 400, reason: badReason }, tx))
          .rejects.toMatchObject({ code: "ERR-USR-023" });
      }
      // Từ chối số thực, số âm, vượt cọc, hoặc lệch tỷ lệ.
      for (const invalid of [
        { deductPercent: -10 },
        { deductPercent: 150 },
        { amountAwardedVnd: -1, deductPercent: undefined },
        { amountAwardedVnd: 400.5, deductPercent: undefined },
        { amountAwardedVnd: 1_001, deductPercent: undefined },
        { amountAwardedVnd: 350 },
      ]) {
        await expect(resolveClaim(admin, String(id), { ...input, ...invalid }, tx))
          .rejects.toMatchObject({ code: "ERR-USR-019" });
      }
      expect(await tx.damageClaim.findUniqueOrThrow({ where: { id } }))
        .toMatchObject({ status: "UNDER_REVIEW", amountAwardedVnd: null });
      expect(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })).toMatchObject({ status: "DISPUTED" });
      expect(await tx.depositLedger.count({ where: { bookingId } })).toBe(1);
      expect(await tx.auditLog.count({ where: { action: "claim.resolve", entityId: String(id) } })).toBe(0);
      expect(await tx.notification.count({ where: { bookingId } })).toBe(0);
    });
  });
});
