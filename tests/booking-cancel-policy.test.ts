import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approveBookingRequest,
  cancelBookingBeforePickup,
  createBookingRequest,
} from "../src/server/services/booking.service";
import { AppError } from "../src/server/errors";
import { requireTestDatabaseUrl } from "./helpers/test-database";

// #295 (E4-F5-T3): mốc 48 giờ khi Renter hủy APPROVED, lý do hủy tùy chọn và
// chặn hủy sau khi nhận đồ mà không ghi dữ liệu. Áp dụng chính sách đang có hiệu
// lực (Q5; Q5-b chưa duyệt nên hủy ≤ 48h vẫn hoàn 0 tiền thuê mô phỏng).
const schema = `e4_f5_t3_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-08-01";
const HOUR_MS = 60 * 60 * 1000;

let admin: PrismaClient;
let db: PrismaClient;
let ownerId: number;
let renterId: number;
let itemId: number;

const utcDate = (dateStr: string) => new Date(`${dateStr}T00:00:00.000Z`);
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
  await db.policySetting.create({ data: { key: "deposit_cap_percent", value: "50" } });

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

  const category = await db.category.create({ data: { name: "Máy ảnh hủy đơn" } });
  itemId = (
    await db.item.create({
      data: {
        ownerId,
        categoryId: category.id,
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

describe("#295 · Renter hủy APPROVED quanh mốc 48 giờ (Q5)", () => {
  it.each([
    { label: "trước mốc (còn 48h + 1ms)", start: "2030-08-05", offsetMs: 48 * HOUR_MS + 1, within48h: false },
    { label: "đúng mốc (còn đúng 48h)", start: "2030-08-08", offsetMs: 48 * HOUR_MS, within48h: true },
    { label: "sau mốc (còn 47h59m59.999s)", start: "2030-08-11", offsetMs: 48 * HOUR_MS - 1, within48h: true },
    { label: "đã qua giờ nhận nhưng chưa PICKED_UP", start: "2030-08-14", offsetMs: -HOUR_MS, within48h: true },
  ])("$label", async ({ start, offsetMs, within48h }) => {
    const end = `2030-08-${String(Number(start.slice(8)) + 1).padStart(2, "0")}`;
    const created = await approvedBooking(start, end);
    const now = new Date(utcDate(start).getTime() - offsetMs);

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
      expect(result.warning).toContain("48 giờ");
      // Q5-b chưa duyệt: giữ hành vi hiện tại, không hoàn tiền thuê mô phỏng.
      expect(result.rentalRefundPolicyVnd).toBe(0);
      expect(refundAudit).toBeNull();
    } else {
      expect(result.warning).toBeNull();
      expect(result.rentalRefundPolicyVnd).toBe(created.totalVnd);
      expect(refundAudit?.detail).toMatchObject({ percent: 100, simulated: true });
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
