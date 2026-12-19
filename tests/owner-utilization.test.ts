import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../src/server/errors";
import { getOwnerUtilizationAnalytics } from "../src/server/services/owner-utilization.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e4_f11_t2_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-12-19";

let admin: PrismaClient;
let db: PrismaClient;
let ownerAId: number;
let ownerBId: number;
let renterId: number;
let adminId: number;
let lockedOwnerId: number;
let item50PercentId: number;
let itemNaId: number;
let ownerBItemId: number;
let paginationOwnerId: number;

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);
  const scopedUrl = url.toString();

  const migration = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: scopedUrl }, encoding: "utf8" },
  );
  if (migration.status !== 0) {
    throw new Error(`migrate deploy failed: ${migration.stderr || migration.stdout}`);
  }

  db = new PrismaClient({ datasources: { db: { url: scopedUrl } } });

  const [ownerA, ownerB, renter, adminUser, lockedOwner, paginationOwner] =
    await Promise.all([
      db.user.create({
        data: { email: "ownera@util.test", passwordHash: "x", fullName: "Owner A", role: "OWNER" },
      }),
      db.user.create({
        data: { email: "ownerb@util.test", passwordHash: "x", fullName: "Owner B", role: "OWNER" },
      }),
      db.user.create({
        data: { email: "renter@util.test", passwordHash: "x", fullName: "Secret Renter Name", role: "RENTER" },
      }),
      db.user.create({
        data: { email: "admin@util.test", passwordHash: "x", fullName: "Admin", role: "ADMIN" },
      }),
      db.user.create({
        data: {
          email: "locked@util.test",
          passwordHash: "x",
          fullName: "Locked Owner",
          role: "OWNER",
          isActive: false,
        },
      }),
      db.user.create({
        data: { email: "pag@util.test", passwordHash: "x", fullName: "Pagination Owner", role: "OWNER" },
      }),
    ]);

  ownerAId = ownerA.id;
  ownerBId = ownerB.id;
  renterId = renter.id;
  adminId = adminUser.id;
  lockedOwnerId = lockedOwner.id;
  paginationOwnerId = paginationOwner.id;

  const category = await db.category.create({ data: { name: "Analytics Category" } });

  // Item 1 (Owner A): trong 2030-12-10..2030-12-16 (7 ngày) có:
  // 2 BOOKED (10, 11), 2 FREE (12, 13), 1 BLOCKED (14), và 2 ngày thiếu dữ liệu (15, 16) -> 2 / (2+2) = 50%
  const item50 = await db.item.create({
    data: {
      ownerId: ownerAId,
      categoryId: category.id,
      title: "Sony A7 III (50%)",
      replacementValueVnd: 10_000_000,
    },
  });
  item50PercentId = item50.id;

  const booking = await db.booking.create({
    data: {
      itemId: item50PercentId,
      renterId,
      startDate: utcDate("2030-12-10"),
      endDate: utcDate("2030-12-11"),
      status: "APPROVED",
      totalVnd: 400_000,
      depositVnd: 3_000_000,
    },
  });
  await db.calendarDay.createMany({
    data: [
      { itemId: item50PercentId, date: utcDate("2030-12-10"), kind: "BOOKED", bookingId: booking.id },
      { itemId: item50PercentId, date: utcDate("2030-12-11"), kind: "BOOKED", bookingId: booking.id },
      { itemId: item50PercentId, date: utcDate("2030-12-12"), kind: "FREE" },
      { itemId: item50PercentId, date: utcDate("2030-12-13"), kind: "FREE" },
      { itemId: item50PercentId, date: utcDate("2030-12-14"), kind: "BLOCKED" },
      // Ngoài khoảng lọc (2030-09-21 — đúng mốc 90 ngày)
      { itemId: item50PercentId, date: utcDate("2030-09-21"), kind: "FREE" },
    ],
  });

  // Item 2 (Owner A): chỉ có BLOCKED và ngày thiếu dữ liệu -> mẫu số 0 -> N/A
  const itemNa = await db.item.create({
    data: {
      ownerId: ownerAId,
      categoryId: category.id,
      title: "Bếp du lịch (N/A)",
      replacementValueVnd: 1_000_000,
    },
  });
  itemNaId = itemNa.id;
  await db.calendarDay.createMany({
    data: [
      { itemId: itemNaId, date: utcDate("2030-12-10"), kind: "BLOCKED" },
      { itemId: itemNaId, date: utcDate("2030-12-11"), kind: "BLOCKED" },
    ],
  });

  // Item thuộc Owner B
  const itemB = await db.item.create({
    data: {
      ownerId: ownerBId,
      categoryId: category.id,
      title: "Thiết bị của Owner B",
      replacementValueVnd: 5_000_000,
    },
  });
  ownerBItemId = itemB.id;

  // 55 món đồ cho Pagination Owner để kiểm thử giới hạn 50 món/trang
  await db.item.createMany({
    data: Array.from({ length: 55 }, (_, index) => ({
      ownerId: paginationOwnerId,
      categoryId: category.id,
      title: `Thiết bị phân trang #${String(index + 1).padStart(2, "0")}`,
      replacementValueVnd: 1_000_000,
    })),
  });
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

describe("E4-F11-T2 (#318): API thống kê mức độ sử dụng đồ trên PostgreSQL", () => {
  it("tính đúng 50% (bỏ qua BLOCKED & ngày thiếu), N/A khi mẫu số 0 và không lộ dữ liệu người thuê", async () => {
    const result = await getOwnerUtilizationAnalytics(
      { id: ownerAId, role: "OWNER" },
      { from: "2030-12-10", to: "2030-12-16" },
      { db, todayUtc: TODAY },
    );

    expect(result.range).toEqual({ from: "2030-12-10", to: "2030-12-16" });
    expect(result.pagination).toEqual({ page: 1, limit: 20, totalItems: 2, totalPages: 1 });
    expect(result.items).toEqual([
      {
        itemId: item50PercentId,
        title: "Sony A7 III (50%)",
        status: "ACTIVE",
        bookedDays: 2,
        freeDays: 2,
        blockedDays: 1,
        utilizationPercent: 50,
        utilizationLabel: "50%",
      },
      {
        itemId: itemNaId,
        title: "Bếp du lịch (N/A)",
        status: "ACTIVE",
        bookedDays: 0,
        freeDays: 0,
        blockedDays: 2,
        utilizationPercent: null,
        utilizationLabel: "N/A",
      },
    ]);

    // Tuyệt đối không lộ bất kỳ trường hoặc dữ liệu nào của người thuê / đơn thuê
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("Secret Renter Name");
    expect(serialized).not.toContain("renter@util.test");
    expect(serialized).not.toContain("renterId");
    expect(serialized).not.toContain("bookingId");
    for (const row of result.items) {
      expect(Object.keys(row).sort()).toEqual([
        "blockedDays",
        "bookedDays",
        "freeDays",
        "itemId",
        "status",
        "title",
        "utilizationLabel",
        "utilizationPercent",
      ]);
    }
  });

  it("chấp nhận khoảng đúng 90 ngày và phân trang 50 món/trang ổn định không trùng lặp", async () => {
    const exact90 = await getOwnerUtilizationAnalytics(
      { id: ownerAId, role: "OWNER" },
      { from: "2030-09-21", to: TODAY, itemId: String(item50PercentId) },
      { db, todayUtc: TODAY },
    );
    expect(exact90.items).toHaveLength(1);
    // 2 BOOKED + 3 FREE (gồm 2030-09-21) -> 2/5 = 40%
    expect(exact90.items[0]).toMatchObject({
      bookedDays: 2,
      freeDays: 3,
      blockedDays: 1,
      utilizationPercent: 40,
      utilizationLabel: "40%",
    });

    const page1 = await getOwnerUtilizationAnalytics(
      { id: paginationOwnerId, role: "OWNER" },
      { from: "2030-12-10", to: TODAY, page: "1", limit: "50" },
      { db, todayUtc: TODAY },
    );
    const page2 = await getOwnerUtilizationAnalytics(
      { id: paginationOwnerId, role: "OWNER" },
      { from: "2030-12-10", to: TODAY, page: "2", limit: "50" },
      { db, todayUtc: TODAY },
    );
    expect(page1.pagination).toEqual({ page: 1, limit: 50, totalItems: 55, totalPages: 2 });
    expect(page1.items).toHaveLength(50);
    expect(page2.items).toHaveLength(5);
    const allIds = [...page1.items, ...page2.items].map((r) => r.itemId);
    expect(new Set(allIds).size).toBe(55);
    expect(allIds).toEqual([...allIds].sort((a, b) => a - b));
  });

  it("từ chối itemId của chủ khác (ERR-USR-004), sai vai trò (ERR-USR-008), tài khoản khóa (ERR-USR-011) và khoảng ngày sai", async () => {
    await expect(
      getOwnerUtilizationAnalytics(
        { id: ownerAId, role: "OWNER" },
        { from: "2030-12-10", to: TODAY, itemId: String(ownerBItemId) },
        { db, todayUtc: TODAY },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

    for (const badActor of [
      { id: renterId, role: "RENTER" as const },
      { id: adminId, role: "ADMIN" as const },
    ]) {
      const err = await getOwnerUtilizationAnalytics(
        badActor,
        { from: "2030-12-10", to: TODAY },
        { db, todayUtc: TODAY },
      ).catch((e) => e);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ERR-USR-008");
      expect((err as AppError).status).toBe(403);
    }

    await expect(
      getOwnerUtilizationAnalytics(
        { id: lockedOwnerId, role: "OWNER" },
        { from: "2030-12-10", to: TODAY },
        { db, todayUtc: TODAY },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-011", status: 403 });

    await expect(
      getOwnerUtilizationAnalytics(
        { id: ownerAId, role: "OWNER" },
        { from: "2030-12-18", to: "2030-12-10" },
        { db, todayUtc: TODAY },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-003", status: 400 });

    await expect(
      getOwnerUtilizationAnalytics(
        { id: ownerAId, role: "OWNER" },
        { from: "2030-09-20", to: TODAY },
        { db, todayUtc: TODAY },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });
});
