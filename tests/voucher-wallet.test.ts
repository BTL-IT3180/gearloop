import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import {
  approveBookingRequest,
  cancelBookingBeforePickup,
  createBookingRequest,
  rejectBookingRequest,
} from "../src/server/services/booking.service";
import { listMyVouchers } from "../src/server/services/voucher.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f10_t2_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-10-01";
const utcDate = (dateStr: string) => new Date(`${dateStr}T00:00:00.000Z`);

let admin: PrismaClient;
let db: PrismaClient;
let ownerId: number;
let adminUserId: number;
let renterAId: number;
let renterBId: number;
let lockedRenterId: number;
let item1Id: number;
let item2Id: number;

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
  await db.policySetting.create({ data: { key: "deposit_cap_percent", value: "50" } });

  [ownerId, adminUserId, renterAId, renterBId, lockedRenterId] = await Promise.all([
    db.user.create({
      data: { email: "owner@voucher-wallet.test", passwordHash: "unused", fullName: "Chủ đồ", role: "OWNER" },
    }),
    db.user.create({
      data: { email: "admin@voucher-wallet.test", passwordHash: "unused", fullName: "Quản trị", role: "ADMIN" },
    }),
    db.user.create({
      data: { email: "renter-a@voucher-wallet.test", passwordHash: "unused", fullName: "Người thuê A", role: "RENTER" },
    }),
    db.user.create({
      data: { email: "renter-b@voucher-wallet.test", passwordHash: "unused", fullName: "Người thuê B", role: "RENTER" },
    }),
    db.user.create({
      data: { email: "locked@voucher-wallet.test", passwordHash: "unused", fullName: "Bị khóa", role: "RENTER", isActive: false },
    }),
  ]).then((users) => users.map((u) => u.id));

  const category = await db.category.create({ data: { name: "Thiết bị ví voucher" } });
  item1Id = (
    await db.item.create({
      data: {
        ownerId,
        categoryId: category.id,
        title: "Sony FX3",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 1_234_569 }] },
        depositPolicy: { create: { percent: 30 } },
      },
    })
  ).id;
  item2Id = (
    await db.item.create({
      data: {
        ownerId,
        categoryId: category.id,
        title: "Nikon Z8",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500_000 }] },
        depositPolicy: { create: { percent: 30 } },
      },
    })
  ).id;

  const days: string[] = [];
  for (let day = 1; day <= 31; day += 1) {
    days.push(`2030-10-${String(day).padStart(2, "0")}`);
  }
  await db.calendarDay.createMany({
    data: [item1Id, item2Id].flatMap((itemId) =>
      days.map((d) => ({ itemId, date: utcDate(d), kind: "FREE" as const })),
    ),
  });
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

async function createIsolatedRenterWithVoucher(
  suffix: string,
  discountPercent = 10,
) {
  const user = await db.user.create({
    data: {
      email: `v-renter-${suffix}-${randomUUID().slice(0, 8)}@voucher-wallet.test`,
      passwordHash: "unused",
      fullName: `Renter ${suffix}`,
      role: "RENTER",
    },
  });
  const srcBooking = await db.booking.create({
    data: {
      itemId: item1Id,
      renterId: user.id,
      startDate: utcDate("2030-09-01"),
      endDate: utcDate("2030-09-01"),
      status: "CANCELLED",
      totalVnd: 1_234_569,
      depositVnd: 3_000_000,
    },
  });
  const voucher = await db.rentalVoucher.create({
    data: {
      code: `GL-${suffix.toUpperCase()}-${randomUUID().slice(0, 6)}`,
      recipientId: user.id,
      sourceBookingId: srcBooking.id,
      discountPercent,
    },
  });
  return { userId: user.id, voucher, srcBooking };
}

describe("E4-F10-T2 (#315): Ví voucher & áp dụng phiếu tùy chọn khi đặt thuê", () => {
  it("AC-016-08: chặn Owner, Admin, chưa đăng nhập và Renter bị khóa gọi ví voucher", async () => {
    await expect(listMyVouchers(null, { db })).rejects.toMatchObject({ code: "ERR-SYS-003", status: 401 });
    await expect(listMyVouchers({ id: ownerId, role: "OWNER" }, { db })).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    await expect(listMyVouchers({ id: adminUserId, role: "ADMIN" }, { db })).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
    await expect(listMyVouchers({ id: lockedRenterId, role: "RENTER" }, { db })).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });
  });

  it("AC-016-02 & AC-016-03: không gửi voucherId thì tính đủ tiền và giữ phiếu AVAILABLE; gửi voucherId thì giảm làm tròn xuống và giữ nguyên cọc", async () => {
    const { userId, voucher } = await createIsolatedRenterWithVoucher("optin");
    const actor = { id: userId, role: "RENTER" as const };

    // Không gửi voucherId -> không tự áp dụng phiếu.
    const noVoucherBooking = await createBookingRequest(
      actor,
      { itemId: item1Id, startDate: "2030-10-02", endDate: "2030-10-02" },
      { db, todayUtc: TODAY },
    );
    expect(noVoucherBooking.totalVnd).toBe(1_234_569);
    expect(noVoucherBooking.voucherDiscountVnd).toBe(0);
    expect(noVoucherBooking.depositVnd).toBe(3_000_000);
    expect(noVoucherBooking.appliedVoucherCode).toBeNull();

    let wallet = await listMyVouchers(actor, { db });
    expect(wallet).toHaveLength(1);
    expect(wallet[0]).toMatchObject({
      id: voucher.id,
      code: voucher.code,
      status: "AVAILABLE",
      source: { itemTitle: "Sony FX3" },
      redeemed: null,
    });

    // Gửi voucherId hợp lệ -> giảm floor(1_234_569 * 10 / 100) = 123_456; cọc giữ nguyên.
    const withVoucherBooking = await createBookingRequest(
      actor,
      { itemId: item1Id, startDate: "2030-10-03", endDate: "2030-10-03", voucherId: voucher.id },
      { db, todayUtc: TODAY },
    );
    expect(withVoucherBooking.voucherDiscountVnd).toBe(123_456);
    expect(withVoucherBooking.totalVnd).toBe(1_234_569 - 123_456);
    expect(withVoucherBooking.depositVnd).toBe(3_000_000);
    expect(withVoucherBooking.appliedVoucherCode).toBe(voucher.code);

    const createAudit = await db.auditLog.findFirstOrThrow({
      where: { action: "booking.create", entityId: String(withVoucherBooking.id) },
    });
    expect(createAudit.detail).toMatchObject({
      totalVndBeforeVoucher: 1_234_569,
      voucherDiscountVnd: 123_456,
      appliedVoucherId: voucher.id,
    });

    wallet = await listMyVouchers(actor, { db });
    expect(wallet[0]).toMatchObject({
      id: voucher.id,
      status: "IN_USE",
      redeemed: {
        bookingId: withVoucherBooking.id,
        itemTitle: "Sony FX3",
        discountVnd: 123_456,
      },
    });
  });

  it("AC-016-04: từ chối voucher không tồn tại, của người khác hoặc đã IN_USE bằng ERR-USR-025 (409) và không ghi DB", async () => {
    const { userId: otherUserId, voucher: otherVoucher } = await createIsolatedRenterWithVoucher("other");
    const { userId: actorId, voucher: usedVoucher } = await createIsolatedRenterWithVoucher("used");

    // Đánh dấu usedVoucher đang IN_USE trên 1 đơn.
    await createBookingRequest(
      { id: actorId, role: "RENTER" },
      { itemId: item2Id, startDate: "2030-10-05", endDate: "2030-10-05", voucherId: usedVoucher.id },
      { db, todayUtc: TODAY },
    );

    const [beforeBookings, beforeLedgers] = await Promise.all([
      db.booking.count(),
      db.depositLedger.count(),
    ]);

    for (const badVoucherId of [999_999_999, otherVoucher.id, usedVoucher.id]) {
      const err = await createBookingRequest(
        { id: actorId, role: "RENTER" },
        { itemId: item2Id, startDate: "2030-10-06", endDate: "2030-10-06", voucherId: badVoucherId },
        { db, todayUtc: TODAY },
      ).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ERR-USR-025");
      expect((err as AppError).status).toBe(409);
    }

    expect(await db.booking.count()).toBe(beforeBookings);
    expect(await db.depositLedger.count()).toBe(beforeLedgers);
    const otherWallet = await listMyVouchers({ id: otherUserId, role: "RENTER" }, { db });
    expect(otherWallet[0].status).toBe("AVAILABLE");
  });

  it("AC-016-05: gửi đồng thời hai yêu cầu trên hai món đồ khác nhau dùng cùng một voucher → đúng 1 thành công, 1 thất bại và không tạo đơn", async () => {
    const { userId, voucher } = await createIsolatedRenterWithVoucher("race");
    const actor = { id: userId, role: "RENTER" as const };

    const [beforeBookings, beforeLedgers] = await Promise.all([
      db.booking.count(),
      db.depositLedger.count(),
    ]);

    const results = await Promise.allSettled([
      createBookingRequest(
        actor,
        { itemId: item1Id, startDate: "2030-10-08", endDate: "2030-10-08", voucherId: voucher.id },
        { db, todayUtc: TODAY },
      ),
      createBookingRequest(
        actor,
        { itemId: item2Id, startDate: "2030-10-08", endDate: "2030-10-08", voucherId: voucher.id },
        { db, todayUtc: TODAY },
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const loserErr = rejected[0].reason;
    expect(loserErr).toBeInstanceOf(AppError);
    expect(["ERR-USR-025", "ERR-SYS-002"]).toContain((loserErr as AppError).code);
    expect((loserErr as AppError).status).toBe(409);

    expect(await db.booking.count()).toBe(beforeBookings + 1);
    expect(await db.depositLedger.count()).toBe(beforeLedgers + 1);

    const voucherAfter = await db.rentalVoucher.findUniqueOrThrow({
      where: { id: voucher.id },
    });
    expect(voucherAfter.redeemedBookingId).toBe(fulfilled[0].value.id);
  });

  it("AC-016-05 (rollback): nếu tạo đơn thất bại do trùng lịch thì voucher vẫn giữ AVAILABLE", async () => {
    const { userId, voucher } = await createIsolatedRenterWithVoucher("rollback");
    // Renter B đặt trước ngày 2030-10-10 trên item2.
    await createBookingRequest(
      { id: renterBId, role: "RENTER" },
      { itemId: item2Id, startDate: "2030-10-10", endDate: "2030-10-10" },
      { db, todayUtc: TODAY },
    );

    const err = await createBookingRequest(
      { id: userId, role: "RENTER" },
      { itemId: item2Id, startDate: "2030-10-10", endDate: "2030-10-10", voucherId: voucher.id },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("ERR-USR-001");

    const wallet = await listMyVouchers({ id: userId, role: "RENTER" }, { db });
    expect(wallet[0].status).toBe("AVAILABLE");
  });

  it("AC-016-01, AC-016-06 & AC-016-07: sắp xếp ví AVAILABLE trước; Owner hủy hoàn phiếu cũ độc lập với cấp phiếu mới; sau PICKED_UP thành USED", async () => {
    const { userId, voucher: oldVoucher } = await createIsolatedRenterWithVoucher("lifecycle");
    const actor = { id: userId, role: "RENTER" as const };

    // Đặt đơn có voucher -> Owner duyệt -> Owner hủy => vừa hoàn oldVoucher vừa cấp newVoucher.
    const booking1 = await createBookingRequest(
      actor,
      { itemId: item2Id, startDate: "2030-10-12", endDate: "2030-10-12", voucherId: oldVoucher.id },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest({ id: ownerId, role: "OWNER" }, booking1.id, { db });

    const cancelRes = await cancelBookingBeforePickup(
      { id: ownerId, role: "OWNER" },
      booking1.id,
      { reason: "Thiết bị bảo trì đột xuất" },
      { db },
    );
    expect(cancelRes.voucherIssued).toBe(true);

    // Gửi lặp lại hủy -> ERR-USR-007, không hoàn hay cấp thêm.
    await expect(
      cancelBookingBeforePickup({ id: ownerId, role: "OWNER" }, booking1.id, {}, { db }),
    ).rejects.toMatchObject({ code: "ERR-USR-007" });

    let wallet = await listMyVouchers(actor, { db });
    expect(wallet).toHaveLength(2);
    expect(wallet.every((v) => v.status === "AVAILABLE")).toBe(true);

    // Dùng 1 phiếu cho booking2 -> chuyển PICKED_UP => trạng thái USED và xếp sau AVAILABLE.
    const booking2 = await createBookingRequest(
      actor,
      { itemId: item2Id, startDate: "2030-10-14", endDate: "2030-10-14", voucherId: oldVoucher.id },
      { db, todayUtc: TODAY },
    );
    await db.booking.update({ where: { id: booking2.id }, data: { status: "PICKED_UP" } });

    wallet = await listMyVouchers(actor, { db });
    expect(wallet[0].status).toBe("AVAILABLE");
    expect(wallet[1]).toMatchObject({
      id: oldVoucher.id,
      status: "USED",
      redeemed: { bookingId: booking2.id, itemTitle: "Nikon Z8", discountVnd: 50_000 },
    });

    // Chặn dùng phiếu khác để từ chối hoàn về AVAILABLE.
    const newVoucherId = wallet[0].id;
    const booking3 = await createBookingRequest(
      actor,
      { itemId: item2Id, startDate: "2030-10-16", endDate: "2030-10-16", voucherId: newVoucherId },
      { db, todayUtc: TODAY },
    );
    await rejectBookingRequest({ id: ownerId, role: "OWNER" }, booking3.id, {}, { db });
    const walletAfterReject = await listMyVouchers(actor, { db });
    expect(walletAfterReject.find((v) => v.id === newVoucherId)?.status).toBe("AVAILABLE");
  });

  it("AC-016-01 cô lập: Renter A không thấy phiếu của Renter B", async () => {
    const walletA = await listMyVouchers({ id: renterAId, role: "RENTER" }, { db });
    expect(walletA).toEqual([]);
  });
});
