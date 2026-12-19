import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Prisma, PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SAVED_SEARCH_ALERTS_PER_RENTER,
  parseCreateSavedSearchAlertInput,
  parseSavedSearchAlertId,
} from "../src/lib/validation/saved-search-alert";
import { createBookingRequest } from "../src/server/services/booking.service";
import {
  createSavedSearchAlert,
  deleteSavedSearchAlert,
  listMySavedSearchAlerts,
  matchSavedSearchAlertsForItem,
} from "../src/server/services/saved-search-alert.service";
import { createOwnerItem } from "../src/server/services/item.service";
import type { ServiceActor } from "../src/server/utils/actor";
import { requireTestDatabaseUrl } from "./helpers/test-database";

const authMock = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
}));

const dbHolder = vi.hoisted(() => ({
  client: null as PrismaClient | null,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: authMock.getCurrentUser,
}));

vi.mock("../src/server/db/client", () => ({
  prisma: new Proxy({} as PrismaClient, {
    get(_target, prop) {
      if (!dbHolder.client) {
        throw new Error("Test DB client not initialized");
      }
      const value = Reflect.get(dbHolder.client, prop, dbHolder.client);
      return typeof value === "function" ? value.bind(dbHolder.client) : value;
    },
  }),
}));

import { GET as getAlertsRoute, POST as postAlertRoute } from "../src/app/api/saved-search-alerts/route";
import { DELETE as deleteAlertRoute } from "../src/app/api/saved-search-alerts/[id]/route";

const schema = `e4_f8_t2_${randomUUID().replaceAll("-", "")}`;
let admin: PrismaClient;
let db: PrismaClient;

let renterA: ServiceActor;
let renterB: ServiceActor;
let lockedRenter: ServiceActor;
let owner: ServiceActor;
let inactiveOwner: ServiceActor;
let adminActor: ServiceActor;
let cameraCategoryId: number;
let audioCategoryId: number;
let pickupPointId: number;

function addDaysUtc(baseDate: string, days: number): string {
  const date = new Date(`${baseDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dateRange(fromDate: string, toDate: string): string[] {
  const result: string[] = [];
  let current = fromDate;
  while (current <= toDate) {
    result.push(current);
    current = addDaysUtc(current, 1);
  }
  return result;
}

const TODAY = new Date().toISOString().slice(0, 10);
const YESTERDAY = addDaysUtc(TODAY, -1);
const DAY_1 = addDaysUtc(TODAY, 10);
const DAY_2 = addDaysUtc(TODAY, 11);
const DAY_3 = addDaysUtc(TODAY, 12);

const routeContext = (params: Record<string, string> = {}) => ({
  params: Promise.resolve(params),
});

async function createItemWithCalendar(params: {
  ownerId?: number;
  categoryId?: number;
  title: string;
  description?: string | null;
  status?: "ACTIVE" | "ARCHIVED" | "SUSPENDED";
  days: Array<{ date: string; kind: "FREE" | "BLOCKED" | "BOOKED" }>;
}) {
  const item = await db.item.create({
    data: {
      ownerId: params.ownerId ?? owner.id,
      categoryId: params.categoryId ?? cameraCategoryId,
      title: params.title,
      description: params.description ?? null,
      condition: "Tình trạng tốt",
      replacementValueVnd: 10_000_000,
      status: params.status ?? "ACTIVE",
      rateTiers: {
        create: { minDays: 1, maxDays: null, pricePerDayVnd: 300_000 },
      },
      depositPolicy: { create: { percent: 30 } },
      pickupPoints: { create: { pickupPointId } },
      calendarDays: {
        create: params.days.map((d) => ({
          date: new Date(`${d.date}T00:00:00.000Z`),
          kind: d.kind,
        })),
      },
    },
  });
  return item;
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
    throw new Error(`Cannot deploy migrations to isolated test schema: ${migration.stderr}`);
  }
  db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  dbHolder.client = db;

  const [uA, uB, uLocked, uOwner, uInactiveOwner, uAdmin] = await Promise.all([
    db.user.create({
      data: { email: "renter-a@alert.test", passwordHash: "x", fullName: "Renter A", role: "RENTER" },
    }),
    db.user.create({
      data: { email: "renter-b@alert.test", passwordHash: "x", fullName: "Renter B", role: "RENTER" },
    }),
    db.user.create({
      data: {
        email: "locked@alert.test",
        passwordHash: "x",
        fullName: "Locked Renter",
        role: "RENTER",
        isActive: false,
      },
    }),
    db.user.create({
      data: { email: "owner@alert.test", passwordHash: "x", fullName: "Owner", role: "OWNER" },
    }),
    db.user.create({
      data: {
        email: "inactive-owner@alert.test",
        passwordHash: "x",
        fullName: "Inactive Owner",
        role: "OWNER",
        isActive: false,
      },
    }),
    db.user.create({
      data: { email: "admin@alert.test", passwordHash: "x", fullName: "Admin", role: "ADMIN" },
    }),
  ]);

  renterA = { id: uA.id, role: "RENTER" };
  renterB = { id: uB.id, role: "RENTER" };
  lockedRenter = { id: uLocked.id, role: "RENTER" };
  owner = { id: uOwner.id, role: "OWNER" };
  inactiveOwner = { id: uInactiveOwner.id, role: "OWNER" };
  adminActor = { id: uAdmin.id, role: "ADMIN" };

  const [camera, audio] = await Promise.all([
    db.category.create({ data: { name: "Máy ảnh & Quay phim" } }),
    db.category.create({ data: { name: "Âm thanh" } }),
  ]);
  cameraCategoryId = camera.id;
  audioCategoryId = audio.id;

  const pp = await db.pickupPoint.create({
    data: {
      name: "Điểm nhận công khai",
      publicAddress: "Số 1 Đại Cồ Việt",
      district: "Hai Bà Trưng",
      city: "Hà Nội",
      status: "ACTIVE",
      createdById: uAdmin.id,
    },
  });
  pickupPointId = pp.id;

  await db.policySetting.create({
    data: { key: "deposit_cap_percent", value: "50" },
  });
}, 30_000);

beforeEach(async () => {
  authMock.getCurrentUser.mockReset();
  await db.savedSearchAlertDelivery.deleteMany();
  await db.savedSearchAlert.deleteMany();
  await db.notification.deleteMany();
});

afterAll(async () => {
  dbHolder.client = null;
  await db?.$disconnect();
  if (admin) {
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
});

function expectAppError(fn: () => unknown, code: string, status: number) {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toMatchObject({ code, status });
}

describe("US-014 (E4-F8-T2): validation & SQL constraints", () => {
  it("validates explicit opt-in, dates, query and strips unknown fields", () => {
    const parsed = parseCreateSavedSearchAlertInput(
      {
        query: "  Sony A7  ",
        categoryId: 1,
        fromDate: DAY_1,
        toDate: DAY_3,
        consentAccepted: true,
        location: { lat: 21.02, lng: 105.85 },
        searchHistory: ["old query"],
      },
      TODAY,
    );

    expect(parsed).toEqual({
      query: "Sony A7",
      categoryId: 1,
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });
    expect("location" in parsed).toBe(false);
    expect("searchHistory" in parsed).toBe(false);

    expect(() =>
      parseCreateSavedSearchAlertInput({ fromDate: DAY_1, toDate: DAY_3 }, TODAY),
    ).toThrow(/Xác nhận đồng ý lưu tiêu chí tìm kiếm/);
    expect(() =>
      parseCreateSavedSearchAlertInput(
        { fromDate: DAY_1, toDate: DAY_3, consentAccepted: false },
        TODAY,
      ),
    ).toThrow(/Xác nhận đồng ý lưu tiêu chí tìm kiếm/);
    expectAppError(
      () =>
        parseCreateSavedSearchAlertInput(
          { fromDate: YESTERDAY, toDate: DAY_3, consentAccepted: true },
          TODAY,
        ),
      "ERR-USR-002",
      400,
    );
    expectAppError(
      () =>
        parseCreateSavedSearchAlertInput(
          { fromDate: DAY_3, toDate: DAY_1, consentAccepted: true },
          TODAY,
        ),
      "ERR-USR-003",
      400,
    );
    expectAppError(
      () =>
        parseCreateSavedSearchAlertInput(
          { query: "a".repeat(101), fromDate: DAY_1, toDate: DAY_2, consentAccepted: true },
          TODAY,
        ),
      "ERR-USR-005",
      400,
    );

    expectAppError(() => parseSavedSearchAlertId("abc"), "ERR-USR-005", 400);
    expectAppError(() => parseSavedSearchAlertId("0"), "ERR-USR-005", 400);
  });

  it("enforces DB CHECK constraints for date range and Notification.code including NTF-014", async () => {
    await expect(
      db.$executeRaw`
        INSERT INTO "SavedSearchAlert" ("renterId", "fromDate", "toDate", "consentAcceptedAt")
        VALUES (${renterA.id}, ${DAY_3}::date, ${DAY_1}::date, NOW())
      `,
    ).rejects.toThrow(/SavedSearchAlert_date_range_check/);

    const ntf14 = await db.notification.create({
      data: { userId: renterA.id, code: "NTF-014" },
    });
    expect(ntf14.code).toBe("NTF-014");

    await expect(
      db.notification.create({ data: { userId: renterA.id, code: "NTF-004" } }),
    ).rejects.toThrow(/Notification_code_valid_check/);
    await expect(
      db.notification.create({ data: { userId: renterA.id, code: "NTF-999" } }),
    ).rejects.toThrow(/Notification_code_valid_check/);
  });

  it("enforces UNIQUE(alertId, itemId) on SavedSearchAlertDelivery and cascades delete while keeping Notification", async () => {
    const item = await createItemWithCalendar({
      title: "Sony A7 IV",
      days: dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" })),
    });
    const alert = await createSavedSearchAlert(renterA, {
      query: "Sony",
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });
    const notification = await db.notification.create({
      data: { userId: renterA.id, code: "NTF-014", itemId: item.id },
    });

    await db.savedSearchAlertDelivery.create({
      data: { alertId: alert.id, itemId: item.id, notificationId: notification.id },
    });
    await expect(
      db.savedSearchAlertDelivery.create({
        data: { alertId: alert.id, itemId: item.id },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);

    await db.savedSearchAlert.delete({ where: { id: alert.id } });
    expect(await db.savedSearchAlertDelivery.count({ where: { alertId: alert.id } })).toBe(0);
    expect(await db.notification.findUnique({ where: { id: notification.id } })).not.toBeNull();
  });
});

describe("US-014 (E4-F8-T2): API routes, consent (E-R6) & private RBAC", () => {
  it("AC-014-01 & AC-014-02: creates alert with 201 only after explicit opt-in, rejects missing/false consent with 400", async () => {
    authMock.getCurrentUser.mockResolvedValue(renterA);

    const noConsentRes = await postAlertRoute(
      new Request("http://localhost/api/saved-search-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "Sony A7",
          categoryId: cameraCategoryId,
          fromDate: DAY_1,
          toDate: DAY_3,
          consentAccepted: false,
        }),
      }),
      routeContext(),
    );
    expect(noConsentRes.status).toBe(400);
    expect(await noConsentRes.json()).toMatchObject({ code: "ERR-USR-005" });
    expect(await db.savedSearchAlert.count()).toBe(0);

    const badJsonRes = await postAlertRoute(
      new Request("http://localhost/api/saved-search-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad",
      }),
      routeContext(),
    );
    expect(badJsonRes.status).toBe(400);

    const okRes = await postAlertRoute(
      new Request("http://localhost/api/saved-search-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "Sony A7",
          categoryId: cameraCategoryId,
          fromDate: DAY_1,
          toDate: DAY_3,
          consentAccepted: true,
        }),
      }),
      routeContext(),
    );
    expect(okRes.status).toBe(201);
    const body = await okRes.json();
    expect(body.data).toMatchObject({
      query: "Sony A7",
      categoryId: cameraCategoryId,
      categoryName: "Máy ảnh & Quay phim",
      fromDate: DAY_1,
      toDate: DAY_3,
    });
    expect(typeof body.data.consentAcceptedAt).toBe("string");
    // Không có thiết bị khớp -> không phát NTF-014 giả
    expect(await db.notification.count({ where: { code: "NTF-014" } })).toBe(0);
  });

  it("rejects non-existent categoryId and exceeding 20 alerts per renter", async () => {
    await expect(
      createSavedSearchAlert(renterA, {
        categoryId: 999999,
        fromDate: DAY_1,
        toDate: DAY_2,
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });

    for (let i = 0; i < MAX_SAVED_SEARCH_ALERTS_PER_RENTER; i += 1) {
      await createSavedSearchAlert(renterA, {
        query: `Alert ${i}`,
        fromDate: DAY_1,
        toDate: DAY_2,
        consentAccepted: true,
      });
    }

    await expect(
      createSavedSearchAlert(renterA, {
        query: "Overflow",
        fromDate: DAY_1,
        toDate: DAY_2,
        consentAccepted: true,
      }),
    ).rejects.toMatchObject({ code: "ERR-USR-005", status: 400 });
  });

  it("AC-014-05: enforces 401/403 RBAC and isolates private alerts between renters", async () => {
    const alertOfA = await createSavedSearchAlert(renterA, {
      query: "Fuji",
      fromDate: DAY_1,
      toDate: DAY_2,
      consentAccepted: true,
    });

    // Unauthenticated -> 401 ERR-SYS-003
    authMock.getCurrentUser.mockResolvedValue(null);
    expect((await getAlertsRoute(new Request("http://localhost/api/saved-search-alerts"), routeContext())).status).toBe(401);
    expect(
      (
        await deleteAlertRoute(
          new Request(`http://localhost/api/saved-search-alerts/${alertOfA.id}`, { method: "DELETE" }),
          routeContext({ id: String(alertOfA.id) }),
        )
      ).status,
    ).toBe(401);

    // Locked RENTER -> 403 ERR-USR-011
    authMock.getCurrentUser.mockResolvedValue(lockedRenter);
    const lockedRes = await getAlertsRoute(new Request("http://localhost/api/saved-search-alerts"), routeContext());
    expect(lockedRes.status).toBe(403);
    expect(await lockedRes.json()).toMatchObject({ code: "ERR-USR-011" });

    // OWNER & ADMIN -> 403 ERR-USR-008
    for (const nonRenter of [owner, adminActor]) {
      authMock.getCurrentUser.mockResolvedValue(nonRenter);
      const listRes = await getAlertsRoute(new Request("http://localhost/api/saved-search-alerts"), routeContext());
      expect(listRes.status).toBe(403);
      expect(await listRes.json()).toMatchObject({ code: "ERR-USR-008" });

      const delRes = await deleteAlertRoute(
        new Request(`http://localhost/api/saved-search-alerts/${alertOfA.id}`, { method: "DELETE" }),
        routeContext({ id: String(alertOfA.id) }),
      );
      expect(delRes.status).toBe(403);
      expect(await delRes.json()).toMatchObject({ code: "ERR-USR-008" });
    }

    // RENTER B cannot list or delete RENTER A's alert
    authMock.getCurrentUser.mockResolvedValue(renterB);
    const listB = await getAlertsRoute(new Request("http://localhost/api/saved-search-alerts"), routeContext());
    expect(listB.status).toBe(200);
    expect((await listB.json()).data).toEqual([]);

    const delB = await deleteAlertRoute(
      new Request(`http://localhost/api/saved-search-alerts/${alertOfA.id}`, { method: "DELETE" }),
      routeContext({ id: String(alertOfA.id) }),
    );
    expect(delB.status).toBe(403);
    expect(await delB.json()).toMatchObject({ code: "ERR-USR-008" });

    // Invalid ID -> 400; missing ID -> 404
    expect(
      (
        await deleteAlertRoute(
          new Request("http://localhost/api/saved-search-alerts/not-a-number", { method: "DELETE" }),
          routeContext({ id: "not-a-number" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await deleteAlertRoute(
          new Request("http://localhost/api/saved-search-alerts/999999", { method: "DELETE" }),
          routeContext({ id: "999999" }),
        )
      ).status,
    ).toBe(404);

    // RENTER A still owns the alert
    expect(await listMySavedSearchAlerts(renterA)).toHaveLength(1);
  });
});

describe("US-014 (E4-F8-T2): matching, eligibility, deduplication, unsubscribe & no hold", () => {
  it("AC-014-03: sends exactly 1 NTF-014 on sequential and concurrent retries", async () => {
    const alert = await createSavedSearchAlert(renterA, {
      query: "Sony A7",
      categoryId: cameraCategoryId,
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });
    const item = await createItemWithCalendar({
      title: "Sony A7 III",
      description: "Full-frame body",
      days: dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" })),
    });

    const first = await matchSavedSearchAlertsForItem(item.id, { todayUtc: TODAY });
    expect(first.deliveredCount).toBe(1);
    expect(first.skippedDuplicateCount).toBe(0);

    // Sequential retry
    const retry = await matchSavedSearchAlertsForItem(item.id, { todayUtc: TODAY });
    expect(retry.deliveredCount).toBe(0);
    expect(retry.skippedDuplicateCount).toBe(1);

    // Concurrent retry on a fresh second item
    const item2 = await createItemWithCalendar({
      title: "Sony A7 IV",
      days: dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" })),
    });
    await Promise.all([
      matchSavedSearchAlertsForItem(item2.id, { todayUtc: TODAY }),
      matchSavedSearchAlertsForItem(item2.id, { todayUtc: TODAY }),
      matchSavedSearchAlertsForItem(item2.id, { todayUtc: TODAY }),
    ]);

    expect(await db.savedSearchAlertDelivery.count({ where: { alertId: alert.id, itemId: item.id } })).toBe(1);
    expect(await db.savedSearchAlertDelivery.count({ where: { alertId: alert.id, itemId: item2.id } })).toBe(1);
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014" } })).toBe(2);
  });

  it("blocks alerts for hidden items, inactive owners, missing days, BLOCKED/BOOKED days, expired alerts and escapes LIKE chars", async () => {
    await createSavedSearchAlert(renterA, {
      query: "100%_lens\\pro",
      categoryId: cameraCategoryId,
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });
    await createSavedSearchAlert(renterB, {
      categoryId: cameraCategoryId,
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });

    // Expired alert (inserted directly to test matcher guard)
    await db.savedSearchAlert.create({
      data: {
        renterId: renterA.id,
        categoryId: cameraCategoryId,
        fromDate: new Date(`${addDaysUtc(TODAY, -3)}T00:00:00.000Z`),
        toDate: new Date(`${YESTERDAY}T00:00:00.000Z`),
        consentAcceptedAt: new Date(),
      },
    });

    const fullFree = dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" as const }));

    const archived = await createItemWithCalendar({ title: "100%_lens\\pro", status: "ARCHIVED", days: fullFree });
    const suspended = await createItemWithCalendar({ title: "100%_lens\\pro", status: "SUSPENDED", days: fullFree });
    const ofInactiveOwner = await createItemWithCalendar({
      ownerId: inactiveOwner.id,
      title: "100%_lens\\pro",
      days: fullFree,
    });
    const missingOneDay = await createItemWithCalendar({
      title: "100%_lens\\pro",
      days: [
        { date: DAY_1, kind: "FREE" },
        { date: DAY_3, kind: "FREE" },
      ],
    });
    const hasBlockedDay = await createItemWithCalendar({
      title: "100%_lens\\pro",
      days: [
        { date: DAY_1, kind: "FREE" },
        { date: DAY_2, kind: "BLOCKED" },
        { date: DAY_3, kind: "FREE" },
      ],
    });
    const hasBookedDay = await createItemWithCalendar({
      title: "100%_lens\\pro",
      days: fullFree,
    });
    await createBookingRequest(
      renterB,
      { itemId: hasBookedDay.id, startDate: DAY_2, endDate: DAY_2, pickupPointId },
      { requirePickupPoint: true },
    );
    const wrongCategory = await createItemWithCalendar({
      categoryId: audioCategoryId,
      title: "100%_lens\\pro",
      days: fullFree,
    });
    // Should NOT match LIKE wildcard query "100%_lens\pro" (only matches renterB's unfiltered alert)
    const wildcardDecoy = await createItemWithCalendar({
      title: "100XXlens\\pro",
      days: fullFree,
    });

    for (const bad of [archived, suspended, ofInactiveOwner, missingOneDay, hasBlockedDay, hasBookedDay, wrongCategory]) {
      const result = await matchSavedSearchAlertsForItem(bad.id, { todayUtc: TODAY });
      expect(result.deliveredCount).toBe(0);
    }

    const decoyResult = await matchSavedSearchAlertsForItem(wildcardDecoy.id, { todayUtc: TODAY });
    expect(decoyResult.deliveredCount).toBe(1);
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014" } })).toBe(0);
    expect(await db.notification.count({ where: { userId: renterB.id, code: "NTF-014" } })).toBe(1);

    // Exact special-char match notifies renterA (and renterB)
    const exactMatch = await createItemWithCalendar({
      title: "Ống kính 100%_lens\\pro",
      days: fullFree,
    });
    const exactResult = await matchSavedSearchAlertsForItem(exactMatch.id, { todayUtc: TODAY });
    expect(exactResult.deliveredCount).toBe(2);
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014", itemId: exactMatch.id } })).toBe(1);
  });

  it("AC-014-04: stops future alerts after unsubscribe while preserving previously delivered NTF-014", async () => {
    const alert = await createSavedSearchAlert(renterA, {
      query: "Canon",
      fromDate: DAY_1,
      toDate: DAY_3,
      consentAccepted: true,
    });

    const item1 = await createItemWithCalendar({
      title: "Canon R6",
      days: dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" })),
    });
    await matchSavedSearchAlertsForItem(item1.id, { todayUtc: TODAY });
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014" } })).toBe(1);

    const unsub = await deleteSavedSearchAlert(renterA, alert.id);
    expect(unsub).toEqual({ id: alert.id, unsubscribed: true });

    // Old NTF-014 remains intact
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014", itemId: item1.id } })).toBe(1);

    // New matching item after unsubscribe produces 0 new alerts
    const item2 = await createItemWithCalendar({
      title: "Canon R5",
      days: dateRange(DAY_1, DAY_3).map((date) => ({ date, kind: "FREE" })),
    });
    const afterUnsub = await matchSavedSearchAlertsForItem(item2.id, { todayUtc: TODAY });
    expect(afterUnsub.deliveredCount).toBe(0);
    expect(await db.notification.count({ where: { userId: renterA.id, code: "NTF-014" } })).toBe(1);
  });

  it("automatically matches when an Owner creates a new ACTIVE item via createOwnerItem", async () => {
    await createSavedSearchAlert(renterA, {
      query: "Fujifilm",
      categoryId: cameraCategoryId,
      fromDate: DAY_1,
      toDate: DAY_2,
      consentAccepted: true,
    });

    const created = await createOwnerItem(owner, {
      title: "Fujifilm X-T5",
      description: "Máy mirrorless",
      condition: "Mới 99%",
      categoryId: cameraCategoryId,
      pricePerDayVnd: 400_000,
      replacementValueVnd: 30_000_000,
      depositPercent: 30,
      photoUrls: ["/images/camera.jpg"],
      availabilityRanges: [{ startDate: DAY_1, endDate: DAY_2 }],
    });

    expect(
      await db.notification.count({
        where: { userId: renterA.id, code: "NTF-014", itemId: created.id },
      }),
    ).toBe(1);
  });

  it("AC-014-06 (E-R1): alert does not hold CalendarDay; booking fails with 409 ERR-USR-001 if taken first", async () => {
    await createSavedSearchAlert(renterA, {
      query: "Nikon",
      categoryId: cameraCategoryId,
      fromDate: DAY_1,
      toDate: DAY_2,
      consentAccepted: true,
    });
    const item = await createItemWithCalendar({
      title: "Nikon Z6 II",
      days: dateRange(DAY_1, DAY_2).map((date) => ({ date, kind: "FREE" })),
    });
    await matchSavedSearchAlertsForItem(item.id, { todayUtc: TODAY });

    // Days are still FREE after alert delivery
    const freeCount = await db.calendarDay.count({
      where: { itemId: item.id, kind: "FREE" },
    });
    expect(freeCount).toBe(2);

    // Renter B books the dates first
    const bookingB = await createBookingRequest(
      renterB,
      { itemId: item.id, startDate: DAY_1, endDate: DAY_2, pickupPointId },
      { requirePickupPoint: true },
    );
    expect(bookingB.status).toBe("DEPOSIT_HELD");

    // Renter A tries to book the same dates -> 409 ERR-USR-001
    await expect(
      createBookingRequest(
        renterA,
        { itemId: item.id, startDate: DAY_1, endDate: DAY_2, pickupPointId },
        { requirePickupPoint: true },
      ),
    ).rejects.toMatchObject({ code: "ERR-USR-001", status: 409 });
  });
});
