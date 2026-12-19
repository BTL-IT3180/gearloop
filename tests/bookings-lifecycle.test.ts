import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bookingRepository } from "../src/server/repositories/booking.repository";
import {
  approveBookingRequest,
  cancelBookingBeforePickup,
  createBookingRequest,
  listRenterBookings,
  listOwnerBookings,
  rejectBookingRequest,
} from "../src/server/services/booking.service";
import { AppError } from "../src/server/errors";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const schema = `e2_f3_f4_${randomUUID().replaceAll("-", "")}`;
const TODAY = "2030-07-01";

let admin: PrismaClient;
let db: PrismaClient;
let ownerId: number;
let otherOwnerId: number;
let renterId: number;
let otherRenterId: number;
let itemId: number;

function utcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

async function seedFreeDays(targetItemId: number, dates: readonly string[]) {
  await db.calendarDay.createMany({
    data: dates.map((d) => ({
      itemId: targetItemId,
      date: utcDate(d),
      kind: "FREE",
    })),
  });
}

async function expectFullRelease(bookingId: number, createdById: number, eventKey: string) {
  const entries = await db.depositLedger.findMany({
    where: { bookingId },
    orderBy: { id: "asc" },
  });
  expect(entries.map(({ type }) => type)).toEqual(["DEPOSIT_HELD", "RELEASE"]);
  const holds = entries.filter(({ type }) => type === "DEPOSIT_HELD");
  expect(holds).toHaveLength(1);
  const hold = holds[0];
  if (!hold) throw new Error("Expected one held deposit");

  const outflows = entries.filter(({ type }) => type !== "DEPOSIT_HELD");
  expect(outflows).toHaveLength(1);
  const outflow = outflows[0];
  if (!outflow) throw new Error("Expected one deposit outflow");
  expect(outflow).toMatchObject({
    type: "RELEASE",
    amountVnd: hold.amountVnd,
    eventKey,
    createdById,
  });
  expect(outflows.reduce((sum, entry) => sum + entry.amountVnd, 0))
    .toBeLessThanOrEqual(hold.amountVnd);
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
      email: "owner@lifecycle.test",
      passwordHash: "unused",
      fullName: "Chủ máy",
      role: "OWNER",
    },
  });
  ownerId = owner.id;

  const otherOwner = await db.user.create({
    data: {
      email: "other-owner@lifecycle.test",
      passwordHash: "unused",
      fullName: "Chủ khác",
      role: "OWNER",
    },
  });
  otherOwnerId = otherOwner.id;

  const renter = await db.user.create({
    data: {
      email: "renter@lifecycle.test",
      passwordHash: "unused",
      fullName: "Người thuê A",
      role: "RENTER",
    },
  });
  renterId = renter.id;

  const otherRenter = await db.user.create({
    data: {
      email: "other-renter@lifecycle.test",
      passwordHash: "unused",
      fullName: "Người thuê B",
      role: "RENTER",
    },
  });
  otherRenterId = otherRenter.id;

  const category = await db.category.create({
    data: { name: "Máy ảnh Lifecycle" },
  });

  const item = await db.item.create({
    data: {
      ownerId,
      categoryId: category.id,
      title: "Canon EOS R6",
      replacementValueVnd: 30_000_000,
      status: "ACTIVE",
      rateTiers: {
        create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500_000 }],
      },
      depositPolicy: { create: { percent: 30 } },
    },
  });
  itemId = item.id;

  await seedFreeDays(itemId, [
    "2030-07-01",
    "2030-07-02",
    "2030-07-05",
    "2030-07-06",
    "2030-07-10",
    "2030-07-11",
    "2030-07-15",
    "2030-07-16",
    "2030-07-18",
    "2030-07-19",
    "2030-07-20",
    "2030-07-21",
    "2030-07-22",
    "2030-07-23",
    "2030-07-25",
    "2030-07-26",
    "2030-07-27",
    "2030-07-28",
    "2030-07-29",
    "2030-07-30",
  ]);
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

describe("E2-F3 (US-007): Owner duyệt / từ chối yêu cầu thuê", () => {
  it("AC-007-01: Owner duyệt đơn DEPOSIT_HELD -> APPROVED, giữ cọc & lịch, ghi AuditLog và phát NTF-002", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-01", endDate: "2030-07-02" },
      { db, todayUtc: TODAY },
    );

    const ownerList = await listOwnerBookings({ id: ownerId, role: "OWNER" }, { db });
    expect(ownerList.some((b) => b.id === created.id)).toBe(true);

    const approved = await approveBookingRequest(
      { id: ownerId, role: "OWNER" },
      created.id,
      { db },
    );

    expect(approved.status).toBe("APPROVED");
    expect(approved.heldDepositVnd).toBe(9_000_000);
    expect(approved.refundedDepositVnd).toBe(0);

    const ledgers = await db.depositLedger.findMany({ where: { bookingId: created.id } });
    expect(ledgers).toHaveLength(1);
    expect(ledgers[0].type).toBe("DEPOSIT_HELD");

    const days = await db.calendarDay.findMany({
      where: { itemId, bookingId: created.id },
    });
    expect(days).toHaveLength(2);
    expect(days.every((d) => d.kind === "BOOKED")).toBe(true);

    const ntf = await db.notification.findFirst({
      where: { bookingId: created.id, code: "NTF-002", userId: renterId },
    });
    expect(ntf).not.toBeNull();
  });

  it("AC-007-02 / AC-009-03: Owner từ chối đơn DEPOSIT_HELD -> CANCELLED và RELEASE 100% cọc", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-05", endDate: "2030-07-06" },
      { db, todayUtc: TODAY },
    );

    const rejected = await rejectBookingRequest(
      { id: ownerId, role: "OWNER" },
      created.id,
      { reason: "Thiết bị đang bảo trì đột xuất" },
      { db },
    );

    expect(rejected.status).toBe("CANCELLED");
    expect(rejected.refundedDepositVnd).toBe(9_000_000);

    await expectFullRelease(created.id, ownerId, `booking:${created.id}:reject:release`);

    const days = await db.calendarDay.findMany({
      where: {
        itemId,
        date: { gte: utcDate("2030-07-05"), lte: utcDate("2030-07-06") },
      },
    });
    expect(days.every((d) => d.kind === "FREE" && d.bookingId === null)).toBe(true);

    const strike = await db.auditLog.findFirst({
      where: { action: "owner.cancellation_strike", detail: { path: ["bookingId"], equals: created.id } },
    });
    expect(strike).toBeNull();

    const ntf = await db.notification.findFirst({
      where: { bookingId: created.id, code: "NTF-003", userId: renterId },
    });
    expect(ntf).not.toBeNull();

    // Lịch đã giải phóng có thể đặt lại bình thường
    const rebooked = await createBookingRequest(
      { id: otherRenterId, role: "RENTER" },
      { itemId, startDate: "2030-07-05", endDate: "2030-07-06" },
      { db, todayUtc: TODAY },
    );
    expect(rebooked.status).toBe("DEPOSIT_HELD");
  });

  it("AC-007-03 & AC-007-05: chặn sai quyền (ERR-USR-008) và sai trạng thái (ERR-USR-009)", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-10", endDate: "2030-07-10" },
      { db, todayUtc: TODAY },
    );

    const byRenter = await approveBookingRequest(
      { id: renterId, role: "RENTER" },
      created.id,
      { db },
    ).catch((e: unknown) => e);
    expect((byRenter as AppError).code).toBe("ERR-USR-008");

    const byOtherOwner = await rejectBookingRequest(
      { id: otherOwnerId, role: "OWNER" },
      created.id,
      {},
      { db },
    ).catch((e: unknown) => e);
    expect((byOtherOwner as AppError).code).toBe("ERR-USR-008");

    await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });

    const approveAgain = await approveBookingRequest(
      { id: ownerId, role: "OWNER" },
      created.id,
      { db },
    ).catch((e: unknown) => e);
    expect((approveAgain as AppError).code).toBe("ERR-USR-009");
  });

  it("AC-007-06: race condition giữa Renter hủy và Owner duyệt cùng lúc chỉ 1 bên thành công", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-11", endDate: "2030-07-11" },
      { db, todayUtc: TODAY },
    );

    // Đồng bộ để cả hai transaction Serializable cùng đọc xong snapshot DEPOSIT_HELD trước khi UPDATE.
    const originalFind = bookingRepository.findBookingForDecision.bind(bookingRepository);
    let snapshotReads = 0;
    let releaseBarrier!: () => void;
    const bothReadSnapshot = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const spy = vi
      .spyOn(bookingRepository, "findBookingForDecision")
      .mockImplementation(async (tx, bookingId) => {
        const record = await originalFind(tx, bookingId);
        snapshotReads += 1;
        if (snapshotReads === 2) {
          releaseBarrier();
        }
        await bothReadSnapshot;
        return record;
      });

    let results: PromiseSettledResult<unknown>[];
    try {
      results = await Promise.allSettled([
        approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db }),
        cancelBookingBeforePickup({ id: renterId, role: "RENTER" }, created.id, {}, { db }),
      ]);
    } finally {
      spy.mockRestore();
    }

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(AppError);
    expect((rejected[0].reason as AppError).code).toBe("ERR-SYS-002");
    expect((rejected[0].reason as AppError).status).toBe(409);

    const persisted = await db.booking.findUniqueOrThrow({
      where: { id: created.id },
      include: { ledgerEntries: true, calendarDays: true },
    });
    const holds = persisted.ledgerEntries.filter(({ type }) => type === "DEPOSIT_HELD");
    const releaseEntries = persisted.ledgerEntries.filter((e) => e.type === "RELEASE");
    const outflowVnd = persisted.ledgerEntries
      .filter(({ type }) => type === "RELEASE" || type === "DEDUCT")
      .reduce((sum, entry) => sum + entry.amountVnd, 0);

    expect(holds).toHaveLength(1);
    expect(holds[0]?.amountVnd).toBe(9_000_000);
    expect(outflowVnd).toBeLessThanOrEqual(holds[0]?.amountVnd ?? 0);

    if (persisted.status === "APPROVED") {
      expect(persisted.ledgerEntries.map(({ type }) => type)).toEqual(["DEPOSIT_HELD"]);
      expect(releaseEntries).toHaveLength(0);
      expect(persisted.calendarDays).toHaveLength(1);
      expect(persisted.calendarDays[0]?.kind).toBe("BOOKED");
    } else {
      expect(persisted.status).toBe("CANCELLED");
      expect(persisted.ledgerEntries.map(({ type }) => type)).toEqual([
        "DEPOSIT_HELD",
        "RELEASE",
      ]);
      expect(releaseEntries).toHaveLength(1);
      expect(releaseEntries[0]?.amountVnd).toBe(9_000_000);
      expect(persisted.calendarDays).toHaveLength(0);
    }
  });

  it("hai quyết định đồng thời approve vs reject chỉ 1 bên thắng, 1 thông báo, 1 AuditLog và voucher/cọc nhất quán", async () => {
    await seedFreeDays(itemId, ["2030-08-01"]);
    const raceRenter = await db.user.create({
      data: { email: `race-renter-${randomUUID().slice(0, 8)}@lifecycle.test`, passwordHash: "unused", fullName: "Người thuê Race", role: "RENTER" },
    });
    const src = await db.booking.create({
      data: { itemId, renterId: raceRenter.id, startDate: utcDate("2030-07-01"), endDate: utcDate("2030-07-01"), status: "CANCELLED", totalVnd: 500_000, depositVnd: 9_000_000 },
    });
    const voucher = await db.rentalVoucher.create({
      data: { code: `GL-RACE-${randomUUID().slice(0, 8)}`, recipientId: raceRenter.id, sourceBookingId: src.id, discountPercent: 10 },
    });
    const created = await createBookingRequest(
      { id: raceRenter.id, role: "RENTER" },
      { itemId, startDate: "2030-08-01", endDate: "2030-08-01", voucherId: voucher.id },
      { db, todayUtc: TODAY },
    );
    expect(created.appliedVoucherCode).toBe(voucher.code);

    const originalFind = bookingRepository.findBookingForDecision.bind(bookingRepository);
    let reads = 0;
    let releaseBarrier!: () => void;
    const bothRead = new Promise<void>((r) => { releaseBarrier = r; });
    const spy = vi.spyOn(bookingRepository, "findBookingForDecision").mockImplementation(async (tx, id) => {
      const rec = await originalFind(tx, id);
      if (++reads === 2) releaseBarrier();
      await bothRead;
      return rec;
    });

    let results: PromiseSettledResult<unknown>[];
    try {
      results = await Promise.allSettled([
        approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db }),
        rejectBookingRequest({ id: ownerId, role: "OWNER" }, created.id, {}, { db }),
      ]);
    } finally {
      spy.mockRestore();
    }

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(["ERR-SYS-002", "ERR-USR-009"]).toContain((rejected[0].reason as AppError).code);
    expect((rejected[0].reason as AppError).status).toBe(409);

    const persisted = await db.booking.findUniqueOrThrow({ where: { id: created.id }, include: { ledgerEntries: true, calendarDays: true } });
    const voucherAfter = await db.rentalVoucher.findUniqueOrThrow({ where: { id: voucher.id } });
    const decisionNtfs = await db.notification.findMany({ where: { bookingId: created.id, code: { in: ["NTF-002", "NTF-003"] } } });
    const decisionAudits = await db.auditLog.findMany({ where: { entity: "Booking", entityId: String(created.id), action: { in: ["booking.approve", "booking.reject"] } } });
    expect(decisionNtfs).toHaveLength(1);
    expect(decisionAudits).toHaveLength(1);

    if (persisted.status === "APPROVED") {
      expect(persisted.ledgerEntries.map((e) => e.type)).toEqual(["DEPOSIT_HELD"]);
      expect(persisted.calendarDays[0]?.kind).toBe("BOOKED");
      expect(voucherAfter.redeemedBookingId).toBe(created.id);
      expect(decisionNtfs[0]?.code).toBe("NTF-002");
    } else {
      expect(persisted.status).toBe("CANCELLED");
      expect(persisted.ledgerEntries.map((e) => e.type)).toEqual(["DEPOSIT_HELD", "RELEASE"]);
      expect(persisted.calendarDays).toHaveLength(0);
      expect(voucherAfter.redeemedBookingId).toBeNull();
      expect(decisionNtfs[0]?.code).toBe("NTF-003");
    }
  });

  it("hai quyết định reject đồng thời chỉ RELEASE 1 lần, 1 NTF-003 và 1 AuditLog", async () => {
    await seedFreeDays(itemId, ["2030-08-03"]);
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-08-03", endDate: "2030-08-03" },
      { db, todayUtc: TODAY },
    );
    const originalFind = bookingRepository.findBookingForDecision.bind(bookingRepository);
    let reads = 0;
    let releaseBarrier!: () => void;
    const bothRead = new Promise<void>((r) => { releaseBarrier = r; });
    const spy = vi.spyOn(bookingRepository, "findBookingForDecision").mockImplementation(async (tx, id) => {
      const rec = await originalFind(tx, id);
      if (++reads === 2) releaseBarrier();
      await bothRead;
      return rec;
    });

    let results: PromiseSettledResult<unknown>[];
    try {
      results = await Promise.allSettled([
        rejectBookingRequest({ id: ownerId, role: "OWNER" }, created.id, {}, { db }),
        rejectBookingRequest({ id: ownerId, role: "OWNER" }, created.id, {}, { db }),
      ]);
    } finally {
      spy.mockRestore();
    }

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rej = results.filter((r) => r.status === "rejected");
    expect(rej).toHaveLength(1);
    expect(["ERR-SYS-002", "ERR-USR-009"]).toContain((rej[0].reason as AppError).code);
    await expectFullRelease(created.id, ownerId, `booking:${created.id}:reject:release`);
    expect(await db.notification.count({ where: { bookingId: created.id, code: "NTF-003" } })).toBe(1);
    expect(await db.auditLog.count({ where: { entity: "Booking", entityId: String(created.id), action: "booking.reject" } })).toBe(1);
  });
});

describe("E2-F4 (US-008): Hủy lượt thuê trước khi nhận đồ (Q5 + Q6)", () => {
  it("AC-008-01..03 (Q5): Renter hủy APPROVED trong vòng ≤48h nhận cảnh báo, không bị chặn, RELEASE 100% cọc", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-15", endDate: "2030-07-16" },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });

    // Còn 24 giờ trước ngày nhận 2030-07-15
    const nowWithin48h = new Date("2030-07-14T00:00:00.000Z");
    const cancelled = await cancelBookingBeforePickup(
      { id: renterId, role: "RENTER" },
      created.id,
      {},
      { db, now: nowWithin48h },
    );

    expect(cancelled.booking.status).toBe("CANCELLED");
    expect(cancelled.booking.refundedDepositVnd).toBe(9_000_000);
    expect(cancelled.rentalRefundPolicyVnd).toBe(500_000);
    expect(cancelled.booking.rentalRefundPolicyVnd).toBe(500_000);
    expect(cancelled.within48h).toBe(true);
    expect(cancelled.warning).toContain("48 giờ");
    expect(cancelled.ownerStrikeRecorded).toBe(false);
    await expectFullRelease(created.id, renterId, `booking:${created.id}:cancel:release`);

    const days = await db.calendarDay.findMany({
      where: {
        itemId,
        date: { gte: utcDate("2030-07-15"), lte: utcDate("2030-07-16") },
      },
    });
    expect(days.every((d) => d.kind === "FREE" && d.bookingId === null)).toBe(true);

    const ntf = await db.notification.findFirst({
      where: { bookingId: created.id, code: "NTF-005", userId: ownerId },
    });
    expect(ntf).not.toBeNull();
  });

  it("AC-009-05: Renter hủy CONFIRMED trên 48h trước giờ nhận thì RELEASE đủ HOLD", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-18", endDate: "2030-07-19" },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });

    const cancelled = await cancelBookingBeforePickup(
      { id: renterId, role: "RENTER" },
      created.id,
      {},
      { db, now: new Date("2030-07-15T00:00:00.000Z") },
    );

    expect(cancelled.booking.status).toBe("CANCELLED");
    expect(cancelled.booking.refundedDepositVnd).toBe(9_000_000);
    expect(cancelled.rentalRefundPolicyVnd).toBe(1_000_000);
    expect(cancelled.booking.rentalRefundPolicyVnd).toBe(1_000_000);
    expect(cancelled.warning).toBeNull();
    const rentRefundAudit = await db.auditLog.findFirst({
      where: {
        action: "booking.rent_refund_policy",
        entity: "Booking",
        entityId: String(created.id),
      },
    });
    expect(rentRefundAudit?.detail).toMatchObject({
      amountVnd: 1_000_000,
      percent: 100,
      simulated: true,
    });
    await expectFullRelease(created.id, renterId, `booking:${created.id}:cancel:release`);
  });

  it("does not cancel or release a partially spent HOLD", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-22", endDate: "2030-07-23" },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });
    await db.$transaction((tx) => appendDepositEntry(tx, {
      bookingId: created.id,
      type: "DEDUCT",
      amountVnd: 1,
      eventKey: `booking:${created.id}:unexpected-deduct`,
      reason: "Dữ liệu lệch cần đối soát",
      createdById: ownerId,
    }));

    await expect(cancelBookingBeforePickup(
      { id: renterId, role: "RENTER" },
      created.id,
      {},
      { db },
    )).rejects.toMatchObject({ code: "ERR-SYS-001" });

    const persisted = await db.booking.findUniqueOrThrow({
      where: { id: created.id },
      include: { ledgerEntries: true },
    });
    expect(persisted.status).toBe("APPROVED");
    expect(persisted.ledgerEntries.filter(({ type }) => type === "RELEASE")).toHaveLength(0);
    expect(persisted.ledgerEntries.filter(({ type }) => type === "DEDUCT")).toHaveLength(1);
  });

  it("AC-008-06 (Q6) / AC-009-07: Owner hủy đơn APPROVED -> CANCELLED, RELEASE 100% cọc, ghi AuditLog strike, phát NTF-006", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-20", endDate: "2030-07-21" },
      { db, todayUtc: TODAY },
    );
    await approveBookingRequest({ id: ownerId, role: "OWNER" }, created.id, { db });

    const cancelled = await cancelBookingBeforePickup(
      { id: ownerId, role: "OWNER" },
      created.id,
      { reason: "Chủ thiết bị có việc đột xuất" },
      { db },
    );

    expect(cancelled.booking.status).toBe("CANCELLED");
    expect(cancelled.booking.refundedDepositVnd).toBe(9_000_000);
    expect(cancelled.booking.rentalRefundPolicyVnd).toBe(1_000_000);
    expect(cancelled.booking.voucherDiscountVnd).toBe(0);
    expect(cancelled.ownerStrikeRecorded).toBe(true);
    expect(cancelled.voucherIssued).toBe(true);
    await expectFullRelease(created.id, ownerId, `booking:${created.id}:cancel:release`);

    const issuedVoucher = await db.rentalVoucher.findUniqueOrThrow({
      where: { sourceBookingId: created.id },
    });
    expect(issuedVoucher).toMatchObject({
      recipientId: renterId,
      discountPercent: 10,
      redeemedBookingId: null,
    });
    expect(issuedVoucher.code).toMatch(/^GL-[A-F0-9]{32}$/);
    const renterBookings = await listRenterBookings(
      { id: renterId, role: "RENTER" },
      { db },
    );
    expect(
      renterBookings.find(({ id }) => id === created.id)?.issuedVoucher,
    ).toEqual({
      code: issuedVoucher.code,
      discountPercent: 10,
      redeemedBookingId: null,
    });
    const ownerBookings = await listOwnerBookings(
      { id: ownerId, role: "OWNER" },
      { db },
    );
    expect(
      ownerBookings.find(({ id }) => id === created.id)?.issuedVoucher,
    ).toBeNull();
    expect(
      await db.booking.findUniqueOrThrow({ where: { id: created.id } }),
    ).toMatchObject({
      rentalRefundPolicyVnd: 1_000_000,
      voucherDiscountVnd: 0,
    });

    const unrelatedRenterBooking = await createBookingRequest(
      { id: otherRenterId, role: "RENTER" },
      { itemId, startDate: "2030-07-29", endDate: "2030-07-30" },
      { db, todayUtc: TODAY },
    );
    expect(unrelatedRenterBooking.totalVnd).toBe(1_000_000);
    expect(unrelatedRenterBooking.voucherDiscountVnd).toBe(0);
    expect(unrelatedRenterBooking.appliedVoucherCode).toBeNull();

    const strikeLog = await db.auditLog.findFirst({
      where: {
        actorId: ownerId,
        action: "owner.cancellation_strike",
        entity: "User",
        entityId: String(ownerId),
      },
    });
    expect(strikeLog).not.toBeNull();

    const ntf = await db.notification.findFirst({
      where: { bookingId: created.id, code: "NTF-006", userId: renterId },
    });
    expect(ntf).not.toBeNull();

    const nextBooking = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-27", endDate: "2030-07-28", voucherId: issuedVoucher.id },
      { db, todayUtc: TODAY },
    );
    expect(nextBooking.totalVnd).toBe(900_000);
    expect(nextBooking.voucherDiscountVnd).toBe(100_000);
    expect(nextBooking.appliedVoucherCode).toBe(issuedVoucher.code);

    const redeemedVoucher = await db.rentalVoucher.findUniqueOrThrow({
      where: { id: issuedVoucher.id },
    });
    expect(redeemedVoucher.redeemedBookingId).toBe(nextBooking.id);

    await rejectBookingRequest(
      { id: ownerId, role: "OWNER" },
      nextBooking.id,
      {},
      { db },
    );
    const restoredVoucher = await db.rentalVoucher.findUniqueOrThrow({
      where: { id: issuedVoucher.id },
    });
    expect(restoredVoucher.redeemedBookingId).toBeNull();
    expect(restoredVoucher.redeemedAt).toBeNull();
  });

  it("AC-008-04 & AC-008-05: chặn người khác hủy (ERR-USR-008) và chặn hủy sau PICKED_UP (ERR-USR-007)", async () => {
    const created = await createBookingRequest(
      { id: renterId, role: "RENTER" },
      { itemId, startDate: "2030-07-25", endDate: "2030-07-26" },
      { db, todayUtc: TODAY },
    );

    const byOtherRenter = await cancelBookingBeforePickup(
      { id: otherRenterId, role: "RENTER" },
      created.id,
      {},
      { db },
    ).catch((e: unknown) => e);
    expect((byOtherRenter as AppError).code).toBe("ERR-USR-008");

    await db.booking.update({
      where: { id: created.id },
      data: { status: "PICKED_UP" },
    });

    const afterPickup = await cancelBookingBeforePickup(
      { id: renterId, role: "RENTER" },
      created.id,
      {},
      { db },
    ).catch((e: unknown) => e);
    expect((afterPickup as AppError).code).toBe("ERR-USR-007");
    expect((afterPickup as AppError).status).toBe(409);
  });
});
