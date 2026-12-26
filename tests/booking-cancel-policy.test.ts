import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approveBookingRequest,
  cancelBookingBeforePickup,
  createBookingRequest,
  emergencyCancelBookingByAdmin,
} from "../src/server/services/booking.service";
import { lockUserAccount } from "../src/server/services/admin-user.service";
import { AppError } from "../src/server/errors";
import { requireTestDatabaseUrl } from "./helpers/test-database";

// #295 (E4-F5-T3): mốc 48 giờ khi Renter hủy APPROVED (phương án A 50% / sau giờ nhận 0%),
// lý do hủy tùy chọn, chặn hủy sau nhận đồ, Admin hủy khẩn cấp (Q-A1) và ngưỡng 3 vi phạm / 30 ngày (Q-A2).
const schema = `e4_f5_t3_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-08-01";
const HOUR_MS = 60 * 60 * 1000;

let admin: PrismaClient;
let db: PrismaClient;
let adminUserId: number;
let ownerId: number;
let renterId: number;
let itemId: number;
let categoryId: number;

const utcDate = (dateStr: string) => new Date(`${dateStr}T00:00:00.000Z`);
// Mốc nhận đồ dự kiến = 00:00 Asia/Ho_Chi_Minh (UTC+7) của ngày bắt đầu.
const vnStartOfDay = (dateStr: string) =>
  new Date(utcDate(dateStr).getTime() - 7 * HOUR_MS);
const adminActor = () => ({ id: adminUserId, role: "ADMIN" as const });
const renter = () => ({ id: renterId, role: "RENTER" as const });
const owner = () => ({ id: ownerId, role: "OWNER" as const });

async function approvedBooking(startDate: string, endDate: string) {
  const created = await createBookingRequest(
    renter(),
    { itemId, startDate, endDate },
    { db, todayUtc: TODAY },
  );
  await approveBookingRequest(owner(), created.id, { db });
  return created;
}

async function snapshot(bookingId: number) {
  const [booking, ledger, audits, notifications, calendarDays] = await Promise.all([
    db.booking.findUniqueOrThrow({ where: { id: bookingId } }),
    db.depositLedger.count({ where: { bookingId } }),
    db.auditLog.count(),
    db.notification.count(),
    db.calendarDay.findMany({
      where: { bookingId },
      select: { date: true, kind: true },
      orderBy: { date: "asc" },
    }),
  ]);
  return {
    status: booking.status,
    updatedAt: booking.updatedAt.toISOString(),
    rentalRefundPolicyVnd: booking.rentalRefundPolicyVnd,
    ledger,
    audits,
    notifications,
    calendarDays,
  };
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url.toString() }, encoding: "utf8" },
  );
  if (migration.status !== 0) {
    throw new Error(`Cannot deploy migrations to isolated test schema: ${migration.stderr}`);
  }

  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await db.policySetting.createMany({
    data: [
      { key: "deposit_cap_percent", value: "50" },
      { key: "suspension_threshold", value: "3" },
    ],
  });

  adminUserId = (
    await db.user.create({
      data: { email: "admin@cancel-policy.test", passwordHash: "unused", fullName: "Quản trị viên", role: "ADMIN" },
    })
  ).id;
  ownerId = (
    await db.user.create({
      data: { email: "owner@cancel-policy.test", passwordHash: "unused", fullName: "Chủ máy", role: "OWNER" },
    })
  ).id;
  renterId = (
    await db.user.create({
      data: { email: "renter@cancel-policy.test", passwordHash: "unused", fullName: "Người thuê", role: "RENTER" },
    })
  ).id;

  categoryId = (
    await db.category.create({ data: { name: "Máy ảnh hủy đơn" } })
  ).id;
  itemId = (
    await db.item.create({
      data: {
        ownerId,
        categoryId,
        title: "Sony A7 IV",
        replacementValueVnd: 20_000_000,
        status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 400_000 }] },
        depositPolicy: { create: { percent: 30 } },
      },
    })
  ).id;

  const days: string[] = [];
  for (let day = 1; day <= 31; day += 1) {
    days.push(`2030-08-${String(day).padStart(2, "0")}`);
  }
  for (let day = 1; day <= 30; day += 1) {
    days.push(`2030-09-${String(day).padStart(2, "0")}`);
  }
  await db.calendarDay.createMany({
    data: days.map((d) => ({ itemId, date: utcDate(d), kind: "FREE" as const })),
  });
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

describe("#295 · Renter hủy APPROVED quanh mốc 48 giờ (Q5 + Q5-b phương án A)", () => {
  it.each([
    { label: "trước mốc (còn 48h + 1ms)", start: "2030-08-05", offsetMs: 48 * HOUR_MS + 1, within48h: false, expectedPercent: 100 },
    { label: "đúng mốc (còn đúng 48h)", start: "2030-08-08", offsetMs: 48 * HOUR_MS, within48h: true, expectedPercent: 50 },
    { label: "sau mốc (còn 47h59m59.999s)", start: "2030-08-11", offsetMs: 48 * HOUR_MS - 1, within48h: true, expectedPercent: 50 },
    { label: "đã qua giờ nhận nhưng chưa PICKED_UP", start: "2030-08-14", offsetMs: -HOUR_MS, within48h: true, expectedPercent: 0 },
  ])("$label", async ({ start, offsetMs, within48h, expectedPercent }) => {
    const end = `2030-08-${String(Number(start.slice(8)) + 1).padStart(2, "0")}`;
    const created = await approvedBooking(start, end);
    const now = new Date(vnStartOfDay(start).getTime() - offsetMs);

    const result = await cancelBookingBeforePickup(renter(), created.id, {}, { db, now });

    expect(result.booking.status).toBe("CANCELLED");
    expect(result.within48h).toBe(within48h);
    // Q5: cọc luôn hoàn 100%, hủy không bị chặn trong cả bốn trường hợp.
    expect(result.booking.refundedDepositVnd).toBe(created.depositVnd);
    expect(result.ownerStrikeRecorded).toBe(false);
    expect(result.voucherIssued).toBe(false);

    const refundAudit = await db.auditLog.findFirst({
      where: { action: "booking.rent_refund_policy", entityId: String(created.id) },
    });
    if (within48h) {
      expect(result.warning).toContain("ERR-USR-021");
      if (offsetMs > 0) {
        expect(result.warning).toContain("48 giờ");
      }
    } else {
      expect(result.warning).toBeNull();
    }

    const expectedRefundVnd = Math.floor((created.totalVnd * expectedPercent) / 100);
    expect(result.rentalRefundPolicyVnd).toBe(expectedRefundVnd);
    if (expectedRefundVnd > 0) {
      expect(refundAudit?.detail).toMatchObject({ percent: expectedPercent, simulated: true });
    } else {
      expect(refundAudit).toBeNull();
    }

    const cancelAudit = await db.auditLog.findFirstOrThrow({
      where: { action: "booking.cancel_by_renter", entityId: String(created.id) },
    });
    expect(cancelAudit.detail).toMatchObject({ within48h, previousStatus: "APPROVED" });

    const freed = await db.calendarDay.findMany({
      where: { itemId, date: { gte: utcDate(start), lte: utcDate(end) } },
    });
    expect(freed.every((d) => d.kind === "FREE" && d.bookingId === null)).toBe(true);
  });

  it.each([
    {
      label: "06:59 giờ VN ngày nhận đồ (trước 07:00 UTC+7) đã quá mốc nhận",
      start: "2030-08-02",
      now: "2030-08-01T23:59:00.000Z",
      within48h: true,
      expectedPercent: 0,
    },
    {
      label: "đúng 00:00 giờ VN ngày nhận đồ là đã qua mốc nhận",
      start: "2030-08-03",
      now: "2030-08-02T17:00:00.000Z",
      within48h: true,
      expectedPercent: 0,
    },
    {
      label: "23:59:59 giờ VN ngày trước vẫn còn trong 48h và còn 50%",
      start: "2030-08-04",
      now: "2030-08-03T16:59:59.000Z",
      within48h: true,
      expectedPercent: 50,
    },
    {
      label: "đúng biên 48h tính từ 00:00 giờ VN",
      start: "2030-08-07",
      now: "2030-08-04T17:00:00.000Z",
      within48h: true,
      expectedPercent: 50,
    },
    {
      label: "trước biên 48h tính từ 00:00 giờ VN 1ms thì hoàn 100%",
      start: "2030-08-10",
      now: "2030-08-07T16:59:59.999Z",
      within48h: false,
      expectedPercent: 100,
    },
  ])("$label", async ({ start, now, within48h, expectedPercent }) => {
    const created = await approvedBooking(start, start);

    const result = await cancelBookingBeforePickup(
      renter(),
      created.id,
      {},
      { db, now: new Date(now) },
    );

    expect(result.booking.status).toBe("CANCELLED");
    expect(result.within48h).toBe(within48h);
    expect(result.booking.refundedDepositVnd).toBe(created.depositVnd);
    expect(result.rentalRefundPolicyVnd).toBe(
      Math.floor((created.totalVnd * expectedPercent) / 100),
    );
    if (within48h) {
      expect(result.warning).toContain("ERR-USR-021");
    } else {
      expect(result.warning).toBeNull();
    }
  });
});

describe("#295 · Lý do hủy tùy chọn của Renter", () => {
  it("lưu lý do đã trim vào AuditLog và để null khi bỏ trống", async () => {
    const withReason = await approvedBooking("2030-08-17", "2030-08-18");
    await cancelBookingBeforePickup(
      renter(),
      withReason.id,
      { reason: "  Đổi lịch công tác  " },
      { db, now: utcDate(TODAY) },
    );
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "booking.cancel_by_renter", entityId: String(withReason.id) },
    });
    expect(audit.detail).toMatchObject({ reason: "Đổi lịch công tác" });

    const blank = await approvedBooking("2030-08-20", "2030-08-21");
    await cancelBookingBeforePickup(renter(), blank.id, { reason: "   " }, { db, now: utcDate(TODAY) });
    const blankAudit = await db.auditLog.findFirstOrThrow({
      where: { action: "booking.cancel_by_renter", entityId: String(blank.id) },
    });
    expect(blankAudit.detail).toMatchObject({ reason: null });
  });

  it("từ chối lý do quá 500 ký tự (ERR-USR-005) và không ghi dữ liệu", async () => {
    const created = await approvedBooking("2030-08-23", "2030-08-24");
    const before = await snapshot(created.id);

    const error = await cancelBookingBeforePickup(
      renter(),
      created.id,
      { reason: "a".repeat(501) },
      { db, now: utcDate(TODAY) },
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("ERR-USR-005");
    expect(await snapshot(created.id)).toEqual(before);
  });
});

describe("#295 · Hủy sau khi nhận đồ bị chặn và không ghi dữ liệu", () => {
  it.each([
    { label: "Renter", actor: renter },
    { label: "Owner", actor: owner },
  ])("$label hủy booking PICKED_UP → ERR-USR-007, mọi bảng giữ nguyên", async ({ actor }) => {
    const start = actor === renter ? "2030-08-26" : "2030-08-29";
    const end = actor === renter ? "2030-08-27" : "2030-08-30";
    const created = await approvedBooking(start, end);
    await db.booking.update({ where: { id: created.id }, data: { status: "PICKED_UP" } });
    const before = await snapshot(created.id);

    const error = await cancelBookingBeforePickup(
      actor(),
      created.id,
      { reason: "Muốn hủy sau khi đã nhận đồ" },
      { db, now: utcDate(TODAY) },
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("ERR-USR-007");
    expect((error as AppError).status).toBe(409);
    expect(await snapshot(created.id)).toEqual(before);
    expect(
      await db.auditLog.count({ where: { action: "owner.cancellation_strike" } }),
    ).toBe(0);
  });
});

describe("#295 · Admin hủy khẩn cấp (Q-A1)", () => {
  it("từ chối thiếu hoặc lý do dưới 10 ký tự bằng ERR-USR-023 và không ghi dữ liệu", async () => {
    const created = await approvedBooking("2030-09-01", "2030-09-02");
    const before = await snapshot(created.id);

    for (const badInput of [{}, { reason: "   " }, { reason: "quá ngắn" }]) {
      const error = await emergencyCancelBookingByAdmin(
        adminActor(),
        created.id,
        badInput,
        { db, now: utcDate(TODAY) },
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-023");
      expect((error as AppError).status).toBe(400);
    }

    expect(await snapshot(created.id)).toEqual(before);
  });

  it.each([
    { label: "Renter", actor: renter, start: "2030-09-04", end: "2030-09-05" },
    { label: "Owner", actor: owner, start: "2030-09-16", end: "2030-09-17" },
  ])("$label gọi Admin hủy khẩn cấp → ERR-USR-008 (403)", async ({ actor, start, end }) => {
    const created = await approvedBooking(start, end);
    const error = await emergencyCancelBookingByAdmin(
      actor(),
      created.id,
      { reason: "Lý do hợp lệ tối thiểu 10 ký tự" },
      { db, now: utcDate(TODAY) },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("ERR-USR-008");
    expect((error as AppError).status).toBe(403);
  });

  it("chặn Admin hủy khẩn cấp đơn đã PICKED_UP bằng ERR-USR-007", async () => {
    const created = await approvedBooking("2030-09-07", "2030-09-08");
    await db.booking.update({ where: { id: created.id }, data: { status: "PICKED_UP" } });
    const before = await snapshot(created.id);

    const error = await emergencyCancelBookingByAdmin(
      adminActor(),
      created.id,
      { reason: "Thiết bị có dấu hiệu mất an toàn cần dừng gấp" },
      { db, now: utcDate(TODAY) },
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("ERR-USR-007");
    expect((error as AppError).status).toBe(409);
    expect(await snapshot(created.id)).toEqual(before);
  });

  it("hủy APPROVED thành công với faultParty=NONE: hoàn cọc, mở lịch, hoàn voucher đã dùng, ghi AuditLog & NTF hai bên, không strike", async () => {
    const voucherRenterId = (
      await db.user.create({
        data: {
          email: `admin-voucher-${randomUUID().slice(0, 8)}@cancel-policy.test`,
          passwordHash: "unused",
          fullName: "Người thuê voucher",
          role: "RENTER",
        },
      })
    ).id;
    const srcBooking = await db.booking.create({
      data: {
        itemId,
        renterId: voucherRenterId,
        startDate: utcDate("2030-07-01"),
        endDate: utcDate("2030-07-01"),
        status: "CANCELLED",
        totalVnd: 400_000,
        depositVnd: 6_000_000,
      },
    });
    const appliedVoucher = await db.rentalVoucher.create({
      data: {
        code: `GL-ADM-${randomUUID().slice(0, 8)}`,
        recipientId: voucherRenterId,
        sourceBookingId: srcBooking.id,
        discountPercent: 10,
      },
    });

    const created = await createBookingRequest(
      { id: voucherRenterId, role: "RENTER" },
      { itemId, startDate: "2030-09-10", endDate: "2030-09-11" },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest(owner(), created.id, { db });

    const result = await emergencyCancelBookingByAdmin(
      adminActor(),
      created.id,
      {
        reason: "Thiết bị bị báo lỗi nguồn điện nguy hiểm, đã xác minh",
        safetyCategory: "DANGEROUS_ITEM",
        faultParty: "NONE",
      },
      { db, now: utcDate(TODAY) },
    );

    expect(result.booking.status).toBe("CANCELLED");
    expect(result.booking.refundedDepositVnd).toBe(created.depositVnd);
    expect(result.rentalRefundPolicyVnd).toBe(created.totalVnd);
    expect(result.ownerStrikeRecorded).toBe(false);
    expect(result.voucherIssued).toBe(false);

    const restoredVoucher = await db.rentalVoucher.findUniqueOrThrow({
      where: { id: appliedVoucher.id },
    });
    expect(restoredVoucher.redeemedBookingId).toBeNull();
    expect(restoredVoucher.redeemedAt).toBeNull();

    const adminAudit = await db.auditLog.findFirstOrThrow({
      where: { action: "booking.cancel_by_admin", entityId: String(created.id) },
    });
    expect(adminAudit.detail).toMatchObject({
      safetyCategory: "DANGEROUS_ITEM",
      faultParty: "NONE",
      strike: false,
    });

    const [renterNtf, ownerNtf] = await Promise.all([
      db.notification.findFirst({ where: { bookingId: created.id, userId: voucherRenterId, code: "NTF-006" } }),
      db.notification.findFirst({ where: { bookingId: created.id, userId: ownerId, code: "NTF-005" } }),
    ]);
    expect(renterNtf).not.toBeNull();
    expect(ownerNtf).not.toBeNull();
  });

  it("hủy APPROVED với faultParty=OWNER: ghi strike cho Owner và cấp voucher 10% cho Renter", async () => {
    const created = await approvedBooking("2030-09-13", "2030-09-14");
    const result = await emergencyCancelBookingByAdmin(
      adminActor(),
      created.id,
      {
        reason: "Chủ đồ vi phạm nghiêm trọng an toàn khi chuẩn bị giao máy",
        safetyCategory: "ACCOUNT_SUSPENSION",
        faultParty: "OWNER",
      },
      { db, now: utcDate(TODAY) },
    );

    expect(result.booking.status).toBe("CANCELLED");
    expect(result.ownerStrikeRecorded).toBe(true);
    expect(result.voucherIssued).toBe(true);

    const issuedVoucher = await db.rentalVoucher.findUniqueOrThrow({
      where: { sourceBookingId: created.id },
    });
    expect(issuedVoucher.recipientId).toBe(renterId);
    expect(issuedVoucher.discountPercent).toBe(10);

    const strikeAudit = await db.auditLog.findFirst({
      where: { action: "owner.cancellation_strike", entityId: String(ownerId) },
    });
    expect(strikeAudit).not.toBeNull();

    // Dọn voucher phát sinh để tránh ảnh hưởng test khác.
    await db.rentalVoucher.delete({ where: { id: issuedVoucher.id } });
  });
});

describe("#295 · Ngưỡng 3 vi phạm / 30 ngày của Owner và hoãn khóa (Q-A2 / Q9)", () => {
  it("ghi cờ owner.suspension_review_required ở lần thứ 3 trong 30 ngày, không tự khóa và hoãn khóa khi còn đơn đang chạy", async () => {
    const strikeOwnerId = (
      await db.user.create({
        data: {
          email: `strike-owner-${randomUUID().slice(0, 8)}@cancel-policy.test`,
          passwordHash: "unused",
          fullName: "Chủ máy vi phạm",
          role: "OWNER",
        },
      })
    ).id;
    const strikeItemId = (
      await db.item.create({
        data: {
          ownerId: strikeOwnerId,
          categoryId,
          title: "Máy ảnh test strike",
          replacementValueVnd: 10_000_000,
          status: "ACTIVE",
          rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 300_000 }] },
          depositPolicy: { create: { percent: 30 } },
        },
      })
    ).id;
    const strikeDays = [
      "2030-09-20",
      "2030-09-21",
      "2030-09-22",
      "2030-09-23",
      "2030-09-24",
      "2030-09-25",
      "2030-09-26",
      "2030-09-27",
    ];
    await db.calendarDay.createMany({
      data: strikeDays.map((d) => ({
        itemId: strikeItemId,
        date: utcDate(d),
        kind: "FREE" as const,
      })),
    });

    // Strike cũ hơn 30 ngày so với hiện tại (AuditLog.createdAt dùng thời gian DB) không được tính vào cửa sổ trượt.
    const strikeNow = new Date();
    await db.auditLog.create({
      data: {
        actorId: strikeOwnerId,
        action: "owner.cancellation_strike",
        entity: "User",
        entityId: String(strikeOwnerId),
        detail: { bookingId: 999999 },
        createdAt: new Date(strikeNow.getTime() - 31 * 24 * HOUR_MS),
      },
    });

    const createApprovedForStrike = async (startDate: string, endDate: string) => {
      const b = await createBookingRequest(
        renter(),
        { itemId: strikeItemId, startDate, endDate },
        { db, todayUtc: TODAY },
      );
      await approveBookingRequest({ id: strikeOwnerId, role: "OWNER" }, b.id, { db });
      return b;
    };

    const b1 = await createApprovedForStrike("2030-09-20", "2030-09-20");
    const r1 = await cancelBookingBeforePickup(
      { id: strikeOwnerId, role: "OWNER" },
      b1.id,
      { reason: "Lần hủy 1" },
      { db },
    );
    expect(r1.suspensionReviewRequired).toBe(false);
    expect(r1.recentOwnerStrikeCount).toBe(1);

    const b2 = await createApprovedForStrike("2030-09-21", "2030-09-21");
    const r2 = await cancelBookingBeforePickup(
      { id: strikeOwnerId, role: "OWNER" },
      b2.id,
      { reason: "Lần hủy 2" },
      { db },
    );
    expect(r2.suspensionReviewRequired).toBe(false);
    expect(r2.recentOwnerStrikeCount).toBe(2);

    // Tạo thêm một đơn APPROVED đang chạy để kiểm chứng cơ chế hoãn khóa (ERR-USR-024).
    const activeBooking = await createApprovedForStrike("2030-09-25", "2030-09-26");

    const b3 = await createApprovedForStrike("2030-09-22", "2030-09-22");
    const r3 = await cancelBookingBeforePickup(
      { id: strikeOwnerId, role: "OWNER" },
      b3.id,
      { reason: "Lần hủy 3" },
      { db },
    );
    expect(r3.suspensionReviewRequired).toBe(true);
    expect(r3.recentOwnerStrikeCount).toBe(3);

    // Không tự động khóa tài khoản khi chạm ngưỡng.
    const ownerAfterStrike = await db.user.findUniqueOrThrow({
      where: { id: strikeOwnerId },
      select: { isActive: true },
    });
    expect(ownerAfterStrike.isActive).toBe(true);

    const reviewAudit = await db.auditLog.findFirstOrThrow({
      where: { action: "owner.suspension_review_required", entityId: String(strikeOwnerId) },
    });
    expect(reviewAudit.detail).toMatchObject({
      threshold: 3,
      windowDays: 30,
      strikeCount: 3,
    });

    // Hoãn khóa khi Owner còn đơn APPROVED đang chạy.
    const lockBlocked = await lockUserAccount(
      adminActor(),
      strikeOwnerId,
      { reason: "Chủ đồ vượt ngưỡng 3 lần hủy trong 30 ngày" },
      { db, now: utcDate(TODAY) },
    ).catch((e: unknown) => e);
    expect(lockBlocked).toBeInstanceOf(AppError);
    expect((lockBlocked as AppError).code).toBe("ERR-USR-024");

    // Sau khi Admin hủy khẩn cấp đơn còn lại, Admin khóa tài khoản thành công.
    await emergencyCancelBookingByAdmin(
      adminActor(),
      activeBooking.id,
      {
        reason: "Hủy khẩn cấp đơn còn lại để khóa tài khoản chủ đồ vi phạm",
        safetyCategory: "ACCOUNT_SUSPENSION",
        faultParty: "NONE",
      },
      { db, now: utcDate(TODAY) },
    );

    const lockedOwner = await lockUserAccount(
      adminActor(),
      strikeOwnerId,
      { reason: "Khóa tài khoản sau khi đã giải phóng hết đơn đang diễn ra" },
      { db, now: utcDate(TODAY) },
    );
    expect(lockedOwner.isActive).toBe(false);
  });
});
