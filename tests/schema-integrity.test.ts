import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendDepositEntry } from "../src/server/services/deposit-ledger.service";
import {
  listUserDepositHistory,
  settleDueDeposits,
} from "../src/server/services/deposit-history.service";
import { getBookingHandoverDetail } from "../src/server/services/condition-report.service";
import { AppError } from "../src/server/errors";
import { rowLockRepository } from "../src/server/repositories/row-lock.repository";
import { requireTestDatabaseUrl } from "./helpers/test-database";
import { openClaim, resolveClaim, startClaimReview } from "../src/server/services/claim-review.service";

// Each suite owns a disposable schema: no seed/reset/delete of shared data.
const schema = `e0_f1_t3_${randomUUID().replaceAll("-", "")}`;
let admin: PrismaClient;
let db: PrismaClient;
let itemId: number;
let otherItemId: number;
let renterId: number;
const startDate = new Date("2030-01-01T00:00:00Z");
const endDate = new Date("2030-01-03T00:00:00Z");

beforeAll(async () => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  url.searchParams.set("schema", schema);
  const migration = spawnSync(process.execPath, [
    "node_modules/prisma/build/index.js", "migrate", "deploy",
  ], { env: { ...process.env, DATABASE_URL: url.toString() }, encoding: "utf8" });
  if (migration.status !== 0) throw new Error("Cannot deploy migrations to isolated test schema");
  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  const owner = await db.user.create({ data: {
    email: "owner@integrity.test", passwordHash: "unused-test-hash", fullName: "Owner", role: "OWNER",
  } });
  const renter = await db.user.create({ data: {
    email: "renter@integrity.test", passwordHash: "unused-test-hash", fullName: "Renter", role: "RENTER",
  } });
  renterId = renter.id;
  const category = await db.category.create({ data: { name: "Integrity tests" } });
  const data = { ownerId: owner.id, categoryId: category.id, replacementValueVnd: 10_000 };
  itemId = (await db.item.create({ data: { ...data, title: "Item A" } })).id;
  otherItemId = (await db.item.create({ data: { ...data, title: "Item B" } })).id;
}, 30_000);

afterAll(async () => {
  await db?.$disconnect();
  if (admin) {
    // Only this suite's generated schema, after the database/host guard above.
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

async function rollbackTest(run: (tx: Prisma.TransactionClient) => Promise<void>) {
  const rollback = new Error("rollback test fixture");
  try {
    await db.$transaction(async (tx) => {
      await run(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

function createBooking(client: Prisma.TransactionClient | PrismaClient,
  changes: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
  return client.booking.create({ data: {
    itemId, renterId, startDate, endDate, totalVnd: 3_000, depositVnd: 1_000,
    ...changes,
  } });
}

function entry(bookingId: number, type: Prisma.DepositLedgerCreateManyInput["type"],
  amountVnd: number, eventKey: string = randomUUID()) {
  return { bookingId, type, amountVnd, eventKey, reason: "Schema integrity test" };
}

// Observe the actual PostgreSQL lock before committing the first writer. A
// trigger without serialization must fail this test, even if it rejects tx2 later.
async function contendWithLock(
  firstWrite: (tx: Prisma.TransactionClient) => Promise<unknown>,
  secondWrite: (tx: Prisma.TransactionClient) => Promise<unknown>,
  isolationLevel: Prisma.TransactionIsolationLevel,
) {
  let firstStarted!: (pid: number) => void;
  let secondStarted!: (pid: number) => void;
  let releaseFirst!: () => void;
  const firstReady = new Promise<number>((resolve) => { firstStarted = resolve; });
  const secondReady = new Promise<number>((resolve) => { secondStarted = resolve; });
  const released = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const first = db.$transaction(async (tx) => {
    const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
    await firstWrite(tx);
    firstStarted(pid);
    await released;
  }, { isolationLevel, timeout: 10_000 });
  let second: Promise<unknown> | undefined;
  let outcomes: PromiseSettledResult<unknown>[] = [];
  try {
    const firstPid = await Promise.race([firstReady, first.then(() => { throw new Error("First writer ended before barrier"); })]);
    second = db.$transaction(async (tx) => {
      const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      secondStarted(pid);
      return secondWrite(tx);
    }, { isolationLevel, timeout: 10_000 });
    const secondPid = await Promise.race([secondReady, second.then(() => { throw new Error("Second writer ended before barrier"); })]);
    await expect.poll(async () => {
      const [{ blocked }] = await db.$queryRaw<{ blocked: boolean }[]>`
        SELECT ${firstPid}::int = ANY(pg_blocking_pids(${secondPid}::int)) AS blocked`;
      return blocked;
    }, { timeout: 3_000, interval: 25 }).toBe(true);
  } finally {
    releaseFirst();
    outcomes = await Promise.allSettled(second ? [first, second] : [first]);
  }
  expect(outcomes[0]).toMatchObject({ status: "fulfilled" });
  return outcomes[1];
}

describe("CalendarDay booking relationship", () => {
  it.each([Prisma.TransactionIsolationLevel.ReadCommitted, Prisma.TransactionIsolationLevel.RepeatableRead])(
    "rejects shortening a booking after a concurrent calendar insert: %s", async (isolationLevel) => {
      const booking = await createBooking(db);
      let snapshotReady!: () => void;
      let continueUpdate!: () => void;
      const ready = new Promise<void>((resolve) => { snapshotReady = resolve; });
      const inserted = new Promise<void>((resolve) => { continueUpdate = resolve; });
      const update = db.$transaction(async (tx) => {
        await tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
        snapshotReady();
        await inserted;
        return tx.booking.update({ where: { id: booking.id }, data: { endDate: startDate } });
      }, { isolationLevel, timeout: 10_000 });
      const outcome = update.then(
        () => ({ status: "fulfilled" as const }),
        (reason: unknown) => ({ status: "rejected" as const, reason }),
      );
      try {
        try {
          await Promise.race([ready, outcome.then(() => { throw new Error("Updater ended before snapshot barrier"); })]);
          await db.calendarDay.create({ data: { itemId, date: endDate, kind: "BOOKED", bookingId: booking.id } });
        } finally { continueUpdate(); }
        const reason = isolationLevel === Prisma.TransactionIsolationLevel.RepeatableRead
          ? { code: "P2034" } : { message: expect.stringMatching(/PostgresError \{ code: "23514"/) };
        await expect(outcome).resolves.toMatchObject({ status: "rejected", reason });
        expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).endDate).toEqual(endDate);
      } finally {
        continueUpdate();
        await outcome;
        // A failed assertion must not leave dates behind and break later cases.
        await db.calendarDay.deleteMany({ where: { bookingId: booking.id } });
      }
    },
  );

  it("accepts FREE/BLOCKED without booking and BOOKED within the matching booking", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await tx.calendarDay.createMany({ data: [
        { itemId, date: startDate, kind: "FREE" },
        { itemId, date: new Date("2030-01-02"), kind: "BLOCKED" },
        { itemId, date: endDate, kind: "BOOKED", bookingId: booking.id },
      ] });
      expect(await tx.calendarDay.count()).toBe(3);
    });
  });

  it.each([
    { kind: "BOOKED" as const, linked: false, other: false, outside: false },
    { kind: "FREE" as const, linked: true, other: false, outside: false },
    { kind: "BLOCKED" as const, linked: true, other: false, outside: false },
    { kind: "BOOKED" as const, linked: true, other: true, outside: false },
    { kind: "BOOKED" as const, linked: true, other: false, outside: true },
  ])("rejects inconsistent calendar data: %j", async ({ kind, linked, other, outside }) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await expect(tx.calendarDay.create({ data: {
        itemId: other ? otherItemId : itemId, kind,
        date: outside ? new Date("2030-01-04") : startDate,
        bookingId: linked ? booking.id : null,
      } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each(["item", "start", "end"])("rejects a parent %s change invalidating linked days", async (field) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await tx.calendarDay.create({ data: { itemId, date: endDate, kind: "BOOKED", bookingId: booking.id } });
      const data = field === "item" ? { itemId: otherItemId }
        : field === "start" ? { startDate: new Date("2030-01-04") } : { endDate: startDate };
      await expect(tx.booking.update({ where: { id: booking.id }, data })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("requires clearing bookingId when freeing an occupied day", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      const day = await tx.calendarDay.create({ data: { itemId, date: startDate, kind: "FREE" } });
      await tx.calendarDay.update({ where: { id: day.id }, data: { kind: "BOOKED", bookingId: booking.id } });
      await expect(tx.calendarDay.update({ where: { id: day.id }, data: { kind: "FREE" } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });
});

describe("DepositLedger invariants", () => {
  it("records DEPOSIT_HELD before approval and supports a split settlement", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      expect(booking.status).toBe("REQUESTED");
      await tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
      const held = await tx.booking.update({ where: { id: booking.id }, data: { status: "DEPOSIT_HELD" } });
      expect(held.status).toBe("DEPOSIT_HELD");
      const event = randomUUID();
      await tx.depositLedger.create({ data: entry(booking.id, "DEDUCT", 300, event) });
      await tx.depositLedger.create({ data: entry(booking.id, "RELEASE", 700, event) });
      const rows = await tx.depositLedger.findMany({ where: { bookingId: booking.id } });
      const balance = rows.reduce((sum, row) => sum + (row.type === "DEPOSIT_HELD" ? row.amountVnd : -row.amountVnd), 0);
      expect(balance).toBe(0);
    });
  });

  it.each([0, -1, 999])("rejects invalid initial deposit %i", async (amount) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await expect(tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", amount) })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each(["RELEASE", "DEDUCT", "VOID"] as const)("rejects %s without a held deposit", async (type) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await expect(tx.depositLedger.create({ data: entry(booking.id, type, 1) })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("rejects a second initial deposit with a different event key", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
      await expect(tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each(["zero", "negative", "blank-key", "partial-void", "overdraw", "duplicate", "update", "delete", "snapshot"])(
    "rejects %s after holding a deposit", async (operation) => {
      await rollbackTest(async (tx) => {
        const booking = await createBooking(tx);
        const held = await tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
        let write: Promise<unknown>;
        switch (operation) {
          case "zero": write = tx.depositLedger.create({ data: entry(booking.id, "RELEASE", 0) }); break;
          case "negative": write = tx.depositLedger.create({ data: entry(booking.id, "RELEASE", -1) }); break;
          case "blank-key": write = tx.depositLedger.create({ data: entry(booking.id, "RELEASE", 1, " ") }); break;
          case "partial-void": write = tx.depositLedger.create({ data: entry(booking.id, "VOID", 100) }); break;
          case "overdraw":
            await tx.depositLedger.create({ data: entry(booking.id, "DEDUCT", 600) });
            write = tx.depositLedger.create({ data: entry(booking.id, "RELEASE", 500) }); break;
          case "duplicate": {
            const release = entry(booking.id, "RELEASE", 100);
            await tx.depositLedger.create({ data: release });
            write = tx.depositLedger.create({ data: release }); break;
          }
          case "update": write = tx.depositLedger.update({ where: { id: held.id }, data: { amountVnd: 500 } }); break;
          case "delete": write = tx.depositLedger.delete({ where: { id: held.id } }); break;
          default: write = tx.booking.update({ where: { id: booking.id }, data: { depositVnd: 2_000 } });
        }
        if (operation === "duplicate") {
          await expect(write).rejects.toMatchObject({ code: "P2002" });
        } else {
          await expect(write).rejects.toThrow(/PostgresError \{ code: "23514"/);
        }
      });
    },
  );

  it("VOID clears the balance and cannot be followed by RELEASE", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await tx.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
      await tx.depositLedger.create({ data: entry(booking.id, "VOID", 1_000) });
      await expect(tx.depositLedger.create({ data: entry(booking.id, "RELEASE", 1) })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each([
    { mode: "same-event", isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    { mode: "different-events", isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    { mode: "same-event", isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    { mode: "different-events", isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  ])("serializes simultaneous releases: $mode / $isolationLevel", async ({ mode, isolationLevel }) => {
    const booking = await createBooking(db);
    await db.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
    const first = entry(booking.id, "RELEASE", mode === "same-event" ? 300 : 700);
    const second = { ...first, eventKey: mode === "same-event" ? first.eventKey : randomUUID() };
    const insert = (tx: Prisma.TransactionClient, data: typeof first) => tx.$executeRaw`
      INSERT INTO "DepositLedger" ("bookingId", type, "amountVnd", "eventKey", reason)
      VALUES (${data.bookingId}, 'RELEASE', ${data.amountVnd}, ${data.eventKey}, ${data.reason})`;
    const result = await contendWithLock((tx) => insert(tx, first), (tx) => insert(tx, second), isolationLevel);
    const sqlState = isolationLevel === Prisma.TransactionIsolationLevel.RepeatableRead
      ? "40001" : mode === "same-event" ? "23505" : "23514";
    expect(result).toMatchObject({ status: "rejected", reason: { code: "P2010", meta: { code: sqlState } } });
    expect(await db.depositLedger.count({ where: { bookingId: booking.id, type: "RELEASE" } })).toBe(1);
  });
});

describe("automatic deposit release locking", () => {
  async function dueBooking() {
    const booking = await createBooking(db, { status: "RETURNED" });
    if (!booking.returnedAt) throw new Error("Expected database return timestamp");
    await db.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });
    const dueAt = new Date(booking.returnedAt.getTime() + 48 * 60 * 60 * 1_000);
    return { booking, dueAt };
  }

  async function claimableBooking() {
    const { booking, dueAt } = await dueBooking();
    const item = await db.item.findUniqueOrThrow({
      where: { id: booking.itemId },
      select: { ownerId: true, categoryId: true },
    });
    const checklist = await db.checklistTemplateItem.create({
      data: { categoryId: item.categoryId, label: "Lens intact", required: true },
    });
    const pickup = await db.conditionReport.create({
      data: { bookingId: booking.id, reporterId: renterId, phase: "PICKUP" },
    });
    const returned = await db.conditionReport.create({
      data: { bookingId: booking.id, reporterId: item.ownerId, phase: "RETURN" },
    });
    const returnEntry = await db.conditionReportEntry.create({
      data: {
        reportId: returned.id,
        checklistItemId: checklist.id,
        labelSnapshot: checklist.label,
        requiredSnapshot: checklist.required,
        state: "NOT_OK",
        note: "New scratch",
      },
    });
    await db.conditionReportEntry.create({
      data: {
        reportId: pickup.id,
        checklistItemId: checklist.id,
        labelSnapshot: checklist.label,
        requiredSnapshot: checklist.required,
        state: "OK",
      },
    });
    return { booking, dueAt, ownerId: item.ownerId, returnEntryId: returnEntry.id };
  }

  async function adjudicateDeposit(tx: Prisma.TransactionClient, bookingId: number, eventKey: string) {
    const scope = await rowLockRepository.findBookingLockScope(tx, bookingId);
    if (!scope) throw new AppError("ERR-SYS-002");
    const { booking } = await rowLockRepository.lockBookingHierarchy(tx, scope, "UPDATE");
    if (booking?.status !== "RETURNED") throw new AppError("ERR-SYS-002");

    await appendDepositEntry(tx, {
      bookingId,
      type: "DEDUCT",
      amountVnd: 400,
      eventKey,
      reason: "Admin adjudication",
      createdById: null,
    });
    await appendDepositEntry(tx, {
      bookingId,
      type: "RELEASE",
      amountVnd: 600,
      eventKey,
      reason: "Admin adjudication",
      createdById: null,
    });
    await tx.booking.update({ where: { id: bookingId }, data: { status: "RESOLVED" } });
  }

  it("rejects adjudication after automatic release wins the booking lock", async () => {
    const { booking, dueAt } = await dueBooking();
    let firstResult: { examinedCount: number; settledCount: number } | undefined;
    const second = await contendWithLock(
      async (tx) => {
        firstResult = await settleDueDeposits({ now: dueAt, tx });
      },
      (tx) => adjudicateDeposit(tx, booking.id, `claim:${booking.id}:adjudication`),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(firstResult).toEqual({ examinedCount: 1, settledCount: 1 });
    expect(second).toMatchObject({ status: "rejected", reason: { code: "ERR-SYS-002" } });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "CLOSED" });
    expect(await db.depositLedger.count({ where: { bookingId: booking.id, type: "RELEASE" } })).toBe(1);
    expect(await db.depositLedger.count({ where: { bookingId: booking.id, type: "DEDUCT" } })).toBe(0);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-009" } })).toBe(2);
  });

  it("rejects automatic release when an admin adjudication wins the booking lock", async () => {
    const { booking, dueAt } = await dueBooking();
    const second = await contendWithLock(
      (tx) => adjudicateDeposit(tx, booking.id, `claim:${booking.id}:adjudication`),
      (tx) => settleDueDeposits({ now: dueAt, tx }),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(second).toMatchObject({
      status: "fulfilled",
      value: { examinedCount: 1, settledCount: 0 },
    });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "RESOLVED" });
    expect(await db.depositLedger.findMany({
      where: { bookingId: booking.id },
      orderBy: { id: "asc" },
      select: { type: true, amountVnd: true },
    })).toEqual([
      { type: "DEPOSIT_HELD", amountVnd: 1_000 },
      { type: "DEDUCT", amountVnd: 400 },
      { type: "RELEASE", amountVnd: 600 },
    ]);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-009" } })).toBe(0);
  });

  it("records only the first of two concurrent admin adjudications", async () => {
    const { booking } = await dueBooking();
    const second = await contendWithLock(
      (tx) => adjudicateDeposit(tx, booking.id, `claim:${booking.id}:first`),
      (tx) => adjudicateDeposit(tx, booking.id, `claim:${booking.id}:second`),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(second).toMatchObject({ status: "rejected", reason: { code: "ERR-SYS-002" } });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "RESOLVED" });
    expect(await db.depositLedger.findMany({
      where: { bookingId: booking.id },
      orderBy: { id: "asc" },
      select: { type: true, amountVnd: true },
    })).toEqual([
      { type: "DEPOSIT_HELD", amountVnd: 1_000 },
      { type: "DEDUCT", amountVnd: 400 },
      { type: "RELEASE", amountVnd: 600 },
    ]);
  });

  it("settles only once when two automatic release jobs run concurrently", async () => {
    const { booking, dueAt } = await dueBooking();
    let firstResult: { examinedCount: number; settledCount: number } | undefined;
    const second = await contendWithLock(
      async (tx) => {
        firstResult = await settleDueDeposits({ now: dueAt, tx });
      },
      (tx) => settleDueDeposits({ now: dueAt, tx }),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(firstResult).toEqual({ examinedCount: 1, settledCount: 1 });
    expect(second).toMatchObject({
      status: "fulfilled",
      value: { examinedCount: 1, settledCount: 0 },
    });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "CLOSED" });
    expect(await db.depositLedger.count({ where: { bookingId: booking.id, type: "RELEASE" } })).toBe(1);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-009" } })).toBe(2);
  });

  it("gives concurrent history readers the same snapshot before and after settlement", async () => {
    const { booking, dueAt } = await dueBooking();
    let settlementWritten!: () => void;
    let allowCommit!: () => void;
    const written = new Promise<void>((resolve) => { settlementWritten = resolve; });
    const commit = new Promise<void>((resolve) => { allowCommit = resolve; });
    const settlement = db.$transaction(async (tx) => {
      await settleDueDeposits({ now: dueAt, tx });
      settlementWritten();
      await commit;
    }, { timeout: 10_000 });

    try {
      await written;
      const ownerId = (await db.item.findUniqueOrThrow({ where: { id: booking.itemId } })).ownerId;
      const [ownerBefore, renterBefore] = await Promise.all([
        listUserDepositHistory({ id: ownerId, role: "OWNER" }, undefined, db),
        listUserDepositHistory({ id: booking.renterId, role: "RENTER" }, undefined, db),
      ]);
      const ownerBeforeBooking = ownerBefore.find(({ bookingId }) => bookingId === booking.id);
      const renterBeforeBooking = renterBefore.find(({ bookingId }) => bookingId === booking.id);
      expect(ownerBeforeBooking).toEqual(renterBeforeBooking);
      expect(ownerBeforeBooking).toMatchObject({ status: "RETURNED", balanceVnd: 1_000 });
    } finally {
      allowCommit();
      await settlement;
    }

    const ownerId = (await db.item.findUniqueOrThrow({ where: { id: booking.itemId } })).ownerId;
    const [ownerAfter, renterAfter] = await Promise.all([
      listUserDepositHistory({ id: ownerId, role: "OWNER" }, undefined, db),
      listUserDepositHistory({ id: booking.renterId, role: "RENTER" }, undefined, db),
    ]);
    const ownerAfterBooking = ownerAfter.find(({ bookingId }) => bookingId === booking.id);
    const renterAfterBooking = renterAfter.find(({ bookingId }) => bookingId === booking.id);
    expect(ownerAfterBooking).toEqual(renterAfterBooking);
    expect(ownerAfterBooking).toMatchObject({ status: "CLOSED", balanceVnd: 0 });
  });

  it("rechecks for a claim that commits while the release job waits for the booking lock", async () => {
    const { booking, dueAt } = await dueBooking();
    const { ownerId } = await db.item.findUniqueOrThrow({ where: { id: booking.itemId } });
    const second = await contendWithLock(
      (tx) => tx.damageClaim.create({
        data: {
          bookingId: booking.id,
          openedById: ownerId,
          reason: "Damaged item",
          amountRequestedVnd: 300,
        },
      }),
      (tx) => settleDueDeposits({ now: dueAt, tx }),
      "ReadCommitted",
    );

    expect(second).toMatchObject({
      status: "fulfilled",
      value: { examinedCount: 1, settledCount: 0 },
    });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "RETURNED" });
    expect(await db.depositLedger.count({ where: { bookingId: booking.id, type: "RELEASE" } })).toBe(0);
  });

  it("serializes concurrent claim openings and emits NTF-010 only for the winner", async () => {
    const { booking, dueAt, ownerId, returnEntryId } = await claimableBooking();
    const actor = { id: renterId, role: "RENTER" as const };
    const input = {
      bookingId: booking.id,
      conditionReportEntryId: returnEntryId,
      amountRequestedVnd: 400,
      reason: "  New scratch in return report  ",
    };
    const now = new Date(dueAt.getTime() - 1);
    const second = await contendWithLock(
      (tx) => openClaim(actor, input, tx, now),
      (tx) => openClaim(actor, input, tx, now),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(second).toMatchObject({
      status: "rejected",
      reason: { status: 409, code: "ERR-USR-018" },
    });
    const claim = await db.damageClaim.findFirstOrThrow({ where: { bookingId: booking.id } });
    expect(claim).toMatchObject({ status: "OPEN", amountRequestedVnd: 400, reason: "New scratch in return report" });
    expect(await db.auditLog.count({ where: { action: "claim.open", entityId: String(claim.id) } })).toBe(1);
    expect(await db.notification.findMany({
      where: { bookingId: booking.id, code: "NTF-010" },
      select: { userId: true },
    })).toEqual([{ userId: ownerId }]);

    const handover = await getBookingHandoverDetail(actor, String(booking.id), { db });
    expect(handover.claim).toMatchObject({ id: claim.id, reason: "New scratch in return report" });
  });

  it("keeps a claim opened just before the 48-hour cutoff when settlement runs at the cutoff", async () => {
    const { booking, dueAt, ownerId, returnEntryId } = await claimableBooking();
    const actor = { id: renterId, role: "RENTER" as const };
    const input = {
      bookingId: booking.id,
      conditionReportEntryId: returnEntryId,
      amountRequestedVnd: 400,
      reason: "New scratch before cutoff",
    };
    const second = await contendWithLock(
      (tx) => openClaim(actor, input, tx, new Date(dueAt.getTime() - 1)),
      (tx) => settleDueDeposits({ now: dueAt, tx }),
      Prisma.TransactionIsolationLevel.ReadCommitted,
    );

    expect(second).toMatchObject({
      status: "fulfilled",
      value: { examinedCount: 1, settledCount: 0 },
    });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "RETURNED" });
    expect(await db.depositLedger.findMany({
      where: { bookingId: booking.id },
      orderBy: { id: "asc" },
      select: { type: true, amountVnd: true },
    })).toEqual([{ type: "DEPOSIT_HELD", amountVnd: 1_000 }]);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-010" } })).toBe(1);
    expect(await db.notification.count({ where: { bookingId: booking.id, code: "NTF-009" } })).toBe(0);
    expect(await db.notification.findMany({
      where: { bookingId: booking.id, code: "NTF-010" },
      select: { userId: true },
    })).toEqual([{ userId: ownerId }]);
  });
});

describe("Booking values and history", () => {
  it.each([
    { totalVnd: -1 }, { depositVnd: -1 },
    { rentalRefundPolicyVnd: -1 }, { rentalRefundPolicyVnd: 3_001 },
    { voucherDiscountVnd: -1 },
    { startDate: endDate, endDate: startDate },
  ])("rejects invalid booking data: %j", async (changes) => {
    await rollbackTest(async (tx) => {
      await expect(createBooking(tx, changes)).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("accepts a one-day booking with zero money", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx, { endDate: startDate, totalVnd: 0, depositVnd: 0 });
      expect(booking.endDate).toEqual(startDate);
    });
  });

  it("accepts a full voucher discount greater than the post-discount total", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx, {
        totalVnd: 0,
        voucherDiscountVnd: 3_000,
      });
      expect(booking).toMatchObject({ totalVnd: 0, voucherDiscountVnd: 3_000 });
    });
  });

  it.each([0, 101])("rejects voucher discount outside 1..100: %i", async (discountPercent) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await expect(tx.rentalVoucher.create({
        data: {
          code: `GL-${randomUUID().replaceAll("-", "")}`,
          recipientId: renterId,
          sourceBookingId: booking.id,
          discountPercent,
        },
      })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each([
    { totalVnd: 4_000 },
    { depositVnd: 2_000 },
    { voucherDiscountVnd: 1 },
  ])("protects money snapshots before ledger writes: %j", async (data) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      await expect(tx.booking.update({ where: { id: booking.id }, data })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("protects applied voucher snapshots after booking creation", async () => {
    await rollbackTest(async (tx) => {
      const sourceBooking = await createBooking(tx);
      const booking = await createBooking(tx);
      const voucher = await tx.rentalVoucher.create({
        data: {
          code: `GL-${randomUUID().replaceAll("-", "")}`,
          recipientId: renterId,
          sourceBookingId: sourceBooking.id,
        },
      });

      await expect(tx.booking.update({
        where: { id: booking.id },
        data: { appliedVoucherId: voucher.id },
      })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("records return time once and retains it across subsequent updates", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx, { status: "RETURN_PENDING" });
      const returned = await tx.booking.update({ where: { id: booking.id }, data: { status: "RETURNED" } });
      expect(returned.returnedAt).toBeInstanceOf(Date);
      const edited = await tx.booking.update({ where: { id: booking.id }, data: { updatedAt: new Date("2035-01-01") } });
      expect(edited.returnedAt).toEqual(returned.returnedAt);
      const disputed = await tx.booking.update({ where: { id: booking.id }, data: { status: "DISPUTED" } });
      expect(disputed.returnedAt).toEqual(returned.returnedAt);
    });
  });

  it.each([null, new Date("2000-01-01")])("rejects changing recorded return time to %s", async (returnedAt) => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx, { status: "RETURNED" });
      await expect(tx.booking.update({ where: { id: booking.id }, data: { returnedAt } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("rejects a manually supplied return time before return", async () => {
    await rollbackTest(async (tx) => {
      await expect(createBooking(tx, { returnedAt: new Date("2000-01-01") })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });
});

describe("AuditLog append-only", () => {
  it.each(["update", "delete"])("rejects %s of an audit entry", async (operation) => {
    await rollbackTest(async (tx) => {
      const audit = await tx.auditLog.create({ data: { action: "booking.create", entity: "Booking" } });
      const write = operation === "update"
        ? tx.auditLog.update({ where: { id: audit.id }, data: { action: "rewritten" } })
        : tx.auditLog.delete({ where: { id: audit.id } });
      await expect(write).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });
});

describe("Historical user references", () => {
  it.each(["audit", "ledger", "claim"])("rejects deleting a user referenced only by %s", async (reference) => {
    await rollbackTest(async (tx) => {
      const user = await tx.user.create({ data: {
        email: `${randomUUID()}@history.test`, fullName: "Historical actor",
        passwordHash: "unused-test-hash", role: "ADMIN",
      } });
      if (reference === "audit") {
        await tx.auditLog.create({ data: { actorId: user.id, action: "test", entity: "Booking" } });
      } else {
        const booking = await createBooking(tx);
        if (reference === "ledger") {
          await tx.depositLedger.create({ data: { ...entry(booking.id, "DEPOSIT_HELD", 1_000), createdById: user.id } });
        } else {
          await tx.damageClaim.create({ data: { bookingId: booking.id, openedById: renterId,
            resolvedById: user.id, status: "RESOLVED", reason: "Test", amountRequestedVnd: 1,
            amountAwardedVnd: 1, resolvedAt: new Date() } });
        }
      }
      // Deactivation does not mutate history; hard deletion fails at the FK,
      // not through an implicit UPDATE blocked by an append-only trigger.
      expect((await tx.user.update({ where: { id: user.id }, data: { isActive: false } })).isActive).toBe(false);
      await expect(tx.$executeRaw`DELETE FROM "User" WHERE id = ${user.id}`)
        .rejects.toMatchObject({ code: "P2010", meta: { code: "23503" } });
    });
  });
});

describe("RateTier ranges", () => {
  it.each([
    { minDays: 0, maxDays: 2, pricePerDayVnd: 1 },
    { minDays: 3, maxDays: 2, pricePerDayVnd: 1 },
    { minDays: 1, maxDays: 2, pricePerDayVnd: -1 },
  ])("rejects invalid tier values: %j", async (data) => {
    await rollbackTest(async (tx) => {
      await expect(tx.rateTier.create({ data: { itemId, ...data } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("accepts adjacent tiers and an open-ended tier", async () => {
    await rollbackTest(async (tx) => {
      await tx.rateTier.createMany({ data: [
        { itemId, minDays: 1, maxDays: 2, pricePerDayVnd: 0 },
        { itemId, minDays: 3, maxDays: 6, pricePerDayVnd: 100 },
        { itemId, minDays: 7, maxDays: null, pricePerDayVnd: 90 },
      ] });
      expect(await tx.rateTier.count({ where: { itemId } })).toBe(3);
    });
  });

  it.each([3, null])("rejects overlapping ranges with maxDays %s", async (maxDays) => {
    await rollbackTest(async (tx) => {
      await tx.rateTier.create({ data: { itemId, minDays: 1, maxDays, pricePerDayVnd: 100 } });
      await expect(tx.rateTier.create({ data: { itemId, minDays: 2, maxDays: 4, pricePerDayVnd: 90 } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("rejects updating a tier into another tier's range", async () => {
    await rollbackTest(async (tx) => {
      await tx.rateTier.create({ data: { itemId, minDays: 1, maxDays: 2, pricePerDayVnd: 100 } });
      const tier = await tx.rateTier.create({ data: { itemId, minDays: 3, maxDays: null, pricePerDayVnd: 90 } });
      await expect(tx.rateTier.update({ where: { id: tier.id }, data: { minDays: 2 } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it.each([Prisma.TransactionIsolationLevel.ReadCommitted, Prisma.TransactionIsolationLevel.RepeatableRead])(
    "serializes concurrent overlapping tiers: %s", async (isolationLevel) => {
      const original = await db.item.findUniqueOrThrow({ where: { id: itemId } });
      const item = await db.item.create({ data: { ownerId: original.ownerId,
        categoryId: original.categoryId, replacementValueVnd: 1_000, title: "Tier race" } });
      const insert = (tx: Prisma.TransactionClient, min: number, max: number) => tx.$executeRaw`
        INSERT INTO "RateTier" ("itemId", "minDays", "maxDays", "pricePerDayVnd")
        VALUES (${item.id}, ${min}, ${max}, 100)`;
      const result = await contendWithLock((tx) => insert(tx, 1, 3), (tx) => insert(tx, 2, 4), isolationLevel);
      const sqlState = isolationLevel === Prisma.TransactionIsolationLevel.RepeatableRead ? "40001" : "23514";
      expect(result).toMatchObject({ status: "rejected", reason: { code: "P2010", meta: { code: sqlState } } });
    },
  );
});

async function checklistFixture(tx: Prisma.TransactionClient) {
  const booking = await createBooking(tx);
  const item = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
  const template = await tx.checklistTemplateItem.create({ data: {
    categoryId: item.categoryId, label: "Lens intact", required: true,
  } });
  const report = await tx.conditionReport.create({ data: { bookingId: booking.id, reporterId: renterId, phase: "PICKUP" } });
  const entryData = { reportId: report.id, checklistItemId: template.id, state: "OK" as const,
    labelSnapshot: "Untrusted label", requiredSnapshot: false };
  return { template, entryData };
}

describe("Checklist history snapshots", () => {
  it("captures actual template values and retains them after template edits", async () => {
    await rollbackTest(async (tx) => {
      const { template, entryData } = await checklistFixture(tx);
      const entry = await tx.conditionReportEntry.create({ data: entryData });
      expect(entry.labelSnapshot).toBe(template.label);
      expect(entry.requiredSnapshot).toBe(true);
      await tx.checklistTemplateItem.update({ where: { id: template.id }, data: { label: "Lens clean", required: false } });
      const historical = await tx.conditionReportEntry.findUniqueOrThrow({ where: { id: entry.id } });
      expect(historical.labelSnapshot).toBe("Lens intact");
      expect(historical.requiredSnapshot).toBe(true);
    });
  });

  it.each([{ labelSnapshot: "rewritten" }, { requiredSnapshot: false }])("rejects rewriting a checklist snapshot: %j", async (data) => {
    await rollbackTest(async (tx) => {
      const { entryData } = await checklistFixture(tx);
      const entry = await tx.conditionReportEntry.create({ data: entryData });
      await expect(tx.conditionReportEntry.update({ where: { id: entry.id }, data })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("rejects a checklist from another category", async () => {
    await rollbackTest(async (tx) => {
      const { entryData } = await checklistFixture(tx);
      const category = await tx.category.create({ data: { name: "Other checklist category" } });
      const template = await tx.checklistTemplateItem.create({ data: { categoryId: category.id, label: "Other" } });
      await expect(tx.conditionReportEntry.create({ data: { ...entryData, checklistItemId: template.id } })).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });
});

describe("Booking CANCELLED and Notification constraints", () => {
  it("allows setting a booking status to CANCELLED", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx, { status: "DEPOSIT_HELD" });
      const cancelled = await tx.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
      expect(cancelled.status).toBe("CANCELLED");
    });
  });

  it("accepts active B3 notification codes", async () => {
    await rollbackTest(async (tx) => {
      const booking = await createBooking(tx);
      const created = await tx.notification.create({
        data: { userId: renterId, code: "NTF-001", bookingId: booking.id, itemId },
      });
      expect(created.code).toBe("NTF-001");
      expect(created.readAt).toBeNull();
    });
  });

  it.each(["NTF-004", "NTF-999"])("rejects disallowed notification code %s", async (code) => {
    await rollbackTest(async (tx) => {
      await expect(
        tx.notification.create({ data: { userId: renterId, code } }),
      ).rejects.toThrow(/PostgresError \{ code: "23514"/);
    });
  });

  it("restricts deleting a user who has notifications", async () => {
    await rollbackTest(async (tx) => {
      const user = await tx.user.create({
        data: { email: "notify@integrity.test", passwordHash: "unused", fullName: "Notify User" },
      });
      await tx.notification.create({ data: { userId: user.id, code: "NTF-012" } });
      await expect(tx.$executeRaw`DELETE FROM "User" WHERE id = ${user.id}`)
        .rejects.toMatchObject({ code: "P2010", meta: { code: "23503" } });
    });
  });
});

describe("claim settlement locking", () => {
  it("commits only the first Admin's decision when a second Admin resolves the same claim", async () => {
    const [firstAdmin, secondAdmin] = await Promise.all(["first", "second"].map((name) =>
      db.user.create({
        data: { email: `${name}@settlement.test`, passwordHash: "unused-test-hash", fullName: name, role: "ADMIN" },
        select: { id: true, role: true },
      }),
    ));
    const booking = await createBooking(db, { status: "RETURNED" });
    const { ownerId } = await db.item.findUniqueOrThrow({ where: { id: booking.itemId } });
    const claim = await db.damageClaim.create({
      data: { bookingId: booking.id, openedById: ownerId, reason: "Damaged item", amountRequestedVnd: 800 },
    });
    await db.conditionReport.createMany({ data: [
      { bookingId: booking.id, phase: "PICKUP", reporterId: renterId },
      { bookingId: booking.id, phase: "RETURN", reporterId: ownerId },
    ] });
    await db.depositLedger.create({ data: entry(booking.id, "DEPOSIT_HELD", 1_000) });

    const claimId = String(claim.id);
    await db.$transaction((tx) => startClaimReview(firstAdmin, claimId, tx));
    const decision = { amountAwardedVnd: 400, deductPercent: 40, reason: "First Admin recorded the damage" };
    const second = await contendWithLock(
      (tx) => resolveClaim(firstAdmin, claimId, decision, tx),
      (tx) => resolveClaim(secondAdmin, claimId, {
        amountAwardedVnd: 0, deductPercent: 0, reason: "Second Admin chose a full refund",
      }, tx),
      "ReadCommitted",
    );

    expect(second).toMatchObject({ status: "rejected", reason: { status: 409, code: "ERR-USR-018" } });
    expect(await db.damageClaim.findUniqueOrThrow({ where: { id: claim.id } }))
      .toMatchObject({ status: "RESOLVED", amountAwardedVnd: 400, resolvedById: firstAdmin.id });
    expect(await db.booking.findUniqueOrThrow({ where: { id: booking.id } }))
      .toMatchObject({ status: "RESOLVED" });
    expect(await db.depositLedger.findMany({
      where: { bookingId: booking.id, type: { not: "DEPOSIT_HELD" } }, orderBy: { id: "asc" },
    })).toMatchObject([
      { type: "DEDUCT", amountVnd: 400, createdById: firstAdmin.id },
      { type: "RELEASE", amountVnd: 600, createdById: firstAdmin.id },
    ]);
    expect(await db.auditLog.findMany({ where: { action: "claim.resolve", entityId: claimId } }))
      .toMatchObject([{ actorId: firstAdmin.id, detail: decision }]);
    expect(await db.notification.findMany({
      where: { bookingId: booking.id, code: "NTF-011" }, select: { userId: true },
      orderBy: { userId: "asc" },
    })).toEqual([ownerId, renterId].sort((a, b) => a - b).map((userId) => ({ userId })));
  });
});
