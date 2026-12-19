import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createBookingRequest,
  listRenterBookings,
} from "../src/server/services/booking.service";
import { isConcurrencyConflict } from "../src/server/utils/transaction";
import { AppError } from "../src/server/errors";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e2_f1_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-06-01";

let admin: PrismaClient;
let db: PrismaClient;
let ownerId: number;
let lockedOwnerId: number;
let renter1Id: number;
let renter2Id: number;
let lockedRenterId: number;
let categoryId: number;
let activeItemId: number;
let zeroDepositItemId: number;
let archivedItemId: number;
let suspendedItemId: number;
let lockedOwnerItemId: number;

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

async function seedFreeDays(
  itemId: number,
  dates: readonly string[],
): Promise<void> {
  await db.calendarDay.createMany({
    data: dates.map((dateStr) => ({
      itemId,
      date: utcDate(dateStr),
      kind: "FREE",
    })),
  });
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: url.toString() },
      encoding: "utf8",
    },
  );
  if (migration.status !== 0) {
    throw new Error(
      `Cannot deploy migrations to isolated test schema: ${migration.stderr}`,
    );
  }

  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });

  await db.policySetting.create({
    data: { key: "deposit_cap_percent", value: "50" },
  });

  const owner = await db.user.create({
    data: {
      email: "owner@e2f1.test",
      passwordHash: "unused-hash",
      fullName: "Chủ máy E2-F1",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const lockedOwner = await db.user.create({
    data: {
      email: "locked-owner@e2f1.test",
      passwordHash: "unused-hash",
      fullName: "Chủ bị khóa",
      role: "OWNER",
      isActive: false,
    },
  });
  lockedOwnerId = lockedOwner.id;

  const renter1 = await db.user.create({
    data: {
      email: "renter1@e2f1.test",
      passwordHash: "unused-hash",
      fullName: "Nguyễn Văn An",
      role: "RENTER",
    },
  });
  renter1Id = renter1.id;

  const renter2 = await db.user.create({
    data: {
      email: "renter2@e2f1.test",
      passwordHash: "unused-hash",
      fullName: "Trần Thị Linh",
      role: "RENTER",
    },
  });
  renter2Id = renter2.id;

  const lockedRenter = await db.user.create({
    data: {
      email: "locked-renter@e2f1.test",
      passwordHash: "unused-hash",
      fullName: "Người thuê bị khóa",
      role: "RENTER",
      isActive: false,
    },
  });
  lockedRenterId = lockedRenter.id;

  const category = await db.category.create({
    data: { name: "Máy ảnh E2-F1" },
  });
  categoryId = category.id;

  const activeItem = await db.item.create({
    data: {
      ownerId,
      categoryId,
      title: "Sony A7 IV",
      replacementValueVnd: 20_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [
          { minDays: 1, maxDays: 2, pricePerDayVnd: 600_000 },
          { minDays: 3, maxDays: null, pricePerDayVnd: 500_000 },
        ],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  activeItemId = activeItem.id;
  await seedFreeDays(activeItemId, [
    "2030-06-01",
    "2030-06-02",
    "2030-06-03",
    "2030-06-04",
    "2030-06-05",
    "2030-06-06",
    "2030-06-10",
    "2030-06-11",
    "2030-06-12",
    "2030-06-15",
    "2030-06-16",
    "2030-06-20",
    "2030-06-21",
  ]);
  await db.calendarDay.create({
    data: {
      itemId: activeItemId,
      date: utcDate("2030-06-07"),
      kind: "BLOCKED",
    },
  });

  const zeroDepositItem = await db.item.create({
    data: {
      ownerId,
      categoryId,
      title: "Chân máy không cọc",
      replacementValueVnd: 2_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 100_000 }],
      },
    },
  });
  zeroDepositItemId = zeroDepositItem.id;
  await seedFreeDays(zeroDepositItemId, ["2030-06-01", "2030-06-02"]);

  const archivedItem = await db.item.create({
    data: {
      ownerId,
      categoryId,
      title: "Tin đã ẩn",
      replacementValueVnd: 5_000_000,
      status: "ARCHIVED",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 200_000 }],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  archivedItemId = archivedItem.id;
  await seedFreeDays(archivedItemId, ["2030-06-01"]);

  const suspendedItem = await db.item.create({
    data: {
      ownerId,
      categoryId,
      title: "Tin bị khóa",
      replacementValueVnd: 5_000_000,
      status: "SUSPENDED",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 200_000 }],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  suspendedItemId = suspendedItem.id;
  await seedFreeDays(suspendedItemId, ["2030-06-01"]);

  const lockedOwnerItem = await db.item.create({
    data: {
      ownerId: lockedOwnerId,
      categoryId,
      title: "Tin của chủ bị khóa",
      replacementValueVnd: 5_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 200_000 }],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  lockedOwnerItemId = lockedOwnerItem.id;
  await seedFreeDays(lockedOwnerItemId, ["2030-06-01"]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

describe("US-005 booking service PostgreSQL integration", () => {
  it("AC-005-01: tạo Booking DEPOSIT_HELD, chiếm CalendarDay, ghi DepositLedger HOLD, AuditLog và NTF-001 trong cùng transaction", async () => {
    const booking = await createBookingRequest(
      { id: renter1Id, role: "RENTER" },
      { itemId: activeItemId, startDate: "2030-06-01", endDate: "2030-06-02" },
      { db, todayUtc: TODAY },
    );

    expect(booking.status).toBe("DEPOSIT_HELD");
    expect(booking.days).toBe(2);
    expect(booking.totalVnd).toBe(1_200_000);
    expect(booking.depositVnd).toBe(6_000_000);
    expect(booking.heldDepositVnd).toBe(6_000_000);

    const days = await db.calendarDay.findMany({
      where: {
        itemId: activeItemId,
        date: { gte: utcDate("2030-06-01"), lte: utcDate("2030-06-02") },
      },
      orderBy: { date: "asc" },
    });
    expect(days).toHaveLength(2);
    expect(days.every((d) => d.kind === "BOOKED" && d.bookingId === booking.id)).toBe(true);

    const ledgers = await db.depositLedger.findMany({
      where: { bookingId: booking.id },
    });
    expect(ledgers).toHaveLength(1);
    expect(ledgers[0]).toMatchObject({
      type: "DEPOSIT_HELD",
      amountVnd: 6_000_000,
      eventKey: `booking:${booking.id}:hold`,
      createdById: renter1Id,
    });

    const audits = await db.auditLog.findMany({
      where: { entity: "Booking", entityId: String(booking.id) },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe("booking.create");
    expect(audits[0].actorId).toBe(renter1Id);

    const notifications = await db.notification.findMany({
      where: { bookingId: booking.id },
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      userId: ownerId,
      code: "NTF-001",
      bookingId: booking.id,
      itemId: activeItemId,
    });
  });

  it("AC-005-02: phân biệt lỗi trùng ngày đã đặt (ERR-USR-001 409) với ngày chưa mở/BLOCKED (ERR-USR-005 400) và rollback toàn bộ", async () => {
    const beforeCount = await db.booking.count({ where: { itemId: activeItemId } });
    const beforeLedger = await db.depositLedger.count();
    const beforeNotifications = await db.notification.count();
    const beforeAudits = await db.auditLog.count();

    const conflictErr = await createBookingRequest(
      { id: renter2Id, role: "RENTER" },
      { itemId: activeItemId, startDate: "2030-06-02", endDate: "2030-06-03" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);

    expect(conflictErr).toBeInstanceOf(AppError);
    expect((conflictErr as AppError).code).toBe("ERR-USR-001");
    expect((conflictErr as AppError).status).toBe(409);

    for (const range of [
      { startDate: "2030-06-06", endDate: "2030-06-07" }, // chạm ngày BLOCKED
      { startDate: "2030-06-08", endDate: "2030-06-09" }, // chưa materialise
    ]) {
      const err = await createBookingRequest(
        { id: renter2Id, role: "RENTER" },
        { itemId: activeItemId, ...range },
        { db, todayUtc: TODAY },
      ).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ERR-USR-005");
      expect((err as AppError).status).toBe(400);
      expect((err as AppError).message).toContain("Khung ngày đã mở cho thuê");
    }

    expect(await db.booking.count({ where: { itemId: activeItemId } })).toBe(beforeCount);
    expect(await db.depositLedger.count()).toBe(beforeLedger);
    expect(await db.notification.count()).toBe(beforeNotifications);
    expect(await db.auditLog.count()).toBe(beforeAudits);
    const day3 = await db.calendarDay.findUnique({
      where: { itemId_date: { itemId: activeItemId, date: utcDate("2030-06-03") } },
    });
    expect(day3?.kind).toBe("FREE");
    expect(day3?.bookingId).toBeNull();
  });

  it("AC-005-05: tin ARCHIVED, SUSPENDED, không tồn tại hoặc chủ bị khóa trả ERR-USR-004 (404)", async () => {
    for (const targetItemId of [archivedItemId, suspendedItemId, lockedOwnerItemId, 999999]) {
      const err = await createBookingRequest(
        { id: renter1Id, role: "RENTER" },
        { itemId: targetItemId, startDate: "2030-06-01", endDate: "2030-06-01" },
        { db, todayUtc: TODAY },
      ).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ERR-USR-004");
      expect((err as AppError).status).toBe(404);
    }
  });

  it("AC-005-06: chủ thiết bị không thể tự đặt thuê thiết bị của chính mình (ERR-USR-022)", async () => {
    const ownerAsRenter = await db.user.create({
      data: {
        email: "dual@e2f1.test",
        passwordHash: "unused-hash",
        fullName: "Owner kiêm Renter",
        role: "RENTER",
      },
    });
    const ownItem = await db.item.create({
      data: {
        ownerId: ownerAsRenter.id,
        categoryId,
        title: "Đồ của chính mình",
        replacementValueVnd: 1_000_000,
        status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 100_000 }] },
        depositPolicy: { create: { percent: 20 } },
      },
    });
    await seedFreeDays(ownItem.id, ["2030-06-01"]);

    const err = await createBookingRequest(
      { id: ownerAsRenter.id, role: "RENTER" },
      { itemId: ownItem.id, startDate: "2030-06-01", endDate: "2030-06-01" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("ERR-USR-022");
    expect((err as AppError).status).toBe(400);
  });

  it("RBAC & tài khoản bị khóa: chặn guest, non-RENTER và RENTER isActive=false", async () => {
    const guestErr = await createBookingRequest(
      null,
      { itemId: activeItemId, startDate: "2030-06-10", endDate: "2030-06-10" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);
    expect((guestErr as AppError).code).toBe("ERR-SYS-003");

    const ownerErr = await createBookingRequest(
      { id: ownerId, role: "OWNER" },
      { itemId: activeItemId, startDate: "2030-06-10", endDate: "2030-06-10" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);
    expect((ownerErr as AppError).code).toBe("ERR-USR-008");

    const lockedErr = await createBookingRequest(
      { id: lockedRenterId, role: "RENTER" },
      { itemId: activeItemId, startDate: "2030-06-10", endDate: "2030-06-10" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);
    expect((lockedErr as AppError).code).toBe("ERR-USR-011");
  });

  it("AC-005-07: hai Renter đặt đồng thời cùng khung ngày chỉ tạo đúng 1 booking, bên thua bị từ chối", async () => {
    const results = await Promise.allSettled([
      createBookingRequest(
        { id: renter1Id, role: "RENTER" },
        { itemId: activeItemId, startDate: "2030-06-10", endDate: "2030-06-12" },
        { db, todayUtc: TODAY },
      ),
      createBookingRequest(
        { id: renter2Id, role: "RENTER" },
        { itemId: activeItemId, startDate: "2030-06-10", endDate: "2030-06-12" },
        { db, todayUtc: TODAY },
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winner = fulfilled[0].value;
    const loserErr = rejected[0].reason;
    expect(loserErr).toBeInstanceOf(AppError);
    expect(["ERR-SYS-002", "ERR-USR-001"]).toContain((loserErr as AppError).code);
    expect((loserErr as AppError).status).toBe(409);

    const reservedDays = await db.calendarDay.findMany({
      where: {
        itemId: activeItemId,
        date: { gte: utcDate("2030-06-10"), lte: utcDate("2030-06-12") },
      },
    });
    expect(reservedDays).toHaveLength(3);
    expect(reservedDays.every((d) => d.kind === "BOOKED" && d.bookingId === winner.id)).toBe(true);

    expect(await db.depositLedger.count({ where: { bookingId: winner.id } })).toBe(1);
    expect(await db.notification.count({ where: { bookingId: winner.id } })).toBe(1);
    expect(
      isConcurrencyConflict(
        new Prisma.PrismaClientKnownRequestError("Serialization failure", {
          code: "P2034",
          clientVersion: "6.16.0",
        }),
      ),
    ).toBe(true);
  });

  it("từ chối thời lượng chưa hỗ trợ với ERR-USR-005 (400), tách biệt với ERR-USR-004 (404) và không ghi dữ liệu", async () => {
    const limitedTierItem = await db.item.create({
      data: {
        ownerId, categoryId, title: "Thiết bị giới hạn 1-3 ngày",
        replacementValueVnd: 1_200_000, status: "ACTIVE",
        rateTiers: { create: [{ minDays: 1, maxDays: 3, pricePerDayVnd: 70_000 }] },
        depositPolicy: { create: { percent: 30 } },
      },
    });
    await seedFreeDays(limitedTierItem.id, ["2030-06-01", "2030-06-02", "2030-06-03", "2030-06-04"]);

    const err = await createBookingRequest(
      { id: renter1Id, role: "RENTER" },
      { itemId: limitedTierItem.id, startDate: "2030-06-01", endDate: "2030-06-04" },
      { db, todayUtc: TODAY },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("ERR-USR-005");
    expect((err as AppError).status).toBe(400);
    expect((err as AppError).message).toContain("Thời lượng thuê phù hợp bậc giá của thiết bị");
    expect(await db.booking.count({ where: { itemId: limitedTierItem.id } })).toBe(0);
    expect(await db.notification.count({ where: { itemId: limitedTierItem.id } })).toBe(0);
  });

  it("bỏ qua tổng tiền, cọc, trạng thái và renterId giả mạo từ client; server tự tính lại toàn bộ", async () => {
    await seedFreeDays(activeItemId, ["2030-06-25", "2030-06-26"]);

    const booking = await createBookingRequest(
      { id: renter1Id, role: "RENTER" },
      {
        itemId: activeItemId, startDate: "2030-06-25", endDate: "2030-06-26",
        totalVnd: 1, depositVnd: 0, voucherDiscountVnd: 999_999, status: "APPROVED", renterId: 999,
      },
      { db, todayUtc: TODAY },
    );

    expect(booking).toMatchObject({ status: "DEPOSIT_HELD", renterId: renter1Id, totalVnd: 1_200_000, depositVnd: 6_000_000 });
    const persisted = await db.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { ledgerEntries: true } });
    expect(persisted).toMatchObject({ status: "DEPOSIT_HELD", renterId: renter1Id, totalVnd: 1_200_000, depositVnd: 6_000_000 });
    expect(persisted.ledgerEntries[0]?.amountVnd).toBe(6_000_000);
  });

  it("Q3 & thuê trong ngày: chấp nhận startDate === endDate === TODAY (1 ngày) và không tạo NTF-004", async () => {
    await seedFreeDays(activeItemId, ["2030-06-28"]);

    const booking = await createBookingRequest(
      { id: renter1Id, role: "RENTER" },
      { itemId: activeItemId, startDate: "2030-06-28", endDate: "2030-06-28" },
      { db, todayUtc: "2030-06-28" },
    );

    expect(booking).toMatchObject({ days: 1, status: "DEPOSIT_HELD", totalVnd: 600_000 });
    const reserved = await db.calendarDay.findUniqueOrThrow({
      where: { itemId_date: { itemId: activeItemId, date: utcDate("2030-06-28") } },
    });
    expect(reserved).toMatchObject({ kind: "BOOKED", bookingId: booking.id });
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-001" } })).toBe(1);
  });

  it("AC-005-08: đổi giá và tỷ lệ cọc trên Item sau khi đặt không đổi snapshot của Booking và Ledger", async () => {
    const booking = await createBookingRequest(
      { id: renter1Id, role: "RENTER" },
      { itemId: activeItemId, startDate: "2030-06-15", endDate: "2030-06-16" },
      { db, todayUtc: TODAY },
    );

    await db.rateTier.updateMany({
      where: { itemId: activeItemId },
      data: { pricePerDayVnd: 999_000 },
    });
    await db.depositPolicy.update({
      where: { itemId: activeItemId },
      data: { percent: 50 },
    });

    const persisted = await db.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { ledgerEntries: true },
    });
    expect(persisted.totalVnd).toBe(1_200_000);
    expect(persisted.depositVnd).toBe(6_000_000);
    expect(persisted.ledgerEntries[0]?.amountVnd).toBe(6_000_000);
  });

  it("không ghi dòng DepositLedger khi DepositPolicy vắng mặt (depositVnd = 0)", async () => {
    const booking = await createBookingRequest(
      { id: renter2Id, role: "RENTER" },
      { itemId: zeroDepositItemId, startDate: "2030-06-01", endDate: "2030-06-02" },
      { db, todayUtc: TODAY },
    );

    expect(booking.status).toBe("DEPOSIT_HELD");
    expect(booking.depositVnd).toBe(0);
    expect(booking.heldDepositVnd).toBe(0);
    expect(await db.depositLedger.count({ where: { bookingId: booking.id } })).toBe(0);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-001" } })).toBe(1);
  });

  it("listRenterBookings chỉ trả về đơn thuê của chính Renter đang đăng nhập", async () => {
    const renter1Bookings = await listRenterBookings({ id: renter1Id, role: "RENTER" }, { db });
    const renter2Bookings = await listRenterBookings({ id: renter2Id, role: "RENTER" }, { db });

    expect(renter1Bookings.length).toBeGreaterThanOrEqual(2);
    expect(renter1Bookings.every((b) => b.renterId === renter1Id)).toBe(true);
    expect(renter2Bookings.length).toBeGreaterThanOrEqual(1);
    expect(renter2Bookings.every((b) => b.renterId === renter2Id)).toBe(true);
  });

  it("hai Renter đặt chồng ngày khi cả hai có voucher: chỉ 1 người thắng, người thua không mất voucher, không giữ cọc, không phát NTF-001", async () => {
    await seedFreeDays(activeItemId, ["2030-06-22"]);
    const src1 = await db.booking.create({
      data: { itemId: archivedItemId, renterId: renter1Id, startDate: utcDate("2030-05-01"), endDate: utcDate("2030-05-01"), status: "CANCELLED", totalVnd: 200_000, depositVnd: 1_500_000 },
    });
    const src2 = await db.booking.create({
      data: { itemId: suspendedItemId, renterId: renter2Id, startDate: utcDate("2030-05-02"), endDate: utcDate("2030-05-02"), status: "CANCELLED", totalVnd: 200_000, depositVnd: 1_500_000 },
    });
    const voucher1 = await db.rentalVoucher.create({ data: { code: `GL-TEST-${randomUUID().slice(0, 8)}`, recipientId: renter1Id, sourceBookingId: src1.id, discountPercent: 10 } });
    const voucher2 = await db.rentalVoucher.create({ data: { code: `GL-TEST-${randomUUID().slice(0, 8)}`, recipientId: renter2Id, sourceBookingId: src2.id, discountPercent: 10 } });

    const [beforeBookings, beforeLedgers, beforeNotifications, beforeAudits] = await Promise.all([
      db.booking.count(), db.depositLedger.count(), db.notification.count(),
      db.auditLog.count({ where: { action: "booking.create" } }),
    ]);

    const results = await Promise.allSettled([
      createBookingRequest({ id: renter1Id, role: "RENTER" }, { itemId: activeItemId, startDate: "2030-06-20", endDate: "2030-06-21", voucherId: voucher1.id }, { db, todayUtc: TODAY }),
      createBookingRequest({ id: renter2Id, role: "RENTER" }, { itemId: activeItemId, startDate: "2030-06-21", endDate: "2030-06-22", voucherId: voucher2.id }, { db, todayUtc: TODAY }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const winner = fulfilled[0].value;
    const loserErr = rejected[0].reason;
    expect(loserErr).toBeInstanceOf(AppError);
    expect(["ERR-SYS-002", "ERR-USR-001"]).toContain((loserErr as AppError).code);
    expect((loserErr as AppError).status).toBe(409);

    expect(await db.booking.count()).toBe(beforeBookings + 1);
    expect(await db.depositLedger.count()).toBe(beforeLedgers + 1);
    expect(await db.notification.count()).toBe(beforeNotifications + 1);
    expect(await db.auditLog.count({ where: { action: "booking.create" } })).toBe(beforeAudits + 1);

    const v1After = await db.rentalVoucher.findUniqueOrThrow({ where: { id: voucher1.id } });
    const v2After = await db.rentalVoucher.findUniqueOrThrow({ where: { id: voucher2.id } });
    const winnerVoucher = winner.renterId === renter1Id ? v1After : v2After;
    const loserVoucher = winner.renterId === renter1Id ? v2After : v1After;
    const loserFreeDate = winner.renterId === renter1Id ? "2030-06-22" : "2030-06-20";
    expect(winnerVoucher.redeemedBookingId).toBe(winner.id);
    expect(loserVoucher).toMatchObject({ redeemedBookingId: null, redeemedAt: null });
    const nonOverlapDay = await db.calendarDay.findUniqueOrThrow({
      where: { itemId_date: { itemId: activeItemId, date: utcDate(loserFreeDate) } },
    });
    expect(nonOverlapDay).toMatchObject({ kind: "FREE", bookingId: null });
  });
});
