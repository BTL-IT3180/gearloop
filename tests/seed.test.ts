import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { resolveBookingPricing } from "../src/lib/validation/booking";
import { requireTestDatabaseUrl } from "./helpers/test-database";

let admin: PrismaClient;
let db: PrismaClient;
let schema: string;
let databaseUrl: string;

function runSeed() {
  return spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/db/seed.ts"], {
    env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8",
  });
}

beforeAll(() => {
  const url = requireTestDatabaseUrl();
  admin = new PrismaClient({ datasources: { db: { url: url.toString() } } });
});

beforeEach(async () => {
  schema = `seed_test_${randomUUID().replaceAll("-", "")}`;
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set("schema", schema);
  databaseUrl = url.toString();
  const migration = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8",
  });
  expect(migration.status).toBe(0);
  db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  expect(runSeed().status).toBe(0);
}, 30_000);

afterEach(async () => {
  await db?.$disconnect();
  if (schema) await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
});
afterAll(async () => { await admin?.$disconnect(); });

async function snapshot() {
  return {
    users: await db.user.findMany({ select: { id: true, email: true, isActive: true }, orderBy: { id: "asc" } }),
    items: await db.item.findMany({ orderBy: { id: "asc" } }),
    bookings: await db.booking.findMany({ orderBy: { id: "asc" } }),
    days: await db.calendarDay.findMany({ orderBy: { id: "asc" } }),
    ledger: await db.depositLedger.findMany({ orderBy: { id: "asc" } }),
    audits: await db.auditLog.findMany({ orderBy: { id: "asc" } }),
    policies: await db.policySetting.findMany({ orderBy: { key: "asc" } }),
    categories: await db.category.findMany({ orderBy: { id: "asc" } }),
    templates: await db.checklistTemplateItem.findMany({ orderBy: { id: "asc" } }),
    tiers: await db.rateTier.findMany({ orderBy: { id: "asc" } }),
    photos: await db.itemPhoto.findMany({ orderBy: { id: "asc" } }),
    deposits: await db.depositPolicy.findMany({ orderBy: { id: "asc" } }),
    pickupPoints: await db.pickupPoint.findMany({ orderBy: { id: "asc" } }),
    itemPickupPoints: await db.itemPickupPoint.findMany({
      orderBy: [{ itemId: "asc" }, { pickupPointId: "asc" }],
    }),
  };
}

it("can reseed demo-only data without duplicating it", async () => {
  expect(runSeed().status).toBe(0);
  expect(await db.user.count()).toBe(6);
  expect(await db.item.count()).toBe(4);
  expect(await db.pickupPoint.count()).toBe(3);
  expect(await db.calendarDay.count()).toBe(240);
  const itemsWithPoints = await db.item.findMany({
    include: { pickupPoints: { include: { pickupPoint: true } } },
  });
  for (const item of itemsWithPoints) {
    expect(item.pickupPoints.length).toBeGreaterThanOrEqual(1);
    expect(item.pickupPoints.every((link) => link.pickupPoint.status === "ACTIVE")).toBe(true);
  }
});

it("rolls back the wipe if loading sample data fails", async () => {
  const before = await snapshot();
  await db.$executeRawUnsafe(`CREATE FUNCTION reject_seed_policy() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Injected seed failure' USING ERRCODE = '23514'; END; $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER reject_seed_policy BEFORE INSERT ON "PolicySetting"
    FOR EACH ROW EXECUTE FUNCTION reject_seed_policy()`);
  const result = runSeed();
  expect(result.status).not.toBe(0);
  expect(await snapshot()).toEqual(before);
});

it.each(["audit-only", "booked-without-ledger", "ledger"])(
  "exits successfully without altering existing data: %s", async (scenario) => {
    if (scenario === "audit-only") {
      await db.auditLog.create({ data: { action: "existing.audit", entity: "Item" } });
      expect(await db.booking.count()).toBe(0);
      expect(await db.depositLedger.count()).toBe(0);
    } else {
      const renter = await db.user.findFirstOrThrow({ where: { role: "RENTER" } });
      const day = await db.calendarDay.findFirstOrThrow({ where: { kind: "FREE" } });
      const booking = await db.booking.create({ data: { itemId: day.itemId, renterId: renter.id,
        startDate: day.date, endDate: day.date, totalVnd: 1_000, depositVnd: 1_000 } });
      await db.calendarDay.update({ where: { id: day.id }, data: { kind: "BOOKED", bookingId: booking.id } });
      if (scenario === "ledger") {
        await db.depositLedger.create({ data: { bookingId: booking.id, type: "DEPOSIT_HELD",
          amountVnd: 1_000, eventKey: randomUUID(), reason: "Existing deposit" } });
      } else {
        expect(await db.depositLedger.count()).toBe(0);
      }
    }
    const before = await snapshot();
    const result = runSeed();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Skip seed:");
    expect(await snapshot()).toEqual(before);
  },
);

it("covers every advertised calendar duration (1..60 days) including 4-day stove rental", async () => {
  const items = await db.item.findMany({
    include: { rateTiers: { orderBy: { minDays: "asc" } }, depositPolicy: true },
  });
  expect(items).toHaveLength(4);

  for (const item of items) {
    for (let days = 1; days <= 60; days++) {
      const pricing = resolveBookingPricing({
        days,
        rateTiers: item.rateTiers,
        replacementValueVnd: item.replacementValueVnd,
        depositPolicyPercent: item.depositPolicy?.percent ?? null,
        depositCapPercent: 50,
      });
      expect(pricing).not.toBeNull();
    }
  }

  const stove = items.find((it) => it.title.includes("Bếp du lịch"));
  expect(stove).toBeDefined();
  const stovePricing = resolveBookingPricing({
    days: 4,
    rateTiers: stove!.rateTiers,
    replacementValueVnd: stove!.replacementValueVnd,
    depositPolicyPercent: stove!.depositPolicy?.percent ?? null,
    depositCapPercent: 50,
  });
  expect(stovePricing).toEqual({
    days: 4,
    pricePerDayVnd: 60_000,
    totalVnd: 240_000,
    depositPercent: 30,
    depositVnd: 360_000,
  });
});
